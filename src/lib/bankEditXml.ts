import { parseDisplayAmount, parseDisplayDate, DateStyle } from "./displayFormat";

export type OnlineProcedure = {
	code: string;
	name: string;
	enabled: boolean;
};

export type OnlineFields = {
	/** OnlineBanking/@enabled — false pausiert FinTS, Config bleibt gespeichert */
	enabled: boolean;
	authType: string;
	/** FinTS-Benutzerkennung (NEED_USERID), XML: OnlineBanking/Auth/UserID */
	userId: string;
	/** FinTS-Kundenkennung (NEED_CUSTOMERID), XML: OnlineBanking/Auth/CustomerID */
	customerId: string;
	pin: string;
	/** FinTS-Kontonummer (OnlineBanking/AccountNumber); Pflicht nur bei aktivem FinTS */
	accountNumber: string;
	/** Runtime: geladene hbci4java-Modulversion (API-Attribut, nicht speichern) */
	hbciModule: string;
	/** Runtime: AccountNumber wie an FinTS übergeben (API-Attribut, nicht speichern) */
	fintsAccount: string;
	hostname: string;
	port: string;
	messageIn: string;
	messageOut: string;
	passport: string;
	/** OnlineBanking/Parameters/Parameter[@name=historyDays] — Umsatz-Lookback in Tagen */
	historyDays: string;
	/** OnlineBanking/Parameters/Parameter[@name=updateIntervalHours] — Auto-Update-Intervall */
	updateIntervalHours: string;
	/** @enabled am updateIntervalHours-Parameter (Default true) */
	updateIntervalEnabled: boolean;
	/** Docman-Freigabe Geschäftsvorfälle */
	procedures: OnlineProcedure[];
	clientId: string;
	secret: string;
	environment: string;
};

export type AccountKind = "Bank" | "Kasse" | "PayPal";

export function accountKind(account: Element | null | undefined): AccountKind {
	const given = account?.getAttribute("kind") || "";
	if (given === "Bank" || given === "Kasse" || given === "PayPal") {
		return given;
	}
	const detail = account ? child(account, "BankAccountDetail") : null;
	const ids = [account?.getAttribute("kto") || "", textOf(detail, "AccountNick"), textOf(detail, "AccountName")]
		.map((value) => value.trim().toLowerCase());
	if (ids.includes("paypal")) {
		return "PayPal";
	}
	if (ids.includes("kasse")) {
		return "Kasse";
	}
	return "Bank";
}

export const SALES_TYPES = [
	{ key: "0", name: "Unknown" },
	{ key: "008", name: "Dauerauftrag Belastung" },
	{ key: "082", name: "Einzahlungen" },
	{ key: "105", name: "Einzelbuchung Soll, SEPA Core" },
	{ key: "106", name: "SEPA Cards Clearing (Einzelbuchung-Soll)" },
	{ key: "107", name: "SEPA Direct Debit (Einzelbuchung-Soll, mit Karte am PoS)" },
	{ key: "116", name: "Einzelbuchung Soll" },
	{ key: "118", name: "Einzelbuchung Soll" },
	{ key: "166", name: "Einzelbuchung Haben" },
	{ key: "168", name: "Einzelbuchung Haben" },
	{ key: "181", name: "Wiedergutschrift Haben, SEPA Core" },
	{ key: "835", name: "sonstige nicht definierte GV-Arten" },
];

export const AUTH_TYPES = [
	{ value: "901", label: "PIN/TAN" },
	{ value: "911", label: "smsTAN" },
	{ value: "912", label: "chip-TAN (optisch HHD1.4)" },
	{ value: "913", label: "chip-TAN (manuell HHD1.4)" },
	{ value: "920", label: "chip-TAN" },
	{ value: "930", label: "mobile-TAN" },
	{ value: "940", label: "Bank-App" },
	{ value: "955", label: "photo-TAN / QR-TAN" },
];
const AUTH_TYPE_CODES = AUTH_TYPES.map((item) => item.value);
const ACCOUNTING_ATTRIBUTES = ["id", "isStorno", "oid", "saldoAmount", "saldoTimestamp", "origin", "isSepa", "isCamt", "budgetCategory"];

export function child(parent: Element, name: string): Element | null {
	return Array.from(parent.children).find((node) => node.localName === name) || null;
}

export function textOf(parent: Element | null, name: string): string {
	return parent ? child(parent, name)?.textContent || "" : "";
}

