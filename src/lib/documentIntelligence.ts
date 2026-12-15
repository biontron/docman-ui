export type ArticleSuggestion = {
	name?: string;
	amount?: string;
	count?: string;
	id?: string;
	taxRate?: string;
};

export type DocumentTypeId =
	| "invoice.in"
	| "invoice.out"
	| "bank.statement"
	| "bank.transfer"
	| "tax.filing"
	| "income.report"
	| "unknown";

export type DocumentSuggestions = {
	documentType?: DocumentTypeId | string;
	documentTypeQuality?: string;
	invoiceNumber?: string;
	date?: string;
	amount?: string;
	tax?: string;
	iban?: string;
	accountId?: string;
	seller?: string;
	origin?: string;
	skonto?: string;
	discount?: string;
	dunning?: string;
	customerNumber?: string;
	articles?: ArticleSuggestion[];
};

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
	"invoice.in": "Rechnung (eingehend)",
	"invoice.out": "Rechnung (ausgehend)",
	"bank.statement": "Kontoauszug",
	"bank.transfer": "Überweisungsbeleg",
	"tax.filing": "Steuermeldung",
	"income.report": "Einkommensmeldung",
	unknown: "Unbekannt",
};

export function documentTypeLabel(type: string | undefined): string {
	if (!type) {
		return "";
	}
	return DOCUMENT_TYPE_LABELS[type] || type;
}

/** Prefill/Kreditor-Mapping nur bei erkannten Rechnungsarten. */
export function isInvoiceDocumentType(type: string | undefined): boolean {
	return type === "invoice.in" || type === "invoice.out";
}

const ibanPattern = /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/;
const amountPattern = /\b(\d{1,7}[.,]\d{2})\b/;
const taxPattern = /\b(19|7)\s*%/;
const invoicePattern = /\b(?:RE|RG|INV|Rechnung(?:snummer)?[:\s]+)([A-Z0-9][A-Z0-9/-]{2,})\b/i;

function fieldValue(root: Element, id: string): string {
	const fields = Array.from(root.getElementsByTagName("*")).filter((node) => node.localName === "Field" && node.getAttribute("id") === id);
	for (const field of fields) {
		const value = (field.getAttribute("value") || "").trim();
		if (value) {
			return value;
		}
	}
	return "";
}

function cleanArticleName(name: string): string {
	return name
		.replace(/\s*Ursprungsland\s*:\s*[A-Z]{2}\b/gi, " ")
		.replace(/\bUrsprungsland\s*:?\s*/gi, " ")
		.replace(/\s*Stat\.?\s*Waren\s*Nr\.?\s*:?\s*\S+/gi, " ")
		.replace(/\s*WHG\b/gi, " ")
		.replace(/\s+/g, " ")
		.replace(/^[,;/\-\s]+|[,;/\-\s]+$/g, "")
		.trim();
}

function articleFromNode(article: Element): ArticleSuggestion {
	const value = (id: string) => {
		const field = Array.from(article.children).find((node) => node.localName === "Field" && node.getAttribute("id") === id);
		return (field?.getAttribute("value") || "").trim();
	};
	const suggestion: ArticleSuggestion = {};
	const name = cleanArticleName(value("article.name"));
	const amount = value("article.amount.brutto");
	const count = value("article.count");
	const id = value("article.id");
	const taxRate = value("article.tax.rate");
	if (name) {
		suggestion.name = name;
	}
	if (amount) {
		suggestion.amount = amount.replace(",", ".");
	}
	if (count) {
		suggestion.count = count;
	}
	if (id) {
		suggestion.id = id;
	}
	if (taxRate) {
		suggestion.taxRate = taxRate;
	}
	return suggestion;
}

