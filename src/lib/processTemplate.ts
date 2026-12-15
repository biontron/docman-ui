import authStore from "../Stores/Auth.Store";
import { parseBankDocumentRef } from "./bankProcess";

export function processLongName(date: string, storno: boolean, ownerId: string, refId: string, orderId: string, description: string, kind = "Rechnung"): string {
	const slot = (value: string) => `(${value.trim().slice(0, 30).replace(/ /g, "_").replace(/[^A-Za-z0-9_+\-]/g, "")})`;
	const label = kind === "Shopping" ? "Shopping" : storno ? "Rechnung-STORNO" : "Rechnung";
	return `${date}_${label}_${slot(ownerId)}_${slot(refId)}_${slot(orderId)}_${slot(description)}`;
}

export function syncProcessName(process: Element, ownerId: string) {
	const shopping = process.getElementsByTagName("ShoppingTask")[0];
	if (shopping) {
		const textOf = (name: string) => Array.from(shopping.children).find((node) => node.localName === name)?.textContent || "";
		process.setAttribute("name", processLongName(
			process.getAttribute("date") || "",
			false,
			ownerId,
			textOf("RefID"),
			textOf("TransactionID"),
			textOf("Description"),
			"Shopping"
		));
		return;
	}
	const invoice = process.getElementsByTagName("InvoiceInTask")[0];
	if (invoice) {
		const textOf = (name: string) => Array.from(invoice.children).find((node) => node.localName === name)?.textContent || "";
		process.setAttribute("name", processLongName(
			process.getAttribute("date") || "",
			invoice.getAttribute("isStorno") === "true",
			ownerId,
			textOf("RefID"),
			textOf("TransactionID"),
			textOf("Description")
		));
		return;
	}
	const sepa = process.getElementsByTagName("SepaTransferTask")[0];
	if (!sepa) {
		return;
	}
	const textOf = (name: string) => Array.from(sepa.children).find((node) => node.localName === name)?.textContent || "";
	const date = process.getAttribute("date") || "";
	const recipient = textOf("RecipientName");
	const usage = textOf("UsageText") || textOf("Description");
	const slot = (value: string) => `(${value.trim().slice(0, 30).replace(/ /g, "_").replace(/[^A-Za-z0-9_+\-]/g, "")})`;
	process.setAttribute("name", `${date}_SEPA-Ueberweisung_${slot(recipient)}_()_()_${slot(usage)}`);
}

function escapeXml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

const fileNamePattern = /^(([0-9]{4})-?(1[0-2]|0[1-9])-?(3[01]|0[1-9]|[12][0-9])_[A-Za-z0-9_\-()]+|PAY[0-9a-f-]+)$/;

const taxKeyAlias: Record<string, string> = {
	RC19: "EU+RC-19",
	RC7: "EU+RC-7",
	USt19: "L-19",
	USt7: "L-7",
	USt0: "L-0",
	VSt19: "L-19",
	VSt7: "L-7",
	VSt0: "L-0",
};

export function schemaTaxKey(value: string): string {
	return taxKeyAlias[value] || value;
}