export function setText(parent: Element, name: string, value: string) {
	const found = child(parent, name);
	const node = found || parent.ownerDocument.createElement(name);
	node.textContent = value;
	if (!found) {
		parent.appendChild(node);
	}
}

/** Reihenfolge laut Bank.xsd (BankAccountDetail). UserID/CustomerID liegen unter OnlineBanking/Auth. */
const DETAIL_ORDER = [
	"BankName",
	"AccountName",
	"AccountNick",
	"KTNR",
	"BLZ",
	"IBAN",
	"BIC",
	"CustomerName",
	"CurrencyUnit",
	"OnlineBanking",
	"Notes",
];

const AUTH_ORDER = ["UserID", "CustomerID", "PIN"];

function orderAuthChildren(auth: Element) {
	const byName = new Map<string, Element[]>();
	Array.from(auth.children).forEach((node) => {
		const list = byName.get(node.localName) || [];
		list.push(node);
		byName.set(node.localName, list);
	});
	AUTH_ORDER.forEach((name) => {
		(byName.get(name) || []).forEach((node) => auth.appendChild(node));
		byName.delete(name);
	});
	byName.forEach((list) => {
		list.forEach((node) => auth.appendChild(node));
	});
}

function removeChildNamed(parent: Element, name: string) {
	const found = child(parent, name);
	if (found) {
		parent.removeChild(found);
	}
}

export function readParameter(online: Element | null, name: string): string {
	if (!online) {
		return "";
	}
	const parameters = child(online, "Parameters");
	if (!parameters) {
		return "";
	}
	const found = Array.from(parameters.children).find(
		(node) => node.localName === "Parameter" && node.getAttribute("name") === name,
	);
	return found?.textContent?.trim() || "";
}

function findParameter(online: Element | null, name: string): Element | null {
	if (!online) {
		return null;
	}
	const parameters = child(online, "Parameters");
	if (!parameters) {
		return null;
	}
	return (
		Array.from(parameters.children).find(
			(node) => node.localName === "Parameter" && node.getAttribute("name") === name,
		) || null
	);
}

function setParameter(
	online: Element,
	name: string,
	value: string,
	opts?: { enabled?: boolean; removeIfEmpty?: boolean },
) {
	let parameters = child(online, "Parameters");
	if (!parameters) {
		parameters = online.ownerDocument.createElement("Parameters");
		online.appendChild(parameters);
	}
	const existing = Array.from(parameters.children).find(
		(node) => node.localName === "Parameter" && node.getAttribute("name") === name,
	) as Element | undefined;
	const trimmed = value.trim();
	if (!trimmed && opts?.removeIfEmpty !== false) {
		if (existing) {
			parameters.removeChild(existing);
		}
		return;
	}
	const node = existing || online.ownerDocument.createElement("Parameter");
	node.setAttribute("name", name);
	node.textContent = trimmed;
	if (opts && "enabled" in opts && opts.enabled !== undefined) {
		node.setAttribute("enabled", opts.enabled ? "true" : "false");
	} else {
		node.removeAttribute("enabled");
	}
	if (!existing) {
		parameters.appendChild(node);
	}
}

function orderDetailChildren(detail: Element) {
	const byName = new Map<string, Element[]>();
	Array.from(detail.children).forEach((node) => {
		const list = byName.get(node.localName) || [];
		list.push(node);
		byName.set(node.localName, list);
	});
	DETAIL_ORDER.forEach((name) => {
		(byName.get(name) || []).forEach((node) => detail.appendChild(node));
		byName.delete(name);
	});
	byName.forEach((list) => {
		list.forEach((node) => detail.appendChild(node));
	});
}

/** MessageIn/Out auf den aktuellen Mandanten korrigieren (Legacy oft …/tenants/bintellix/…). */
export function normalizeMessageUrl(url: string, tenant: string, bankAccount: string, kind: "send" | "receive"): string {
	const raw = (url || "").trim();
	const expected = `/api/text/tenants/${tenant}/messages/${bankAccount}/${kind}`;
	if (!raw) {
		return expected;
	}
	const path = raw.replace(/^https?:\/\/[^/]+/, "");
	const fixed = path.replace(
		/\/tenants\/[^/]+\/messages\/[^/]+\//,
		`/tenants/${tenant}/messages/${bankAccount}/`,
	);
	return fixed.startsWith("/") ? fixed : expected;
}