/** Liest kanonische FieldIds aus DocmanIntelligence / Intelligence Sidecar. */
export function suggestionsFromSidecar(xml: string): DocumentSuggestions | null {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	if (doc.getElementsByTagName("parsererror").length > 0) {
		return null;
	}
	const root = doc.documentElement;
	if (!root || !["DocmanIntelligence", "Intelligence"].includes(root.localName)) {
		return null;
	}
	if ((root.getAttribute("status") || "") === "error") {
		return null;
	}
	const status = root.getAttribute("status") || "";
	if (status && status !== "done" && !fieldValue(root, "invoice.id")) {
		return null;
	}
	const suggestions: DocumentSuggestions = {};
	const document = Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "Document");
	const documentType = (document?.getAttribute("type") || "").trim();
	if (documentType) {
		suggestions.documentType = documentType;
	}
	if (document?.getAttribute("quality")) {
		suggestions.documentTypeQuality = document.getAttribute("quality") || "";
	}
	const number = fieldValue(root, "invoice.id") || Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "InvoiceNumber")?.getAttribute("value") || "";
	const date = fieldValue(root, "invoice.date") || Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "InvoiceDate")?.getAttribute("value") || "";
	const amount =
		fieldValue(root, "invoice.amount.payable") ||
		fieldValue(root, "invoice.amount.brutto") ||
		Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "PayableAmount")?.getAttribute("value") ||
		"";
	const tax = fieldValue(root, "invoice.tax.rate");
	const iban = fieldValue(root, "sender.iban") || Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "IBAN")?.getAttribute("value") || "";
	const seller = fieldValue(root, "sender.name");
	const customerNumber = fieldValue(root, "invoice.customer.id");
	const account = Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "Account");
	const source = Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "Source");
	if (number) {
		suggestions.invoiceNumber = number;
	}
	if (date) {
		suggestions.date = date;
	}
	if (amount) {
		suggestions.amount = amount.replace(",", ".");
	}
	if (tax) {
		suggestions.tax = tax;
	}
	if (iban) {
		suggestions.iban = iban.replace(/\s+/g, "");
	}
	if (seller) {
		suggestions.seller = seller;
	}
	if (customerNumber) {
		suggestions.customerNumber = customerNumber;
	}
	if (account?.getAttribute("id")) {
		suggestions.accountId = account.getAttribute("id") || "";
	}
	if (source?.getAttribute("origin")) {
		suggestions.origin = source.getAttribute("origin") || "";
	}
	const skonto = fieldValue(root, "invoice.amount.skonto");
	const discount = fieldValue(root, "invoice.amount.discount");
	const dunning = fieldValue(root, "invoice.amount.dunning");
	if (skonto) {
		suggestions.skonto = skonto;
	}
	if (discount) {
		suggestions.discount = discount;
	}
	if (dunning) {
		suggestions.dunning = dunning;
	}
	const articles = Array.from(root.getElementsByTagName("*"))
		.filter((node) => node.localName === "Article")
		.map(articleFromNode)
		.filter((item) => item.name || item.amount || item.id);
	if (articles.length) {
		suggestions.articles = articles;
	}
	const plain = Array.from(root.getElementsByTagName("*")).find((n) => n.localName === "Text")?.textContent || "";
	if (!suggestions.customerNumber) {
		const customer = plain.match(/\bKunde(?:nnr\.?|n-?nr\.?)?\s*[:#]?\s*(\d{3,12})\b/i);
		if (customer) {
			suggestions.customerNumber = customer[1];
		}
	}
	if (!suggestions.tax) {
		const taxMatch =
			plain.match(/\b(?:MwSt|USt|Mehrwertsteuer)\b[^0-9%]{0,12}(19|7|0)\s*[,.]?\s*0?\s*%/i) ||
			plain.match(/\b(19|7)\s*[,.]?\s*0?\s*%/);
		if (taxMatch) {
			suggestions.tax = taxMatch[1];
		}
	}
	if (!suggestions.iban) {
		const compact = plain.replace(/[\s\-]+/g, "").toUpperCase();
		const ibanMatch = compact.match(/[A-Z]{2}\d{2}[A-Z0-9]{10,30}/);
		if (ibanMatch && ibanMatch[0].length >= 15 && ibanMatch[0].length <= 34) {
			suggestions.iban = ibanMatch[0];
		}
	}
	return suggestions;
}

export async function recognizeFile(file: File): Promise<DocumentSuggestions> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	let text = "";
	const step = 200_000;
	for (let offset = 0; offset < bytes.length; offset += step) {
		text += new TextDecoder("latin1").decode(bytes.subarray(offset, offset + step));
	}
	const suggestions: DocumentSuggestions = {};
	const iban = text.match(ibanPattern);
	if (iban) {
		suggestions.iban = iban[0];
	}
	const german = text.match(/\b(\d{2})\.(\d{2})\.(20\d{2})\b/);
	const iso = text.match(/\b(20\d{2})[-.](\d{2})[-.](\d{2})\b/);
	if (german && Number(german[2]) >= 1 && Number(german[2]) <= 12 && Number(german[1]) >= 1 && Number(german[1]) <= 31) {
		suggestions.date = `${german[3]}-${german[2]}-${german[1]}`;
	} else if (iso && Number(iso[2]) >= 1 && Number(iso[3]) >= 1 && Number(iso[3]) <= 31) {
		suggestions.date = `${iso[1]}-${iso[2]}-${iso[3]}`;
	}
	const amount = text.match(amountPattern);
	if (amount) {
		suggestions.amount = amount[1].replace(",", ".");
	}
	const tax = text.match(taxPattern);
	if (tax) {
		suggestions.tax = tax[1];
	}
	const invoice = text.match(invoicePattern);
	if (invoice) {
		suggestions.invoiceNumber = invoice[1];
	}
	return suggestions;
}