export function schemaFileStem(raw: string, date = ""): string {
	const slash = raw.split("/").pop() || raw;
	const dot = slash.lastIndexOf(".");
	const base = (dot > 0 ? slash.slice(0, dot) : slash).replace(/[^A-Za-z0-9_\-()]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
	if (fileNamePattern.test(base)) {
		return base.slice(0, 150);
	}
	const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
	const tail = base.replace(/^_+/, "") || "beleg";
	return `${day}_${tail}`.slice(0, 150);
}

function schemaTaskId(id: string, used: Set<string>): string {
	const trimmed = id.endsWith("-line") ? id.slice(0, -5) : id;
	const valid = /^ACC([0-9a-f-]+|xxx)$/.test(trimmed) && trimmed.length >= 6 && trimmed.length <= 40 && !used.has(trimmed);
	const next = valid ? trimmed : `ACC${crypto.randomUUID()}`;
	used.add(next);
	return next;
}

function arrange(task: Element, names: string[]) {
	const wanted = ["Notes", ...names];
	const byName = new Map<string, Element>();
	Array.from(task.children).forEach((node) => {
		if (!byName.has(node.localName)) {
			byName.set(node.localName, node);
		}
	});
	wanted.forEach((name) => {
		const node = byName.get(name) || task.ownerDocument.createElement(name);
		task.appendChild(node);
	});
	Array.from(task.children).forEach((node) => {
		if (!wanted.includes(node.localName)) {
			node.remove();
		}
	});
}

function conformBooking(task: Element) {
	const bookings = Array.from(task.children).find((node) => node.localName === "Bookings");
	const booking = bookings?.getElementsByTagName("Booking")[0];
	if (!booking) {
		return;
	}
	if (!booking.getAttribute("date")) {
		booking.setAttribute("date", (task.getAttribute("date") || "").slice(0, 10));
	}
	if (!booking.getAttribute("quality")) {
		booking.setAttribute("quality", "3");
	}
	["credit", "debit", "amountValue", "taxAmount"].forEach((name) => {
		if (booking.getAttribute(name) === "") {
			booking.removeAttribute(name);
		}
	});
}

const taskChildren: Record<string, string[]> = {
	InvoiceInTask: ["Files", "Bookings", "Amount", "Owner", "RefID", "TransactionID", "Description"],
	ShoppingTask: ["Files", "Bookings", "Amount", "Owner", "RefID", "TransactionID", "Description"],
	CommodityTask: ["Files", "Bookings", "Amount", "Tax", "Other", "Description"],
	DiscountTask: ["Files", "Bookings", "Amount", "RefID", "Description"],
	DunningFeeTask: ["Files", "Bookings", "Amount", "RefID", "Description"],
	PaymentTask: ["Files", "Bookings", "Amount", "RefID", "Description", "Trigger"],
	ReminderTask: ["Description"],
	DeliveryNoteTask: ["Files", "Bookings", "RefID", "Description"],
	AttachmentTask: ["Files", "Bookings", "Amount", "DocName", "RefID", "Description"],
	DocumentTask: ["Files", "Bookings", "Owner", "DocName", "RefID", "Description"],
};

export function conformProcess(process: Element) {
	const date = (process.getAttribute("date") || "").slice(0, 10);
	Array.from(process.getElementsByTagName("File")).forEach((file) => {
		const upload = file.getAttribute("uploadName") || "";
		const current = `${file.getAttribute("fileName") || ""}${file.getAttribute("fileExtension") || ""}`;
		file.setAttribute("fileName", schemaFileStem(upload || current, date));
	});
	const tasks = process.getElementsByTagName("Tasks")[0];
	const usedIds = new Set<string>();
	Array.from(tasks?.children || []).forEach((task) => {
		const id = task.getAttribute("id") || "";
		const nextId = schemaTaskId(id, usedIds);
		if (nextId !== id) {
			task.setAttribute("id", nextId);
		}
		const order = taskChildren[task.tagName];
		if (order) {
			arrange(task, order);
		}
		const tax = Array.from(task.children).find((node) => node.localName === "Tax");
		if (tax) {
			const key = schemaTaxKey(tax.getAttribute("key") || "");
			if (key !== (tax.getAttribute("key") || "")) {
				tax.setAttribute("key", key);
			}
			["region", "type"].forEach((name) => {
				if (tax.getAttribute(name) === "") {
					tax.removeAttribute(name);
				}
			});
		}
		const amount = Array.from(task.children).find((node) => node.localName === "Amount");
		if (amount?.getAttribute("value") === "") {
			amount.removeAttribute("value");
		}
		if (task.tagName !== "InvoiceInTask") {
			conformBooking(task);
		}
	});
}

function transferBasename(value: string): string {
	const clean = (value || "").split("?")[0];
	let decoded = clean;
	try {
		decoded = decodeURIComponent(clean);
	} catch {
		decoded = clean;
	}
	return decoded.split("/").filter(Boolean).pop() || "";
}

function isTransferRef(value: string): boolean {
	const clean = (value || "").split("?")[0];
	return clean !== "" && (!clean.startsWith("/") || clean.includes("/transfer/"));
}

function mimeForExtension(ext: string): string {
	if (ext === ".png") return "image/png";
	if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
	if (ext === ".gif") return "image/gif";
	if (ext === ".tif" || ext === ".tiff") return "image/tiff";
	return "application/pdf";
}

function applyTransferFile(file: Element, uploadName: string, tenantId: string, yearId: string, date: string) {
	const dot = uploadName.lastIndexOf(".");
	const ext = (dot > 0 ? uploadName.slice(dot) : ".pdf").toLowerCase();
	const place = tenantId && yearId ? `/${tenantId}/${yearId}/transfer/${uploadName}` : `/transfer/${uploadName}`;
	file.setAttribute("uploadName", uploadName);
	file.setAttribute("uploadSrc", `/app${place}`);
	file.setAttribute("src", place);
	file.setAttribute("fileExtension", ext);
	file.setAttribute("fileName", schemaFileStem(uploadName, date));
	if (!file.getAttribute("archived")) file.setAttribute("archived", "false");
	if (!file.getAttribute("doctype")) file.setAttribute("doctype", "undefined");
	if (!file.getAttribute("mimeType")) file.setAttribute("mimeType", mimeForExtension(ext));
	if (!file.getAttribute("type")) file.setAttribute("type", "doc-invoice-in");
}

export function bindTransferFiles(process: Element, tenantId: string, yearId: string, ref = "") {
	const date = (process.getAttribute("date") || "").slice(0, 10);
	const hinted = transferBasename(ref);
	const names = () => Array.from(process.getElementsByTagName("File")).map((file) => transferBasename(file.getAttribute("uploadName") || file.getAttribute("uploadSrc") || file.getAttribute("src") || ""));
	if (hinted && isTransferRef(ref) && !names().includes(hinted)) {
		const invoice = process.getElementsByTagName("InvoiceInTask")[0];
		if (invoice) {
			let holder = Array.from(invoice.children).find((node) => node.localName === "Files");
			if (!holder) {
				holder = process.ownerDocument.createElement("Files");
				invoice.appendChild(holder);
			}
			const file = process.ownerDocument.createElement("File");
			holder.appendChild(file);
			applyTransferFile(file, hinted, tenantId, yearId, date);
		}
	}
	Array.from(process.getElementsByTagName("File")).forEach((file) => {
		const source = `${file.getAttribute("uploadSrc") || ""} ${file.getAttribute("src") || ""} ${file.getAttribute("uploadName") || ""}`;
		if (!source.includes("/transfer/")) {
			return;
		}
		const name = transferBasename(file.getAttribute("uploadName") || file.getAttribute("uploadSrc") || file.getAttribute("src") || "");
		if (name) {
			applyTransferFile(file, name, tenantId, yearId, date);
		}
	});
}

export function buildBankBalancingProcess(tenantId = "", yearId = ""): string {
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const today = now.slice(0, 10);
	const binder = /^(0[1-9]|1[0-2])$/.test(today.slice(5, 7)) ? today.slice(5, 7) : "";
	const user = escapeXml(authStore.getUsername() || "user");
	void tenantId;
	void yearId;
	return `<?xml version="1.0" encoding="UTF-8"?>
<Process id="PRO${id}" name="${today}_Kontoausgleich_()_()_()_()" date="${today}" binder="${binder}" user="${user}" created="${now}">
  <Section/>
  <TotalAmount value=""/>
  <Tasks>
    <BankBalancingTask id="ACC${id}" type="bank-balancing" date="${today}" created="${now}" isMaster="true" user="${user}" isStorno="false" status="draft">
      <Notes/>
      <Files/>
      <Bookings/>
      <Amount value="" unit="EUR"/>
      <Owner/>
      <Other/>
      <RefID/>
      <TriggerDate>${today}</TriggerDate>
      <StatusMessage/>
      <Description>Kontoausgleich</Description>
    </BankBalancingTask>
  </Tasks>
  <Notes/>
</Process>`;
}

export function buildSepaTransferProcess(fileName = "", tenantId = "", yearId = ""): string {
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const today = now.slice(0, 10);
	const binder = /^(0[1-9]|1[0-2])$/.test(today.slice(5, 7)) ? today.slice(5, 7) : "";
	const user = escapeXml(authStore.getUsername() || "user");
	const uploadName = transferBasename(fileName);
	const files = uploadName
		? (() => {
			const dot = uploadName.lastIndexOf(".");
			const base = dot > 0 ? uploadName.slice(0, dot) : uploadName;
			const ext = dot > 0 ? uploadName.slice(dot).toLowerCase() : ".pdf";
			const place = tenantId && yearId ? `/${tenantId}/${yearId}/transfer/${uploadName}` : `/transfer/${uploadName}`;
			return `
      <Files>
        <File archived="false" doctype="undefined" fileExtension="${escapeXml(ext)}" fileName="${escapeXml(schemaFileStem(uploadName, today))}" mimeType="${mimeForExtension(ext)}" src="${escapeXml(place)}" type="doc-bank-transfer" uploadName="${escapeXml(uploadName)}" uploadSrc="${escapeXml(`/app${place}`)}"/>
      </Files>`;
		})()
		: "<Files/>";
	return `<?xml version="1.0" encoding="UTF-8"?>
<Process id="PRO${id}" name="${today}_SEPA-Ueberweisung_()_()_()_()" date="${today}" binder="${binder}" user="${user}" created="${now}">
  <Section/>
  <TotalAmount value=""/>
  <Tasks>
    <SepaTransferTask id="ACC${id}" type="sepa-transfer" date="${today}" created="${now}" isMaster="true" user="${user}" isStorno="false" status="draft">
      <Notes/>
      ${files}
      <Bookings/>
      <Amount value="" unit="EUR"/>
      <SourceAccount/>
      <RecipientName/>
      <RecipientIban/>
      <RecipientBic/>
      <RecipientCountry>DE</RecipientCountry>
      <UsageText/>
      <ExecutionDate>${today}</ExecutionDate>
      <StatusMessage/>
      <VoucherTaskId/>
      <RefID/>
      <Description/>
    </SepaTransferTask>
  </Tasks>
  <Notes/>
</Process>`;
}

export function buildInvoiceInProcess(fileName: string, storno: boolean, tenantId = "", yearId = ""): string {
	const uploadName = transferBasename(fileName) || "beleg.pdf";
	const id = crypto.randomUUID();
	const lineId = crypto.randomUUID();
	const now = new Date().toISOString();
	const dot = uploadName.lastIndexOf(".");
	const base = dot > 0 ? uploadName.slice(0, dot) : uploadName;
	const ext = dot > 0 ? uploadName.slice(dot).toLowerCase() : ".pdf";
	const mime = mimeForExtension(ext);
	const parts = base.match(/^(\d{4}-\d{2}-\d{2})_(.+?)_(.+)$/);
	const kurz = parts ? parts[2] : "";
	const description = parts ? parts[3].replace(/-/g, " ") : "";
	const belegDate = parts ? parts[1] : new Date().toISOString().slice(0, 10);
	const safeBase = escapeXml(schemaFileStem(uploadName, belegDate));
	const binder = /^(0[1-9]|1[0-2])$/.test(belegDate.slice(5, 7)) ? belegDate.slice(5, 7) : "";
	const user = escapeXml(authStore.getUsername() || "user");
	const raw = (fileName || "").split("?")[0];
	const bankPdf = parseBankDocumentRef(raw);
	const place = bankPdf
		? bankPdf.src
		: raw.startsWith("/") && !raw.includes("/transfer/")
			? raw
			: tenantId && yearId ? `/${tenantId}/${yearId}/transfer/${uploadName}` : `/transfer/${uploadName}`;
	const upload = escapeXml(place);
	const uploadSrc = escapeXml(bankPdf ? bankPdf.src : `/app${place}`);
	const invoiceFiles = bankPdf
		? "<Files/>"
		: `<Files>
        <File archived="false" doctype="undefined" fileExtension="${escapeXml(ext)}" fileName="${safeBase}" mimeType="${mime}" src="${upload}" type="${storno ? "doc-invoice-in-storno" : "doc-invoice-in"}" uploadName="${escapeXml(uploadName)}" uploadSrc="${uploadSrc}"/>
      </Files>`;
	const longName = escapeXml(processLongName(belegDate, storno, kurz, "", "", description));
	return `<?xml version="1.0" encoding="UTF-8"?>
<Process id="PRO${id}" name="${longName}" date="${belegDate}" binder="${binder}" user="${user}" created="${now}">
  <Section/>
  <TotalAmount value=""/>
  <Tasks>
    <InvoiceInTask id="ACC${id}" type="invoice-in" date="${belegDate}" created="${now}" isMaster="true" user="${user}" isStorno="${storno ? "true" : "false"}">
      <Notes/>
      ${invoiceFiles}
      <Bookings/>
      <Amount/>
      <Owner/>
      <RefID/>
      <TransactionID/>
      <Description>${escapeXml(description)}</Description>
    </InvoiceInTask>
    <CommodityTask id="ACC${lineId}" type="invoice-in" date="${belegDate}" created="${now}" isMaster="false" user="${user}" isStorno="${storno ? "true" : "false"}">
      <Notes/>
      <Files/>
      <Bookings>
        <Booking date="${belegDate}" quality="3" amountUnit="EUR" taxKey="-" taxAmount="0" refID="" description=""/>
      </Bookings>
      <Amount unit="EUR"/>
      <Tax region="inland" key="" type=""/>
      <Other/>
      <Description/>
    </CommodityTask>
  </Tasks>
  <Notes/>
	</Process>`;
}

export type ShoppingFile = {
	uploadName: string;
	place: string;
	uploadSrc: string;
	ext: string;
	mime: string;
};

export function buildShoppingProcess(options: {
	date: string;
	binder: string;
	ownerKto: string;
	ownerId: string;
	amount: number;
	description: string;
	refId?: string;
	notes?: string;
	files?: ShoppingFile[];
}): string {
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const date = /^\d{4}-\d{2}-\d{2}$/.test(options.date) ? options.date : now.slice(0, 10);
	const month = date.slice(5, 7);
	const binder = options.binder || (/^(0[1-9]|1[0-2])$/.test(month) ? month : "dokumente");
	const user = escapeXml(authStore.getUsername() || "user");
	const description = (options.description || "Shopping").trim() || "Shopping";
	const amount = Number.isFinite(options.amount) ? options.amount.toFixed(2) : "0.00";
	const signed = amount.startsWith("-") ? amount : `-${Math.abs(Number(amount)).toFixed(2)}`;
	const name = escapeXml(processLongName(date, false, options.ownerId || options.ownerKto, options.refId || "", "", description, "Shopping"));
	const fileNodes = (options.files || []).map((file) => {
		const stem = escapeXml(schemaFileStem(file.uploadName, date));
		return `<File archived="false" doctype="digital" fileExtension="${escapeXml(file.ext)}" fileName="${stem}" mimeType="${escapeXml(file.mime)}" src="${escapeXml(file.place)}" type="doc-receipt" uploadName="${escapeXml(file.uploadName)}" uploadSrc="${escapeXml(file.uploadSrc)}"/>`;
	}).join("\n        ");
	const notes = options.notes ? escapeXml(options.notes) : "";
	return `<?xml version="1.0" encoding="UTF-8"?>
<Process id="PRO${id}" name="${name}" date="${date}" binder="${escapeXml(binder)}" user="${user}" created="${now}">
  <Section/>
  <TotalAmount value="${signed}"/>
  <Tasks>
    <ShoppingTask id="ACC${id}" type="shopping" date="${date}" created="${now}" isMaster="true" user="${user}" isStorno="false">
      <Notes/>
      <Files>
        ${fileNodes}
      </Files>
      <Bookings/>
      <Amount value="${signed}" unit="EUR"/>
      <Owner>${escapeXml(options.ownerKto)}</Owner>
      <RefID>${escapeXml(options.refId || "#")}</RefID>
      <TransactionID/>
      <Description>${escapeXml(description)}</Description>
    </ShoppingTask>
  </Tasks>
  <Notes>${notes}</Notes>
</Process>`;
}

export function buildDocumentProcess(
	fileName: string,
	docType: string,
	binder: string,
	tenantId = "",
	yearId = "",
): string {
	const uploadName = transferBasename(fileName) || "dokument.pdf";
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const date = now.slice(0, 10);
	const month = date.slice(5, 7);
	const targetBinder = binder || (/^(0[1-9]|1[0-2])$/.test(month) ? month : "dokumente");
	const user = escapeXml(authStore.getUsername() || "user");
	const dot = uploadName.lastIndexOf(".");
	const base = dot > 0 ? uploadName.slice(0, dot) : uploadName;
	const ext = dot > 0 ? uploadName.slice(dot).toLowerCase() : ".pdf";
	const mime = mimeForExtension(ext);
	const stem = escapeXml(schemaFileStem(uploadName, date));
	const place = tenantId && yearId ? `/${tenantId}/${yearId}/transfer/${uploadName}` : `/transfer/${uploadName}`;
	const kind = (docType || "undefined").trim() || "undefined";
	const description = kind === "undefined" ? "Dokument" : kind.replace(/-/g, " ");
	const name = escapeXml(processLongName(date, false, "", "", "", description, "Dokument"));
	return `<?xml version="1.0" encoding="UTF-8"?>
<Process id="PRO${id}" name="${name}" date="${date}" binder="${escapeXml(targetBinder)}" user="${user}" created="${now}" type="ARCHIVE">
  <Section/>
  <TotalAmount value=""/>
  <Tasks>
    <DocumentTask id="ACC${id}" type="${escapeXml(kind)}" date="${date}" created="${now}" isMaster="true" user="${user}" isStorno="false">
      <Notes/>
      <Files>
        <File archived="false" doctype="${escapeXml(kind)}" fileExtension="${escapeXml(ext)}" fileName="${stem}" mimeType="${mime}" src="${escapeXml(place)}" type="doc-document" uploadName="${escapeXml(uploadName)}" uploadSrc="${escapeXml(`/app${place}`)}"/>
      </Files>
      <Bookings/>
      <Owner>1</Owner>
      <DocName>${escapeXml(base.slice(0, 80) || "Dokument")}</DocName>
      <RefID/>
      <Description>${escapeXml(description)}</Description>
    </DocumentTask>
  </Tasks>
  <Notes/>
</Process>`;
}

export function buildReminderProcess(text: string, when: string, tenantId = "", yearId = ""): string {
	const id = crypto.randomUUID();
	const now = new Date().toISOString();
	const date = /^\d{4}-\d{2}-\d{2}$/.test(when) ? when : now.slice(0, 10);
	const month = date.slice(5, 7);
	const binder = /^(0[1-9]|1[0-2])$/.test(month) ? month : "dokumente";
	const user = escapeXml(authStore.getUsername() || "user");
	const slot = (value: string) => `(${value.trim().slice(0, 30).replace(/ /g, "_").replace(/[^A-Za-z0-9_+\-]/g, "")})`;
	const name = escapeXml(`${date}_Termin_()_()_()_${slot(text)}`);
	void tenantId;
	void yearId;
	return `<?xml version="1.0" encoding="UTF-8"?>
<Process id="PRO${id}" name="${name}" date="${date}" binder="${binder}" user="${user}" created="${now}">
  <Section/>
  <TotalAmount value=""/>
  <Tasks>
    <ReminderTask id="ACC${id}" type="reminder" date="${date}" created="${now}" isMaster="true" user="${user}" isStorno="false">
      <Notes/>
      <Description>${escapeXml(text)}</Description>
    </ReminderTask>
  </Tasks>
  <Notes/>
</Process>`;
}

const derivedSkip = new Set(["PaymentTask", "TransferVoucherTask", "DeliveryNoteTask", "InvoiceInTask", "ShoppingTask", "AttachmentTask", "SepaTransferTask", "ReminderTask"]);

export function syncInvoiceDerived(process: Element) {
	const invoice = process.getElementsByTagName("InvoiceInTask")[0];
	if (!invoice) {
		return;
	}
	const beleg = (invoice.getAttribute("date") || "").slice(0, 10);
	if (/^\d{4}-\d{2}-\d{2}$/.test(beleg)) {
		process.setAttribute("date", beleg);
		const month = beleg.slice(5, 7);
		if (/^(0[1-9]|1[0-2])$/.test(month)) {
			process.setAttribute("binder", month);
		}
	}
	const ref = Array.from(invoice.children).find((node) => node.localName === "RefID")?.textContent || "";
	let sum = 0;
	let any = false;
	Array.from(process.getElementsByTagName("Tasks")[0]?.children || []).forEach((task) => {
		if (derivedSkip.has(task.tagName)) {
			return;
		}
		if (beleg) {
			task.setAttribute("date", beleg);
		}
		const booking = task.getElementsByTagName("Booking")[0];
		if (booking) {
			if (beleg) {
				booking.setAttribute("date", beleg);
			}
			booking.setAttribute("refID", ref);
			const description = Array.from(task.children).find((node) => node.localName === "Description")?.textContent || "";
			booking.setAttribute("description", description);
		}
		const raw = task.getElementsByTagName("Amount")[0]?.getAttribute("value") || "";
		if (raw === "") {
			return;
		}
		const number = Number(raw.replace(",", "."));
		if (Number.isNaN(number)) {
			return;
		}
		sum += number;
		any = true;
	});
	const total = process.getElementsByTagName("TotalAmount")[0];
	if (total) {
		total.setAttribute("value", any ? String(Math.round(sum * 100) / 100) : "");
	}
}

export function applyFilingDate(process: Element, isoDate: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
		return;
	}
	const month = isoDate.slice(5, 7);
	process.setAttribute("date", isoDate);
	if (/^(0[1-9]|1[0-2])$/.test(month)) {
		process.setAttribute("binder", month);
	}
	const tasks = process.getElementsByTagName("Tasks")[0];
	Array.from(tasks?.children || []).forEach((task) => {
		if (!task.getAttribute("date")) {
			task.setAttribute("date", isoDate);
		}
		const booking = task.getElementsByTagName("Booking")[0];
		if (booking && !booking.getAttribute("date")) {
			booking.setAttribute("date", isoDate);
		}
	});
}