export function readOnline(
	detail: Element,
	opts?: { tenant?: string; bankAccount?: string },
): OnlineFields {
	const online = child(detail, "OnlineBanking");
	const auth = online ? child(online, "Auth") : null;
	// Legacy: BankUserID/CustomerID lagen unter BankAccountDetail.
	const userId =
		textOf(auth, "UserID") ||
		textOf(auth, "BankUserID") ||
		textOf(detail, "BankUserID") ||
		textOf(detail, "UserID");
	const customerId = textOf(auth, "CustomerID") || textOf(detail, "CustomerID");
	const accountNumberEl = online ? child(online, "AccountNumber") : null;
	const ktnr = textOf(detail, "KTNR").replace(/\s/g, "");
	const accountNumber = accountNumberEl?.textContent?.trim() || "";
	const proceduresEl = online ? child(online, "Procedures") : null;
	const procedures: OnlineProcedure[] = proceduresEl
		? Array.from(proceduresEl.children)
				.filter((node) => node.localName === "Procedure")
				.map((node) => ({
					code: node.getAttribute("code") || "",
					name: node.getAttribute("name") || "",
					enabled: node.getAttribute("enabled") === "true",
				}))
				.filter((item) => item.code)
		: [];
	const tenant = (opts?.tenant || "").trim();
	const bankAccount = (opts?.bankAccount || "").trim();
	const messageInRaw = online ? child(online, "MessageIn")?.getAttribute("url") || "" : "";
	const messageOutRaw = online ? child(online, "MessageOut")?.getAttribute("url") || "" : "";
	const passportRaw = online ? child(online, "Passport")?.getAttribute("url") || "" : "";
	const pin = textOf(auth, "PIN");
	const hostname = textOf(online, "Hostname");
	const hasContent = Boolean(
		userId ||
		customerId ||
		(pin && !/^\*+$/.test(pin.trim())) ||
		accountNumber ||
		hostname ||
		messageInRaw.trim() ||
		messageOutRaw.trim() ||
		passportRaw.trim() ||
		procedures.length > 0 ||
		textOf(online ? child(online, "PayPal") : null, "ClientID").trim() !== "",
	);
	const attrEnabled = online?.getAttribute("enabled");
	const enabled =
		attrEnabled === "false" ? false : attrEnabled === "true" ? true : hasContent;
	return {
		enabled,
		authType: auth?.getAttribute("type") || "901",
		userId,
		customerId,
		pin,
		// Leeres AccountNumber (häufig in Altjahren) → KTNR als FinTS-Kontonummer vorschlagen.
		accountNumber: accountNumber || ktnr,
		hbciModule: online?.getAttribute("hbci-module") || "",
		fintsAccount: online?.getAttribute("fints-account") || "",
		hostname,
		port: textOf(online, "Port"),
		messageIn:
			tenant && bankAccount
				? normalizeMessageUrl(messageInRaw, tenant, bankAccount, "send")
				: messageInRaw,
		messageOut:
			tenant && bankAccount
				? normalizeMessageUrl(messageOutRaw, tenant, bankAccount, "receive")
				: messageOutRaw,
		passport: passportRaw,
		historyDays: readParameter(online, "historyDays"),
		updateIntervalHours: readParameter(online, "updateIntervalHours") || "24",
		updateIntervalEnabled: (() => {
			const param = findParameter(online, "updateIntervalHours");
			if (!param) {
				return true;
			}
			const raw = param.getAttribute("enabled");
			return raw == null || raw === "" || raw === "true";
		})(),
		procedures,
		clientId: textOf(online ? child(online, "PayPal") : null, "ClientID"),
		secret: textOf(online ? child(online, "PayPal") : null, "Secret"),
		environment: textOf(online ? child(online, "PayPal") : null, "Environment") === "sandbox" ? "sandbox" : "live",
	};
}

export function onlineIsEmpty(fields: OnlineFields): boolean {
	return (
		!fields.userId.trim() &&
		!fields.customerId.trim() &&
		!fields.pin.trim() &&
		!fields.accountNumber.trim() &&
		!fields.hostname.trim() &&
		!fields.port.trim() &&
		!fields.messageIn.trim() &&
		!fields.messageOut.trim() &&
		!fields.passport.trim() &&
		fields.procedures.length === 0 &&
		!fields.clientId.trim() &&
		!fields.secret.trim()
	);
}

