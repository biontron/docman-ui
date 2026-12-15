import config from "../../lib/config";

export function legacyMailUrl(tenantId: string, yearId: string, path: string): string {
	const root = config.apiRoot.replace(/\/api\/?$/, "").replace(/^https:\/(?!\/)/, "https://");
	return `${root}/app/${encodeURIComponent(tenantId)}/${encodeURIComponent(yearId)}/mail/${path}`;
}

export function isAuthFailure(error: unknown): boolean {
	return error instanceof Error && /\b401\b/.test(error.message);
}

function child(node: Element, name: string): Element | undefined {
	return Array.from(node.children).find((item) => item.localName === name);
}

function text(node: Element | undefined): string {
	return (node?.textContent || "").replace(/\s+/g, " ").trim();
}

export function parseMailXml(xml: string): Document {
	return new DOMParser().parseFromString(xml, "application/xml");
}

export function mailError(doc: Document): string {
	const error = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "error");
	return text(error);
}

export function mailMessages(doc: Document): Element[] {
	return Array.from(doc.getElementsByTagName("*")).filter((node) => node.localName === "message");
}

export function messageId(message: Element, fallback: number): string {
	return message.getAttribute("number") || String(fallback);
}

export function messageSubject(message: Element): string {
	return text(child(message, "subject"));
}

export function messageFrom(message: Element): string {
	const from = child(message, "from");
	const personal = from?.getAttribute("personal") || "";
	const address = text(from);
	if (personal && address && personal !== address) {
		return `${personal} <${address}>`;
	}
	return personal || address;
}

export function messageInstant(message: Element, name: string): Date | null {
	const value = text(child(message, name));
	if (!value) {
		return null;
	}
	const date = new Date(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
	return Number.isNaN(date.getTime()) ? null : date;
}

export function messageWhen(message: Element, name: string): string {
	const date = messageInstant(message, name);
	if (!date) {
		return text(child(message, name));
	}
	return date.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function messageInYear(message: Element, year: number, margin: boolean): boolean {
	const dates = [messageInstant(message, "received"), messageInstant(message, "sent")].filter((date): date is Date => date !== null);
	return dates.some((date) => {
		const messageYear = date.getFullYear();
		const month = date.getMonth();
		if (messageYear === year) {
			return true;
		}
		if (!margin) {
			return false;
		}
		return (messageYear === year - 1 && month === 11) || (messageYear === year + 1 && month === 0);
	});
}

export function messageStatus(message: Element): string {
	const flags = messageFlags(message);
	const parts = [flags.includes("seen") ? "gelesen" : "ungelesen"];
	if (flags.includes("flagged")) {
		parts.push("markiert");
	}
	if (flags.includes("erledigt")) {
		parts.push("erledigt");
	}
	return parts.join(", ");
}

export function messageFlags(message: Element): string[] {
	const flags = child(message, "flags");
	return Array.from(flags?.children || []).flatMap((node) => {
		if (node.localName !== "flag") {
			return [];
		}
		const type = (node.getAttribute("type") || "").toLowerCase();
		const name = (node.getAttribute("name") || "").toLowerCase();
		const value = (node.getAttribute("value") || node.textContent || "").trim().toLowerCase();
		if (name === "erledigt") {
			return value === "false" ? [] : ["erledigt"];
		}
		if (type === "user" && value) {
			return [value];
		}
		return [type || name || value].filter(Boolean);
	});
}

export function mailFolders(doc: Document): string[] {
	return Array.from(doc.getElementsByTagName("*"))
		.filter((node) => node.localName === "folder")
		.map((node) => (node.textContent || "").trim())
		.filter(Boolean);
}

export function mailActionError(xml: string): string {
	const doc = parseMailXml(xml);
	if (doc.getElementsByTagName("parsererror").length > 0) {
		return "Die Antwort konnte nicht gelesen werden.";
	}
	return mailError(doc);
}

export function messageServers(message: Element): string[] {
	const named = Array.from(message.getElementsByTagName("*"))
		.filter((node) => node.localName === "server" && node.parentElement?.localName === "received-by")
		.map((node) => (node.textContent || "").trim())
		.filter(Boolean);
	const fromHeaders = Array.from(message.getElementsByTagName("*"))
		.filter((node) => node.localName === "header" && /^received$/i.test(node.getAttribute("name") || ""))
		.map((node) => {
			const value = ` ${node.getAttribute("value") || ""}`;
			const after = value.split(/\sby\s+/i)[1] || "";
			const host = (after.trim().split(/[^A-Za-z0-9.-]/)[0] || "").replace(/^\.+|\.+$/g, "");
			return /[A-Za-z]/.test(host) ? host : "";
		})
		.filter(Boolean);
	return Array.from(new Set(named.length > 0 ? named : fromHeaders));
}

export function messageRecipients(message: Element): string {
	const recipients = child(message, "recipients");
	return Array.from(recipients?.children || [])
		.filter((node) => node.localName === "recipient")
		.map((node) => {
			const kind = node.getAttribute("type");
			const value = text(node);
			return kind ? `${kind}: ${value}` : value;
		})
		.filter(Boolean)
		.join(", ");
}

export function messageBody(message: Element): string {
	const plain = child(message, "text");
	if (text(plain)) {
		return plain?.textContent || "";
	}
	return child(message, "xhtml")?.textContent || "";
}

export function messageAttachments(message: Element): Element[] {
	return Array.from(message.children).filter((node) => node.localName === "attachment");
}

export type AttachmentState = { kind: "count"; count: number } | { kind: "error" } | { kind: "unknown" };

export function messageAttachmentState(message: Element): AttachmentState {
	const raw = message.getAttribute("attachments") || message.getAttribute("attachment-count") || "";
	if (raw === "error") {
		return { kind: "error" };
	}
	if (raw === "?") {
		return { kind: "unknown" };
	}
	if (/^\d+$/.test(raw)) {
		return { kind: "count", count: Number(raw) };
	}
	return { kind: "count", count: messageAttachments(message).length };
}

export function messageAttachmentCount(message: Element): number {
	const state = messageAttachmentState(message);
	return state.kind === "count" ? state.count : 0;
}

export function attachmentName(attachment: Element, index: number): string {
	return attachment.getAttribute("filename") || attachment.getAttribute("name") || `Anhang ${index + 1}`;
}

export function attachmentBytes(attachment: Element): number | null {
	const stated = attachment.getAttribute("size") || attachment.getAttribute("length") || attachment.getAttribute("octets");
	if (stated && /^\d+$/.test(stated)) {
		return Number(stated);
	}
	const raw = (attachment.textContent || "").replace(/\s/g, "");
	if (raw.length < 8 || !/^[A-Za-z0-9+/=]+$/.test(raw)) {
		return null;
	}
	const padding = raw.endsWith("==") ? 2 : raw.endsWith("=") ? 1 : 0;
	return Math.max(0, Math.floor(raw.length * 3 / 4) - padding);
}

export function formatByteSize(bytes: number): string {
	if (bytes < 1024) {
		return `${bytes} B`;
	}
	if (bytes < 1024 * 1024) {
		return `${(bytes / 1024).toLocaleString("de-DE", { maximumFractionDigits: 1 })} KB`;
	}
	return `${(bytes / (1024 * 1024)).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB`;
}
