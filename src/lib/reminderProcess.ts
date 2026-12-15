import api from "./api";
import { buildReminderProcess } from "./processTemplate";

export async function storeReminderProcess(tenantId: string, yearId: string, when: string, text: string): Promise<{ binder: string; id: string }> {
	const xml = buildReminderProcess(text, when, tenantId, yearId);
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const process = doc.documentElement;
	const binder = process.getAttribute("binder") || "dokumente";
	const name = process.getAttribute("name") || "";
	const response = await api.putRawXml(
		`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(name)}`,
		xml,
	);
	const stored = new DOMParser().parseFromString(response, "application/xml");
	const receipt = stored.getElementsByTagName("created")[0] || stored.getElementsByTagName("updated")[0];
	const id = receipt?.getAttribute("document-id") || process.getAttribute("id") || "";
	if (!id) {
		throw new Error(response.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "Der Termin wurde nicht als Vorgang gespeichert.");
	}
	return { binder, id };
}