/** FinTS-Felder vorhanden (unabhängig von @enabled). */
export function onlineHasConfig(fields: OnlineFields): boolean {
	const pin = fields.pin.trim();
	return Boolean(
		fields.hostname.trim() ||
		fields.userId.trim() ||
		(pin && !isMaskedPin(pin)) ||
		fields.accountNumber.trim() ||
		fields.messageIn.trim() ||
		fields.messageOut.trim() ||
		fields.passport.trim() ||
		fields.procedures.length > 0 ||
		fields.clientId.trim() !== "" ||
		(fields.secret.trim() !== "" && !isMaskedPin(fields.secret)),
	);
}

/** FinTS aktiv und konfiguriert — für Pflichtfeld-Checks und Persistenz. */
export function onlineIsActive(fields: OnlineFields): boolean {
	return fields.enabled && onlineHasConfig(fields);
}

export function isMaskedPin(value: string): boolean {
	return /^\*+$/.test(value.trim());
}

/** Entfernt maskierte PIN-Werte aus dem DOM, damit Speichern nie **** persistiert. */
export function clearMaskedPinInDocument(detail: Element | null | undefined) {
	if (!detail) {
		return;
	}
	const online = child(detail, "OnlineBanking");
	const auth = online ? child(online, "Auth") : null;
	const pin = auth ? child(auth, "PIN") : null;
	if (pin && isMaskedPin(pin.textContent || "")) {
		pin.textContent = "";
	}
}

/** Baut ein bearbeitbares BankAccount-Dokument aus /detail und optional /banks/{id} (Accountings). */
export function assembleBankDocument(detailXml: string, accountingsXml = ""): Document {
	const detailDoc = new DOMParser().parseFromString(detailXml, "application/xml");
	const root = detailDoc.documentElement;
	if (root?.localName !== "BankAccount") {
		throw new Error("Die Bankdetails enthalten kein Bankkonto.");
	}
	let detail = detailDoc.getElementsByTagName("BankAccountDetail")[0];
	if (!detail) {
		detail = detailDoc.createElement("BankAccountDetail");
		root.appendChild(detail);
	}
	let accountings = detailDoc.getElementsByTagName("Accountings")[0];
	if (!accountings && accountingsXml.trim()) {
		const movements = new DOMParser().parseFromString(accountingsXml, "application/xml");
		const incoming = movements.documentElement;
		if (incoming?.localName === "Accountings") {
			accountings = detailDoc.importNode(incoming, true) as Element;
			root.appendChild(accountings);
		} else if (incoming?.localName === "BankAccount") {
			const nested = incoming.getElementsByTagName("Accountings")[0];
			if (nested) {
				accountings = detailDoc.importNode(nested, true) as Element;
				root.appendChild(accountings);
			}
		}
	}
	if (!accountings) {
		accountings = detailDoc.createElement("Accountings");
		accountings.setAttribute("saldoInitAmount", "0");
		root.appendChild(accountings);
	}
	if (!child(detail, "Notes")) {
		detail.appendChild(detailDoc.createElement("Notes"));
	}
	return detailDoc;
}

/** @deprecated Prefer assembleBankDocument(detailXml, accountingsXml). */
export function mergeOnlineBanking(accountXml: string, detailXml: string): Document {
	const primary = new DOMParser().parseFromString(detailXml, "application/xml");
	if (primary.documentElement?.localName === "BankAccount") {
		return assembleBankDocument(detailXml, accountXml);
	}
	return assembleBankDocument(accountXml, detailXml);
}

export function newAccountingId(): string {
	const uuid = window.crypto?.randomUUID?.() || `${Date.now()}-0000-4000-8000-000000000000`;
	return `PAY${uuid}`;
}

export function appendAccounting(accountings: Element, currency: string, origin = "Manual") {
	const today = new Date().toISOString().slice(0, 10);
	const accounting = accountings.ownerDocument.createElement("Accounting");
	accounting.setAttribute("id", newAccountingId());
	accounting.setAttribute("oid", "");
	accounting.setAttribute("saldoTimestamp", "2000-01-01T00:00:00");
	accounting.setAttribute("saldoAmount", "0.00");
	accounting.setAttribute("budgetCategory", "");
	if (origin) {
		accounting.setAttribute("origin", origin);
	}
	const values: Array<[string, string, string?]> = [
		["BookingDate", today],
		["ValueDate", today],
		["SalesType", "Unknown", "0"],
		["Recipient", ""],
		["PaymentDetail", ""],
		["Usage", ""],
		["IBAN", ""],
		["BIC", ""],
		["MandantRef", ""],
		["CustomerRef", "NONREF"],
		["EndToEndRef", "NOTPROVIDED"],
		["CreditorID", ""],
		["ExternalCosts", ""],
		["Amount", "0.00", "DEBIT"],
		["OriginalAmount", ""],
		["CurrencyUnit", currency || "EUR"],
	];
	values.forEach(([name, value, attribute]) => {
		const node = accountings.ownerDocument.createElement(name);
		node.textContent = value;
		if (name === "SalesType" && attribute) {
			node.setAttribute("key", attribute);
		}
		if (name === "Amount" && attribute) {
			node.setAttribute("type", attribute);
		}
		accounting.appendChild(node);
	});
	accountings.appendChild(accounting);
}