function ensureChild(parent: Element, name: string): Element {
	const existing = Array.from(parent.children).find((node) => node.localName === name);
	if (existing) {
		return existing;
	}
	const created = parent.ownerDocument.createElement(name);
	parent.appendChild(created);
	return created;
}

function taxKeyFromRate(rate: string): string {
	if (rate === "19") {
		return "L-19";
	}
	if (rate === "7") {
		return "L-7";
	}
	if (rate === "0") {
		return "L-0";
	}
	return "";
}

export function applyInvoiceSuggestions(process: Element, suggestions: DocumentSuggestions, creditorKto: string) {
	if (suggestions.documentType && !isInvoiceDocumentType(suggestions.documentType)) {
		return;
	}
	if (suggestions.date && !process.getAttribute("date")) {
		process.setAttribute("date", suggestions.date);
		const task = process.getElementsByTagName("InvoiceInTask")[0];
		task?.setAttribute("date", suggestions.date);
		const month = suggestions.date.slice(5, 7);
		if (/^(0[1-9]|1[0-2])$/.test(month)) {
			process.setAttribute("binder", month);
		}
	}
	if (suggestions.amount) {
		const total = process.getElementsByTagName("TotalAmount")[0];
		const current = (total?.getAttribute("value") || "").trim();
		if (!current || current === "0" || current === "0.00") {
			const storno = process.getElementsByTagName("InvoiceInTask")[0]?.getAttribute("isStorno") === "true";
			const raw = suggestions.amount.replace(/^-/, "");
			total?.setAttribute("value", storno ? raw : `-${raw}`);
		}
	}
	if (suggestions.invoiceNumber) {
		const ref = process.getElementsByTagName("RefID")[0];
		if (ref && !(ref.textContent || "").trim()) {
			ref.textContent = suggestions.invoiceNumber;
		}
	}
	if (creditorKto) {
		const owner = process.getElementsByTagName("Owner")[0];
		if (owner && !owner.textContent?.trim()) {
			owner.textContent = creditorKto;
		}
	}
	const extras = [
		suggestions.customerNumber && `Kundennummer: ${suggestions.customerNumber}`,
		suggestions.skonto && `Skonto: ${suggestions.skonto}`,
		suggestions.discount && `Rabatt: ${suggestions.discount}`,
		suggestions.dunning && `Mahngebühr: ${suggestions.dunning}`,
	].filter(Boolean);
	if (extras.length) {
		const notes = process.getElementsByTagName("Notes")[0];
		if (notes && !(notes.textContent || "").includes("Kundennummer") && !(notes.textContent || "").includes("Skonto")) {
			const prefix = (notes.textContent || "").trim();
			notes.textContent = [prefix, extras.join("; ")].filter(Boolean).join(" — ");
		}
	}
	if (suggestions.origin === "digital" || suggestions.origin === "scan") {
		const files = Array.from(process.getElementsByTagName("File"));
		for (const file of files) {
			if ((file.getAttribute("doctype") || "undefined") === "undefined") {
				file.setAttribute("doctype", suggestions.origin === "scan" ? "paper" : "digital");
			}
		}
	}
	const article = suggestions.articles?.[0];
	const commodity = process.getElementsByTagName("CommodityTask")[0];
	if (commodity && article) {
		const storno = commodity.getAttribute("isStorno") === "true";
		const description = ensureChild(commodity, "Description");
		if (!(description.textContent || "").trim() && article.name) {
			const label = article.id ? `${article.id}: ${article.name}` : article.name;
			description.textContent = storno ? `(STORNO) ${label}` : label;
		}
		const amount = ensureChild(commodity, "Amount");
		if (!(amount.getAttribute("value") || "").trim() && article.amount) {
			const raw = article.amount.replace(/^-/, "");
			amount.setAttribute("value", storno ? raw : `-${raw}`);
			if (!amount.getAttribute("unit")) {
				amount.setAttribute("unit", "EUR");
			}
		}
		const tax = ensureChild(commodity, "Tax");
		const rate = article.taxRate || suggestions.tax || "";
		const key = taxKeyFromRate(rate);
		if (key && !tax.getAttribute("key")) {
			tax.setAttribute("key", key);
			if (!tax.getAttribute("region")) {
				tax.setAttribute("region", "inland");
			}
			if (!tax.getAttribute("type")) {
				tax.setAttribute("type", "GOODS");
			}
		}
	}
}

