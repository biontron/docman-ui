import api from "./api";
import authStore from "../Stores/Auth.Store";
import { clearBinderDocuments, loadProcessXml } from "./binderDocuments";
import { bankingAccountingPdfSrc } from "./bankProcess";
import { MatchPayment, MatchProcess } from "./suggestions";

type LinkPair = { process: MatchProcess; payment: MatchPayment; amount: number };

function allocate(processes: MatchProcess[], payments: MatchPayment[]): LinkPair[] {
	if (processes.length === 0 || payments.length === 0) {
		return [];
	}
	if (payments.length === 1) {
		const payment = payments[0];
		return processes.map((process) => ({ process, payment, amount: Number(process.amount) }));
	}
	if (processes.length === 1) {
		const process = processes[0];
		return payments.map((payment) => ({ process, payment, amount: Number(payment.amount) }));
	}
	const slots = processes.map((process) => ({ process, left: Math.abs(Number(process.amount)) }));
	const pairs: LinkPair[] = [];
	for (const payment of payments) {
		let left = Math.abs(Number(payment.amount));
		const sign = Number(payment.amount) < 0 ? -1 : 1;
		for (const slot of slots) {
			if (left < 0.005 || slot.left < 0.005) {
				continue;
			}
			const take = Math.min(slot.left, left);
			pairs.push({ process: slot.process, payment, amount: sign * take });
			slot.left -= take;
			left -= take;
		}
		if (left >= 0.005) {
			pairs.push({ process: processes[processes.length - 1], payment, amount: sign * left });
		}
	}
	return pairs;
}

export async function linkMatchGroup(tenantId: string, yearId: string, processes: MatchProcess[], payments: MatchPayment[]): Promise<void> {
	const pairs = allocate(processes, payments);
	if (pairs.length === 0) {
		throw new Error("Diese Gruppe enthält keinen verknüpfbaren Eintrag.");
	}
	const byProcess = new Map<string, LinkPair[]>();
	for (const pair of pairs) {
		const list = byProcess.get(pair.process.id);
		if (list) {
			list.push(pair);
		} else {
			byProcess.set(pair.process.id, [pair]);
		}
	}
	for (const list of Array.from(byProcess.values())) {
		const process = list[0].process;
		const xml = await loadProcessXml(tenantId, yearId, process.binder, process.id);
		const doc = new DOMParser().parseFromString(xml, "application/xml");
		for (const pair of list) {
			appendPayment(
				doc.documentElement,
				pair.payment.id,
				pair.amount,
				pair.payment.unit,
				pair.payment.date,
				process.owner,
				pair.payment.bank,
				pair.payment.purpose,
				tenantId,
				yearId,
			);
		}
		await api.putRawXml(
			`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(process.binder)}/documents/${encodeURIComponent(process.id)}`,
			new XMLSerializer().serializeToString(doc.documentElement),
		);
	}
	clearBinderDocuments();
}

export function appendPayment(process: Element, payId: string, amount: number, unit: string, date: string, owner: string, bankKto: string, detail: string, tenantId: string, yearId: string) {
	const tasks = process.getElementsByTagName("Tasks")[0];
	const doc = process.ownerDocument;
	if (!tasks || !doc) {
		throw new Error("Der Vorgang enthält keine Aufgaben.");
	}
	const first = tasks.children[0];
	const storno = first?.getAttribute("isStorno") === "true";
	const task = doc.createElement("PaymentTask");
	task.setAttribute("type", "payment-bank");
	task.setAttribute("id", `ACC${crypto.randomUUID()}`);
	task.setAttribute("date", date);
	task.setAttribute("created", new Date().toISOString());
	task.setAttribute("isMaster", "false");
	task.setAttribute("user", authStore.getUsername() || "user");
	task.setAttribute("isStorno", storno ? "true" : "false");
	const files = doc.createElement("Files");
	const file = doc.createElement("File");
	file.setAttribute("archived", "true");
	file.setAttribute("doctype", "digital");
	file.setAttribute("fileExtension", ".pdf");
	file.setAttribute("fileName", `${date}_PaymentBank_${payId}`);
	file.setAttribute("mimeType", "application/pdf");
	const pdfSrc = bankingAccountingPdfSrc(tenantId, yearId, bankKto, payId);
	file.setAttribute("src", pdfSrc);
	file.setAttribute("type", "doc-payment-bank");
	file.setAttribute("uploadName", `${date}_PaymentBank_${payId}`);
	file.setAttribute("uploadSrc", pdfSrc);
	files.appendChild(file);
	const bookings = doc.createElement("Bookings");
	const booking = doc.createElement("Booking");
	booking.setAttribute("date", date);
	booking.setAttribute("quality", "3");
	booking.setAttribute("amountValue", String(storno ? amount : amount * -1));
	booking.setAttribute("amountUnit", unit || "EUR");
	booking.setAttribute("credit", storno ? bankKto : owner);
	booking.setAttribute("debit", storno ? owner : bankKto);
	booking.setAttribute("taxKey", "1");
	booking.setAttribute("taxAmount", "0");
	booking.setAttribute("refID", payId);
	booking.setAttribute("description", detail || "Zahlung");
	bookings.appendChild(booking);
	const amountNode = doc.createElement("Amount");
	amountNode.setAttribute("value", String(amount));
	amountNode.setAttribute("unit", unit || "EUR");
	const ref = doc.createElement("RefID");
	ref.textContent = payId;
	const description = doc.createElement("Description");
	description.textContent = detail || "Zahlung";
	const trigger = doc.createElement("Trigger");
	task.append(doc.createElement("Notes"), files, bookings, amountNode, ref, description, trigger);
	tasks.appendChild(task);
}

export async function rejectMatchGroup(tenantId: string, yearId: string, processes: MatchProcess[], payments: MatchPayment[]): Promise<void> {
	const user = encodeURIComponent(authStore.getUsername() || "user");
	for (const payment of payments) {
		for (const process of processes) {
			const result = await api.postRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(payment.bank)}/accountings/${encodeURIComponent(payment.id)}/match-reject?user=${user}`,
				`<Reject process="${process.id}"/>`,
			);
			const failure = new DOMParser().parseFromString(result, "application/xml").documentElement?.getAttribute("error");
			if (failure) {
				throw new Error(failure);
			}
		}
	}
}
