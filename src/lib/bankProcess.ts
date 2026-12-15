import authStore from "../Stores/Auth.Store";

export type BankMovementFields = {
	id: string;
	date: string;
	amount: number;
	unit: string;
	recipient: string;
	iban: string;
	bic: string;
	detail: string;
	endToEnd: string;
	creditorKto: string;
};

function child(parent: Element, name: string): Element {
	const found = Array.from(parent.children).find((node) => node.localName === name);
	if (found) {
		return found;
	}
	const created = parent.ownerDocument.createElement(name);
	parent.appendChild(created);
	return created;
}

/** Gespeicherte File-Referenz: /api/xml/tenants/{tenant}/years/{year}/banks/{kto}/accountings/{PAY-id}.pdf */
export function bankingAccountingPdfSrc(tenantId: string, yearId: string, bankId: string, payId: string): string {
	return `/api/xml/tenants/${encodeURIComponent(tenantId)}/years/${encodeURIComponent(yearId)}/banks/${encodeURIComponent(bankId)}/accountings/${encodeURIComponent(payId)}.pdf`;
}

/** Pfad für api.getBlob; die API-Basis enthält /api bereits. */
export function bankingPdfRequestPath(src: string): string {
	const raw = (src || "").split("?")[0];
	return raw.startsWith("/api/") ? raw.slice(4) : raw;
}

export function parseBankDocumentRef(ref: string): { bankId: string; accountingId: string; src: string } | null {
	const raw = (ref || "").split("?")[0];
	const api = raw.match(/\/(?:api\/)?xml\/tenants\/([^/]+)\/years\/([^/]+)\/banks\/([^/]+)\/accountings\/([^/]+)\.pdf$/i);
	if (api) {
		const tenantId = decodeURIComponent(api[1]);
		const yearId = decodeURIComponent(api[2]);
		const bankId = decodeURIComponent(api[3]);
		const accountingId = decodeURIComponent(api[4]);
		return { bankId, accountingId, src: bankingAccountingPdfSrc(tenantId, yearId, bankId, accountingId) };
	}
	const legacy = raw.match(/\/banking\/([^/]+)\/([^/]+)(?:\/details)?\.pdf$/i);
	if (!legacy) {
		return null;
	}
	const bankId = decodeURIComponent(legacy[1]);
	const accountingId = decodeURIComponent(legacy[2]);
	const path = raw.match(/^\/([^/]+)\/([^/]+)\/banking\//);
	if (!path) {
		return { bankId, accountingId, src: raw };
	}
	return {
		bankId,
		accountingId,
		src: bankingAccountingPdfSrc(decodeURIComponent(path[1]), decodeURIComponent(path[2]), bankId, accountingId),
	};
}

export function applyBankMovement(process: Element, movement: BankMovementFields, src: string, tenantId: string, yearId: string, bankId: string) {
	const pdfSrc = parseBankDocumentRef(src)?.src || bankingAccountingPdfSrc(tenantId, yearId, bankId, movement.id);
	const date = /^\d{4}-\d{2}-\d{2}$/.test(movement.date) ? movement.date : new Date().toISOString().slice(0, 10);
	const month = date.slice(5, 7);
	process.setAttribute("date", date);
	if (/^(0[1-9]|1[0-2])$/.test(month)) {
		process.setAttribute("binder", month);
	}
	const invoice = process.getElementsByTagName("InvoiceInTask")[0];
	if (invoice) {
		invoice.setAttribute("date", date);
		const amount = Math.abs(movement.amount);
		const amountNode = child(invoice, "Amount");
		amountNode.setAttribute("value", String(amount));
		amountNode.setAttribute("unit", movement.unit || "EUR");
		const total = process.getElementsByTagName("TotalAmount")[0];
		if (total) {
			total.setAttribute("value", movement.amount < 0 || movement.amount > 0 ? String(movement.amount) : "");
		}
		if (movement.creditorKto) {
			child(invoice, "Owner").textContent = movement.creditorKto;
		}
		const detail = movement.detail || movement.recipient;
		if (detail) {
			child(invoice, "Description").textContent = detail;
		}
		if (movement.endToEnd) {
			child(invoice, "RefID").textContent = movement.endToEnd;
		}
		child(invoice, "TransactionID").textContent = movement.id;
		const invoiceFiles = child(invoice, "Files");
		while (invoiceFiles.firstChild) {
			invoiceFiles.removeChild(invoiceFiles.firstChild);
		}
	}
	const tasks = process.getElementsByTagName("Tasks")[0];
	if (!tasks) {
		return;
	}
	const doc = process.ownerDocument;
	const task = doc.createElement("PaymentTask");
	task.setAttribute("type", "payment-bank");
	task.setAttribute("id", `ACC${crypto.randomUUID()}`);
	task.setAttribute("date", date);
	task.setAttribute("created", new Date().toISOString());
	task.setAttribute("isMaster", "false");
	task.setAttribute("user", authStore.getUsername() || "user");
	task.setAttribute("isStorno", invoice?.getAttribute("isStorno") === "true" ? "true" : "false");
	const files = doc.createElement("Files");
	const file = doc.createElement("File");
	const fileName = `${date}_PaymentBank_${movement.id}`;
	file.setAttribute("archived", "true");
	file.setAttribute("doctype", "digital");
	file.setAttribute("fileExtension", ".pdf");
	file.setAttribute("fileName", fileName);
	file.setAttribute("mimeType", "application/pdf");
	file.setAttribute("src", pdfSrc);
	file.setAttribute("type", "doc-payment-bank");
	file.setAttribute("uploadName", fileName);
	file.setAttribute("uploadSrc", pdfSrc);
	files.appendChild(file);
	const bookings = doc.createElement("Bookings");
	const booking = doc.createElement("Booking");
	booking.setAttribute("date", date);
	booking.setAttribute("quality", "3");
	booking.setAttribute("amountValue", String(movement.amount));
	booking.setAttribute("amountUnit", movement.unit || "EUR");
	booking.setAttribute("taxKey", "1");
	booking.setAttribute("taxAmount", "0");
	booking.setAttribute("refID", movement.id);
	booking.setAttribute("description", movement.detail || "Zahlung");
	bookings.appendChild(booking);
	const amountNode = doc.createElement("Amount");
	amountNode.setAttribute("value", String(Math.abs(movement.amount)));
	amountNode.setAttribute("unit", movement.unit || "EUR");
	const ref = doc.createElement("RefID");
	ref.textContent = movement.id;
	const description = doc.createElement("Description");
	description.textContent = [movement.recipient, movement.iban, movement.bic, movement.detail].filter(Boolean).join(" — ") || "Zahlung";
	task.append(doc.createElement("Notes"), files, bookings, amountNode, ref, description, doc.createElement("Trigger"));
	tasks.appendChild(task);
}