export function calculateSaldo(accountings: Element, accounting: Element) {
	const rows = Array.from(accountings.children).filter((node) => node.localName === "Accounting");
	const index = rows.indexOf(accounting);
	const previous = index > 0 ? Number(rows[index - 1].getAttribute("saldoAmount")) : Number(accountings.getAttribute("saldoInitAmount"));
	const amount = Number(textOf(accounting, "Amount"));
	const costs = Number(textOf(accounting, "ExternalCosts"));
	const base = Number.isFinite(previous) ? previous : 0;
	const next = base + (Number.isFinite(amount) ? amount : 0) + (Number.isFinite(costs) ? costs : 0);
	accounting.setAttribute("saldoAmount", next.toFixed(2));
}

function compact(value: string): string {
	return value.replace(/\s/g, "").toUpperCase();
}

export function rewritePaypalSaldo(accountings: Element) {
	const rows = Array.from(accountings.children).filter((node) => node.localName === "Accounting");
	const sorted = rows.slice().sort((left, right) => {
		const date = textOf(left, "ValueDate").localeCompare(textOf(right, "ValueDate"));
		if (date !== 0) {
			return date;
		}
		const stamp = (left.getAttribute("saldoTimestamp") || "").localeCompare(right.getAttribute("saldoTimestamp") || "");
		if (stamp !== 0) {
			return stamp;
		}
		return (left.getAttribute("id") || "").localeCompare(right.getAttribute("id") || "");
	});
	let saldo = Number(accountings.getAttribute("saldoInitAmount"));
	if (!Number.isFinite(saldo)) {
		saldo = 0;
	}
	sorted.forEach((row) => {
		accountings.appendChild(row);
		const amount = Number(textOf(row, "Amount"));
		saldo += Number.isFinite(amount) ? amount : 0;
		row.setAttribute("saldoAmount", saldo.toFixed(2));
	});
}

function applyPaypalOnline(detail: Element, fields: OnlineFields) {
	const existing = child(detail, "OnlineBanking");
	if (!fields.enabled && !fields.clientId.trim() && !fields.secret.trim()) {
		if (existing) {
			existing.parentNode?.removeChild(existing);
		}
		return;
	}
	const online = existing || detail.ownerDocument.createElement("OnlineBanking");
	if (!existing) {
		const notes = child(detail, "Notes");
		if (notes) {
			detail.insertBefore(online, notes);
		} else {
			detail.appendChild(online);
		}
	}
	Array.from(online.children).forEach((node) => {
		if (node.localName !== "Parameters" && node.localName !== "PayPal") {
			online.removeChild(node);
		}
	});
	online.setAttribute("provider", "PayPal");
	online.setAttribute("enabled", fields.enabled ? "true" : "false");
	online.removeAttribute("hbci-module");
	online.removeAttribute("fints-account");
	let paypal = child(online, "PayPal");
	if (!paypal) {
		paypal = detail.ownerDocument.createElement("PayPal");
		online.insertBefore(paypal, online.firstChild);
	}
	setText(paypal, "ClientID", fields.clientId.trim());
	setText(paypal, "Secret", isMaskedPin(fields.secret) ? "" : fields.secret.trim());
	setText(paypal, "Environment", fields.environment === "sandbox" ? "sandbox" : "live");
	setParameter(online, "historyDays", fields.historyDays, { removeIfEmpty: true });
	setParameter(online, "updateIntervalHours", fields.updateIntervalHours.trim() || "24", {
		enabled: fields.updateIntervalEnabled,
		removeIfEmpty: false,
	});
	if (!child(online, "Parameters")) {
		online.appendChild(detail.ownerDocument.createElement("Parameters"));
	}
	const parameters = child(online, "Parameters");
	if (parameters && paypal.nextSibling !== parameters) {
		online.insertBefore(paypal, parameters);
	}
}

