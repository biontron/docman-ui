import api from "./api";
import { clearBinderDocuments } from "./binderDocuments";

export async function transferIntelligenceXml(tenantId: string, yearId: string, name: string): Promise<string> {
	const transfers = await api.getTransfers(tenantId, Number(yearId));
	const file = transfers.Files.find((item: { name: string; metadata?: string }) => item.name === name);
	return file?.metadata || "";
}

function noticeFrom(xml: string, processId: string): string {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const error = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "error")?.textContent?.replace(/\s+/g, " ").trim();
	if (error) {
		return `Vorgang ${processId}: ${error}`;
	}
	const root = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "IntelligenceRefresh");
	if (!root) {
		return `Vorgang ${processId}: unerwartete Antwort.`;
	}
	const files = Number(root.getAttribute("files") || 0);
	const done = Number(root.getAttribute("done") || 0);
	const failed = Number(root.getAttribute("error") || 0);
	if (files === 0) {
		return `Vorgang ${processId}: keine PDF-Datei im Vorgang.`;
	}
	if (failed > 0) {
		const detail = Array.from(root.getElementsByTagName("Error"))
			.map((node) => node.textContent?.replace(/\s+/g, " ").trim())
			.filter(Boolean)
			.slice(0, 2)
			.join(" · ");
		return `Vorgang ${processId}: ${done}/${files} aktualisiert, ${failed} Fehler${detail ? ` (${detail})` : ""}.`;
	}
	return "";
}

/** Binder-Vorgang: Dokument-Intelligenz über Binder-PDF-API, nicht Transfer. */
export async function refreshProcessIntelligence(tenantId: string, yearId: string, binderId: string, processId: string): Promise<string> {
	const xml = await api.postEmpty(
		`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binderId)}/documents/${encodeURIComponent(processId)}/intelligence`,
	);
	clearBinderDocuments();
	return noticeFrom(typeof xml === "string" ? xml : "", processId);
}