/** Liest eingebettete DocmanIntelligence aus einem File-Element. */
export function intelligenceFromFile(file: Element | null | undefined): string {
	if (!file) {
		return "";
	}
	const node = Array.from(file.children).find((child) => child.localName === "DocmanIntelligence");
	return node ? new XMLSerializer().serializeToString(node) : "";
}

/** Übernimmt Document-Intelligence-Metadaten in das File-Element des Tasks. */
export function attachIntelligenceToFile(file: Element, intelXml: string): boolean {
	const raw = intelXml.trim();
	if (!raw) {
		return false;
	}
	const parsed = new DOMParser().parseFromString(raw, "application/xml");
	if (parsed.getElementsByTagName("parsererror").length > 0) {
		return false;
	}
	const root = parsed.documentElement;
	if (!root || !["DocmanIntelligence", "Intelligence"].includes(root.localName)) {
		return false;
	}
	Array.from(file.children)
		.filter((child) => child.localName === "DocmanIntelligence" || child.localName === "Intelligence")
		.forEach((child) => child.remove());
	const imported = file.ownerDocument.importNode(root, true);
	if (imported.localName !== "DocmanIntelligence") {
		const wrapper = file.ownerDocument.createElement("DocmanIntelligence");
		Array.from(imported.attributes).forEach((attr) => wrapper.setAttribute(attr.name, attr.value));
		while (imported.firstChild) {
			wrapper.appendChild(imported.firstChild);
		}
		file.insertBefore(wrapper, file.firstChild);
	} else {
		file.insertBefore(imported, file.firstChild);
	}
	return true;
}

/** Formular-Vorschläge und Übernahmeziele aus DocumentSuggestions. */
export function formSuggestionsFromIntel(
	intel: DocumentSuggestions,
	options: { creditorKto?: string; storno?: boolean } = {},
): { process: Record<string, string>; invoice: Record<string, string>; tax: string } {
	const written: { process: Record<string, string>; invoice: Record<string, string>; tax: string } = {
		process: {},
		invoice: {},
		tax: "",
	};
	if (intel.documentType && !isInvoiceDocumentType(intel.documentType)) {
		return written;
	}
	written.tax = intel.tax || "";
	if (intel.date) {
		written.process["@date"] = intel.date;
		written.invoice["@date"] = intel.date;
	}
	if (intel.invoiceNumber) {
		written.invoice.RefID = intel.invoiceNumber;
	}
	if (options.creditorKto) {
		written.invoice.Owner = options.creditorKto;
	}
	if (intel.amount) {
		const raw = intel.amount.replace(/^-/, "");
		written.process["TotalAmount/@value"] = options.storno ? raw : `-${raw}`;
	}
	if (intel.articles?.[0]?.name) {
		written.invoice["CommodityTask/Description"] = intel.articles[0].name;
	}
	if (intel.articles?.[0]?.amount) {
		const raw = intel.articles[0].amount.replace(/^-/, "");
		written.invoice["CommodityTask/Amount/@value"] = options.storno ? raw : `-${raw}`;
	}
	return written;
}

export type IntelApplyTarget = {
	scope: "process" | "invoice";
	xpath: string;
};