function applyOnline(detail: Element, fields: OnlineFields) {
	const existing = child(detail, "OnlineBanking");
	removeChildNamed(detail, "BankUserID");
	removeChildNamed(detail, "CustomerID");
	removeChildNamed(detail, "UserID");
	// Weder aktiv noch Config → OnlineBanking entfernen (auch leeren GET-Wrapper).
	if (!fields.enabled && !onlineHasConfig(fields)) {
		if (existing) {
			existing.parentNode?.removeChild(existing);
		}
		return;
	}
	const online = existing || detail.ownerDocument.createElement("OnlineBanking");
	if (!existing) {
		const notes = child(detail, "Notes");
		if (notes) {
			detail.insertBefore(online, notes);
		} else {
			detail.appendChild(online);
		}
	}
	online.setAttribute("enabled", fields.enabled ? "true" : "false");
	online.removeAttribute("hbci-module");
	online.removeAttribute("fints-account");
	let auth = child(online, "Auth");
	if (!auth) {
		auth = detail.ownerDocument.createElement("Auth");
		online.insertBefore(auth, online.firstChild);
	}
	// Beliebigen von der Bank gelieferten SecMech-Code erlauben (nicht nur AUTH_TYPES).
	const authCode = fields.authType.trim();
	auth.setAttribute("type", authCode || "901");
	setText(auth, "UserID", fields.userId.trim());
	setText(auth, "CustomerID", fields.customerId.trim());
	removeChildNamed(auth, "BankUserID");
	// PIN aus dem Formular übernehmen; Maske (****) nicht speichern (Server behält dann die alte PIN).
	setText(auth, "PIN", isMaskedPin(fields.pin) ? "" : fields.pin.trim());
	orderAuthChildren(auth);
	const accountRaw = fields.accountNumber.trim();
	let accountNumber = child(online, "AccountNumber");
	if (accountRaw) {
		if (!accountNumber) {
			accountNumber = detail.ownerDocument.createElement("AccountNumber");
			const hostname = child(online, "Hostname");
			if (hostname) {
				online.insertBefore(accountNumber, hostname);
			} else {
				online.appendChild(accountNumber);
			}
		}
		accountNumber.removeAttribute("length");
		accountNumber.textContent = accountRaw;
	} else if (accountNumber) {
		accountNumber.parentNode?.removeChild(accountNumber);
	}
	// Schema aus URL entfernen (DNS/Probe brauchen host[/path], nicht https://…).
	setText(online, "Hostname", fields.hostname.trim().replace(/^https?:\/\//i, ""));
	setText(online, "Port", fields.port.trim() || "443");
	["MessageIn", "MessageOut", "Passport"].forEach((name, index) => {
		const value = [fields.messageIn, fields.messageOut, fields.passport][index].trim();
		let node = child(online, name);
		if (!node) {
			node = detail.ownerDocument.createElement(name);
			online.appendChild(node);
		}
		node.setAttribute("url", value);
	});
	removeChildNamed(online, "Procedures");
	if (fields.procedures.length > 0) {
		const procedures = detail.ownerDocument.createElement("Procedures");
		fields.procedures.forEach((item) => {
			if (!item.code.trim()) {
				return;
			}
			const node = detail.ownerDocument.createElement("Procedure");
			node.setAttribute("code", item.code.trim());
			if (item.name.trim()) {
				node.setAttribute("name", item.name.trim());
			}
			node.setAttribute("enabled", item.enabled ? "true" : "false");
			procedures.appendChild(node);
		});
		const parameters = child(online, "Parameters");
		if (parameters) {
			online.insertBefore(procedures, parameters);
		} else {
			online.appendChild(procedures);
		}
	}
	setParameter(online, "historyDays", fields.historyDays, { removeIfEmpty: true });
	const intervalHours = fields.updateIntervalHours.trim() || "24";
	setParameter(online, "updateIntervalHours", intervalHours, {
		enabled: fields.updateIntervalEnabled,
		removeIfEmpty: false,
	});
	if (!child(online, "Parameters")) {
		online.appendChild(detail.ownerDocument.createElement("Parameters"));
	}
	// Legacy-Felder unter BankAccountDetail entfernen (Schema: nur noch Auth/*).
	removeChildNamed(detail, "BankUserID");
	removeChildNamed(detail, "CustomerID");
	removeChildNamed(detail, "UserID");
}

function stripAttributes(element: Element, allowed: string[]) {
	Array.from(element.attributes).forEach((attribute) => {
		if (!allowed.includes(attribute.name)) {
			element.removeAttribute(attribute.name);
		}
	});
}

export function prepareBankAccount(
	source: Document,
	online: OnlineFields,
	opts?: { mode?: "connection" | "movements" | "full" },
): { xml: string } | { errors: string[] } {
	const mode = opts?.mode || "full";
	const doc = new DOMParser().parseFromString(new XMLSerializer().serializeToString(source.documentElement), "application/xml");
	const account = doc.documentElement;
	const detail = child(account, "BankAccountDetail");
	const accountings = child(account, "Accountings");
	if (!detail || !accountings) {
		return { errors: ["Kontostamm oder Kontobewegungen fehlen."] };
	}
	const kind = accountKind(account);
	stripAttributes(account, ["kto", "version", "hasOnlineBanking", "kind", "ledgerKto"]);
	stripAttributes(accountings, ["saldoInitAmount"]);
	if (!accountings.getAttribute("saldoInitAmount")) {
		accountings.setAttribute("saldoInitAmount", "0");
	}
	if (!child(detail, "Notes")) {
		detail.appendChild(doc.createElement("Notes"));
	}
	setText(detail, "IBAN", compact(textOf(detail, "IBAN")));
	setText(detail, "BIC", compact(textOf(detail, "BIC")));
	setText(detail, "BLZ", textOf(detail, "BLZ").replace(/\s/g, ""));
	setText(detail, "KTNR", textOf(detail, "KTNR").replace(/\s/g, ""));
	clearMaskedPinInDocument(detail);
	if (kind === "PayPal") {
		applyPaypalOnline(detail, online);
	} else if (kind === "Kasse") {
		const existing = child(detail, "OnlineBanking");
		if (existing) {
			existing.parentNode?.removeChild(existing);
		}
	} else {
		applyOnline(detail, online);
	}
	// Schema: UserID/CustomerID nur unter Auth — Legacy-Knoten unter Detail sicher entfernen.
	removeChildNamed(detail, "BankUserID");
	removeChildNamed(detail, "CustomerID");
	removeChildNamed(detail, "UserID");
	orderDetailChildren(detail);

	const errors: string[] = [];
	const kto = account.getAttribute("kto") || "";
	if (!/^[A-Za-z0-9]{5,15}$/.test(kto)) {
		errors.push("Die Konto-ID muss 5 bis 15 Buchstaben oder Ziffern haben.");
	}
	if (!/^([0-9]{5,11})?$/.test(textOf(detail, "KTNR"))) {
		errors.push("Die Kontonummer muss 5 bis 11 Ziffern haben.");
	}
	if (!/^([0-9]{8})?$/.test(textOf(detail, "BLZ"))) {
		errors.push("Die Bankleitzahl muss 8 Ziffern haben.");
	}
	if (!/^([A-Z]{2}[0-9]{20})?$/.test(textOf(detail, "IBAN"))) {
		errors.push("Die IBAN muss aus zwei Buchstaben und 20 Ziffern bestehen.");
	}
	if (!/^([A-Z0-9]{8,11})?$/.test(textOf(detail, "BIC"))) {
		errors.push("Der BIC muss 8 bis 11 Zeichen haben.");
	}
	if (!/^[A-Za-z_][\w.-]*$/.test(textOf(detail, "CurrencyUnit"))) {
		errors.push("Die Währung fehlt.");
	}
	if (kind === "PayPal" && online.enabled) {
		if (!online.clientId.trim()) {
			errors.push("PayPal ist aktiv: Client-ID ist Pflicht.");
		}
		if (!online.secret.trim()) {
			errors.push("PayPal ist aktiv: Secret ist Pflicht.");
		}
	} else if (kind === "Bank" && online.enabled) {
		if (!online.hostname.trim() || !/^[1-9][0-9]*$/.test(online.port.trim() || "443")) {
			errors.push("Online-Banking ist aktiv: Hostname und Port sind Pflicht.");
		}
		if (!online.accountNumber.trim()) {
			errors.push("Online-Banking ist aktiv: FinTS-Kontonummer (AccountNumber) ist Pflicht.");
		}
	}
	if (kind === "PayPal") {
		rewritePaypalSaldo(accountings);
	}

	if (mode === "connection") {
		if (errors.length) {
			return { errors };
		}
		return { xml: new XMLSerializer().serializeToString(account) };
	}

	const seen = new Set<string>();
	const rows = Array.from(accountings.children).filter((node) => node.localName === "Accounting");
	rows.forEach((row, index) => {
		const number = index + 1;
		stripAttributes(row, ACCOUNTING_ATTRIBUTES);
		if (!row.getAttribute("budgetCategory")) {
			row.setAttribute("budgetCategory", "");
		}
		const origin = row.getAttribute("origin");
		if (origin && !["FinTS", "CSV", "Manual", "Hibiscus", "MT940", "PayPal"].includes(origin)) {
			row.removeAttribute("origin");
		}
		const kept = row.getAttribute("origin") || "";
		if (kind === "Kasse" && kept && kept !== "Manual") {
			errors.push(`Zeile ${number}: eine Kasse führt nur manuelle Buchungen.`);
		}
		if (kind === "PayPal" && kept && kept !== "PayPal" && kept !== "Manual") {
			errors.push(`Zeile ${number}: ein PayPal-Konto führt nur PayPal- und manuelle Buchungen.`);
		}
		["isSepa", "isCamt"].forEach((name) => {
			const value = row.getAttribute(name);
			if (value && value !== "true" && value !== "false") {
				row.removeAttribute(name);
			}
		});
		const id = row.getAttribute("id") || "";
		if (!/^PAY([0-9a-f-]+|xxx)$/.test(id)) {
			errors.push(`Zeile ${number}: die ID muss mit PAY beginnen.`);
		} else if (seen.has(id)) {
			errors.push(`Zeile ${number}: die ID ${id} ist doppelt.`);
		}
		seen.add(id);
		["ValueDate", "BookingDate"].forEach((name) => {
			const value = textOf(row, name).slice(0, 10);
			if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || parseDisplayDate(value, "iso") === null) {
				errors.push(`Zeile ${number}: ${name === "ValueDate" ? "Wertstellung" : "Buchungsdatum"} ist kein Datum.`);
			} else {
				setText(row, name, value);
			}
		});
		const amountNode = child(row, "Amount");
		const amount = Number(amountNode?.textContent);
		const type = amountNode?.getAttribute("type") || "";
		if (!amountNode || !Number.isFinite(amount) || (type !== "DEBIT" && type !== "CREDIT")) {
			errors.push(`Zeile ${number}: Zahlbetrag oder Zahlungsart fehlt.`);
		} else if ((type === "CREDIT" && amount <= 0) || (type === "DEBIT" && amount >= 0)) {
			errors.push(`Zeile ${number}: Ausgang muss positiv und Eingang negativ sein.`);
		}
		if (!Number.isFinite(Number(row.getAttribute("saldoAmount"))) || !(row.getAttribute("saldoAmount") || "").trim()) {
			errors.push(`Zeile ${number}: der Saldo fehlt oder ist keine Zahl.`);
		}
		const costs = textOf(row, "ExternalCosts").trim();
		if (costs && !Number.isFinite(Number(costs))) {
			errors.push(`Zeile ${number}: die externen Kosten sind keine Zahl.`);
		}
		const original = textOf(row, "OriginalAmount").trim();
		if (original && !Number.isFinite(Number(original))) {
			errors.push(`Zeile ${number}: der Originalbetrag ist keine Zahl.`);
		}
		if (!textOf(row, "Recipient").trim()) {
			errors.push(`Zeile ${number}: der Begünstigte fehlt.`);
		}
		if (!textOf(row, "PaymentDetail").trim()) {
			errors.push(`Zeile ${number}: der Verwendungszweck fehlt.`);
		}
		if (!child(row, "CustomerRef")) {
			setText(row, "CustomerRef", "NONREF");
		}
		if (!child(row, "EndToEndRef")) {
			setText(row, "EndToEndRef", "NOTPROVIDED");
		}
		if (!textOf(row, "CurrencyUnit")) {
			setText(row, "CurrencyUnit", textOf(detail, "CurrencyUnit") || "EUR");
		}
		const sales = child(row, "SalesType");
		if (sales && !sales.getAttribute("key")) {
			sales.setAttribute("key", "0");
		}
	});
	if (errors.length) {
		return { errors };
	}
	return { xml: new XMLSerializer().serializeToString(account) };
}

export function commitDate(text: string, style: DateStyle): string | null {
	const parsed = parseDisplayDate(text, style);
	return parsed ? parsed : null;
}

export function commitAmount(text: string): string | null {
	return parseDisplayAmount(text);
}
