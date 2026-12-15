import api from "../../lib/api";
import { escapeXml } from "../../lib/permissions";
import { legacyMailUrl, mailActionError, mailError, mailMessages, messageAttachments, messageBody, parseMailXml } from "./mailXml";

export type MailBatchCode = "missing" | "empty" | "disposition";

export class MailBatchError extends Error {
	readonly code: MailBatchCode;

	constructor(code: MailBatchCode, message: string) {
		super(message);
		this.name = "MailBatchError";
		this.code = code;
	}
}

function dispositionFailure(text: string): boolean {
	return /nullpointer|content-disposition/i.test(text);
}

function xmlText(value: string): string {
	return escapeXml(value);
}

function storedDocument(xml: string): string {
	const doc = parseMailXml(xml);
	const error = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "error")?.textContent?.replace(/\s+/g, " ").trim();
	if (error) {
		throw new Error(error);
	}
	const stored = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "transfer");
	const name = stored?.getAttribute("document") || "";
	if (!name) {
		throw new Error("Transfer ohne Dateiname.");
	}
	return name;
}

async function transferAttachment(tenantId: string, yearId: string, messageId: string, folder: string, index: number): Promise<string> {
	const path = `/xml/tenants/${tenantId}/years/${yearId}/mail/${encodeURIComponent(messageId)}/attachment/${index + 1}/transfer?folder=${encodeURIComponent(folder)}`;
	try {
		return storedDocument(await api.postEmpty(path));
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);
		if (!yearId || !/\b(404|405)\b/.test(text)) {
			throw error instanceof Error ? error : new Error(text);
		}
		return storedDocument(await api.getText(legacyMailUrl(tenantId, yearId, `${encodeURIComponent(messageId)}/attachment/${index + 1}/transfer.html`)));
	}
}

export async function fileMailToTransfer(tenantId: string, yearId: string, messageId: string, folder: string): Promise<string[]> {
	let xml: string;
	try {
		xml = await api.getText(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}?folder=${encodeURIComponent(folder)}`);
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);
		if (dispositionFailure(text)) {
			throw new MailBatchError("disposition", `Nachricht ${messageId}: Anhang ohne Content-Disposition.`);
		}
		throw error instanceof Error ? error : new Error(text);
	}
	const doc = parseMailXml(xml);
	const fault = mailError(doc);
	if (dispositionFailure(fault)) {
		throw new MailBatchError("disposition", `Nachricht ${messageId}: Anhang ohne Content-Disposition.`);
	}
	const message = mailMessages(doc)[0];
	if (!message) {
		throw new MailBatchError("missing", fault ? `Nachricht ${messageId} konnte nicht gelesen werden: ${fault}` : `Nachricht ${messageId} konnte nicht gelesen werden.`);
	}
	const attachments = messageAttachments(message);
	if (attachments.length === 0) {
		throw new MailBatchError("empty", `Nachricht ${messageId} hat keinen Anhang.`);
	}
	const body = messageBody(message).trim();
	const names: string[] = [];
	for (let index = 0; index < attachments.length; index += 1) {
		let name: string;
		try {
			name = await transferAttachment(tenantId, yearId, messageId, folder, index);
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			if (dispositionFailure(text)) {
				throw new MailBatchError("disposition", `Nachricht ${messageId}: Anhang ohne Content-Disposition.`);
			}
			throw error instanceof Error ? error : new Error(text);
		}
		names.push(name);
		try {
			await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}/intelligence`);
			if (body) {
				await api.postRawXml(
					`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}/notes`,
					`<Notes>${xmlText(body)}</Notes>`,
				);
			}
		} catch {
			// Die Datei liegt bereits im Transfer-Ordner. Notiz und Erkennung dürfen das Ablegen nicht zurücknehmen.
		}
	}
	for (const flag of ["seen", "erledigt"] as const) {
		const query = new URLSearchParams({ folder, [flag]: "true" });
		const problem = mailActionError(await api.putEmpty(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}?${query}`));
		if (problem) {
			throw new Error(`${names.join(", ")} ${names.length === 1 ? "liegt" : "liegen"} im Transfer-Ordner. Erledigt konnte nicht gesetzt werden: ${problem}`);
		}
	}
	return names;
}

export async function markMailFlag(tenantId: string, messageId: string, folder: string, name: "seen" | "erledigt", value: boolean): Promise<void> {
	const query = new URLSearchParams({ folder, [name]: String(value) });
	const problem = mailActionError(await api.putEmpty(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}?${query}`));
	if (problem) {
		throw new Error(problem);
	}
}

export async function moveMail(tenantId: string, messageId: string, folder: string, to: string): Promise<void> {
	const query = new URLSearchParams({ folder, to });
	const problem = mailActionError(await api.postEmpty(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}/move?${query}`));
	if (problem) {
		throw new Error(problem);
	}
}

export async function deleteMail(tenantId: string, messageId: string, folder: string): Promise<void> {
	const query = new URLSearchParams({ folder });
	const problem = mailActionError(await api.deleteRaw(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}?${query}`));
	if (problem) {
		throw new Error(problem);
	}
}