export type IntelFieldRow = {
	id: string;
	label: string;
	value: string;
	apply?: IntelApplyTarget;
};

/** Strukturierte Zeilen für die manuelle Intel-Ansicht inkl. optionaler Formular-Ziele. */
export function intelFieldRows(
	intel: DocumentSuggestions,
	options: { creditorKto?: string; storno?: boolean } = {},
): IntelFieldRow[] {
	const form = formSuggestionsFromIntel(intel, options);
	const rows: IntelFieldRow[] = [];
	const push = (id: string, label: string, value: string | undefined, apply?: IntelApplyTarget) => {
		const trimmed = (value || "").trim();
		if (!trimmed) {
			return;
		}
		rows.push({ id, label, value: trimmed, apply });
	};
	push("documentType", "Dokumentenart", documentTypeLabel(intel.documentType));
	push("invoiceNumber", "Rechnungsnummer", intel.invoiceNumber, form.invoice.RefID ? { scope: "invoice", xpath: "RefID" } : undefined);
	push("date", "Datum", intel.date, form.invoice["@date"] ? { scope: "invoice", xpath: "@date" } : undefined);
	push(
		"amount",
		"Betrag",
		form.invoice["CommodityTask/Amount/@value"] || form.process["TotalAmount/@value"] || intel.amount,
		form.invoice["CommodityTask/Amount/@value"]
			? { scope: "invoice", xpath: "CommodityTask/Amount/@value" }
			: form.process["TotalAmount/@value"]
				? { scope: "process", xpath: "TotalAmount/@value" }
				: undefined,
	);
	push("tax", "Steuer %", intel.tax);
	push("iban", "IBAN", intel.iban);
	push("seller", "Absender", intel.seller);
	push("customerNumber", "Kundennummer", intel.customerNumber);
	push("accountId", "Konto (erkannt)", intel.accountId);
	push("owner", "Halter (Kreditor)", form.invoice.Owner, form.invoice.Owner ? { scope: "invoice", xpath: "Owner" } : undefined);
	push("origin", "Herkunft", intel.origin === "scan" ? "Scan" : intel.origin === "digital" ? "Digital" : intel.origin);
	push("skonto", "Skonto", intel.skonto);
	push("discount", "Rabatt", intel.discount);
	push("dunning", "Mahngebühr", intel.dunning);
	(intel.articles || []).forEach((article, index) => {
		const prefix = intel.articles && intel.articles.length > 1 ? `Position ${index + 1}` : "Position";
		const first = index === 0;
		push(`article-${index}-id`, `${prefix} Nr.`, article.id);
		push(
			`article-${index}-name`,
			`${prefix} Text`,
			article.name,
			first && form.invoice["CommodityTask/Description"]
				? { scope: "invoice", xpath: "CommodityTask/Description" }
				: undefined,
		);
		push(
			`article-${index}-amount`,
			`${prefix} Betrag`,
			first ? form.invoice["CommodityTask/Amount/@value"] || article.amount : article.amount,
			first && form.invoice["CommodityTask/Amount/@value"]
				? { scope: "invoice", xpath: "CommodityTask/Amount/@value" }
				: undefined,
		);
		push(`article-${index}-count`, `${prefix} Menge`, article.count);
		push(`article-${index}-tax`, `${prefix} Steuer %`, article.taxRate);
	});
	return rows;
}

/** Warnt, wenn Vorlagen-Steuer und erkannte Steuer nicht zusammenpassen. */
export function taxMismatchWarning(templateTaxKey: string, detectedRate: string): string {
	const key = templateTaxKey || "";
	const rate = detectedRate || "";
	if (!key || !rate) {
		return "";
	}
	if (key.includes("19") && rate !== "19") {
		return `Buchungsvorlage Steuer ${key}, Beleg zeigt ${rate} %`;
	}
	if (key.includes("7") && rate !== "7") {
		return `Buchungsvorlage Steuer ${key}, Beleg zeigt ${rate} %`;
	}
	if ((key.includes("-0") || key.endsWith("0")) && rate !== "0" && !key.includes("10") && !key.includes("19") && !key.includes("70")) {
		return `Buchungsvorlage Steuer ${key}, Beleg zeigt ${rate} %`;
	}
	return "";
}
