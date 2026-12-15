import api from "./api";

export type ProposalKind = "party-new" | "bank-add" | "interval-new" | "interval-adjust" | "hint";

export type ProposalEvidence = {
	id: string;
	bank: string;
	process: string;
	date: string;
	amount: string;
	direction: string;
	recipient: string;
	iban: string;
	creditor: string;
	purpose: string;
};

export type Proposal = {
	id: string;
	kind: ProposalKind;
	kto: string;
	name: string;
	count: number;
	amount: number;
	weight: number;
	basis: string;
	index: string;
	title: string;
	reason: string;
	evidence: ProposalEvidence[];
	payload: Element | null;
};

export type ProposalList = {
	counts: Record<string, number>;
	items: Proposal[];
};

export const proposalKindLabel: Record<ProposalKind, string> = {
	"party-new": "Kreditor oder Debitor anlegen",
	"bank-add": "Bankverbindung ergänzen",
	"interval-new": "Zahlungsintervall anlegen",
	"interval-adjust": "Zahlungsintervall anpassen",
	hint: "Feldhinweis übernehmen",
};

export const proposalKinds: ProposalKind[] = ["party-new", "bank-add", "interval-new", "interval-adjust", "hint"];

function child(parent: Element, name: string): Element | undefined {
	return Array.from(parent.children).find((node) => node.localName === name);
}

export function parseProposals(xml: string): ProposalList {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	const counts: Record<string, number> = {};
	Array.from(root.children).filter((node) => node.localName === "Kind").forEach((node) => {
		counts[node.getAttribute("id") || ""] = Number(node.getAttribute("count") || 0);
	});
	const items = Array.from(root.children)
		.filter((node) => node.localName === "Proposal")
		.map((node) => {
			const evidence = child(node, "Evidence");
			const payload = child(node, "Payload");
			return {
				id: node.getAttribute("id") || "",
				kind: (node.getAttribute("kind") || "hint") as ProposalKind,
				kto: node.getAttribute("kto") || "",
				name: node.getAttribute("name") || "",
				count: Number(node.getAttribute("count") || 0),
				amount: Number(node.getAttribute("amount") || 0),
				weight: Number(node.getAttribute("weight") || 0),
				basis: node.getAttribute("basis") || "",
				index: node.getAttribute("index") || "",
				title: child(node, "Title")?.textContent?.trim() || "",
				reason: child(node, "Reason")?.textContent?.trim() || "",
				evidence: evidence
					? Array.from(evidence.children).map((row) => ({
						id: row.getAttribute("id") || "",
						bank: row.getAttribute("bank") || "",
						process: row.getAttribute("process") || "",
						date: row.getAttribute("date") || "",
						amount: row.getAttribute("amount") || "",
						direction: row.getAttribute("direction") || "",
						recipient: row.getAttribute("recipient") || "",
						iban: row.getAttribute("iban") || "",
						creditor: row.getAttribute("creditor") || "",
						purpose: row.getAttribute("purpose") || "",
					}))
					: [],
				payload: payload ? (Array.from(payload.children)[0] || null) : null,
			};
		});
	return { counts, items };
}

const cache = new Map<string, { at: number; value: ProposalList }>();
const CACHE_MS = 60_000;

export function clearProposals(tenantId: string, yearId: string) {
	cache.delete(`${tenantId}:${yearId}`);
}

export async function loadProposals(tenantId: string, yearId: string, kto = ""): Promise<ProposalList> {
	const key = `${tenantId}:${yearId}`;
	const hit = kto ? undefined : cache.get(key);
	if (hit && Date.now() - hit.at < CACHE_MS) {
		return hit.value;
	}
	const query = kto ? `?kto=${encodeURIComponent(kto)}` : "";
	const value = parseProposals(await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/proposals${query}`, true));
	if (!kto) {
		cache.set(key, { at: Date.now(), value });
	}
	return value;
}

export async function acceptProposal(tenantId: string, yearId: string, proposal: Proposal, payload: Element): Promise<string> {
	const doc = document.implementation.createDocument(null, "Proposal", null);
	const root = doc.documentElement;
	root.setAttribute("id", proposal.id);
	root.setAttribute("kind", proposal.kind);
	root.setAttribute("kto", proposal.kto);
	if (proposal.basis) {
		root.setAttribute("basis", proposal.basis);
	}
	if (proposal.index) {
		root.setAttribute("index", proposal.index);
	}
	const box = doc.createElement("Payload");
	box.appendChild(doc.importNode(payload, true));
	root.appendChild(box);
	const answer = await api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/proposals/${encodeURIComponent(proposal.id)}/accept`, new XMLSerializer().serializeToString(doc));
	clearProposals(tenantId, yearId);
	return answer;
}

export async function rejectProposal(tenantId: string, yearId: string, proposal: Proposal): Promise<string> {
	const attrs = [
		`id="${proposal.id}"`,
		`kind="${proposal.kind}"`,
		`kto="${proposal.kto}"`,
		proposal.basis ? `basis="${proposal.basis.replace(/"/g, "")}"` : "",
	].filter(Boolean).join(" ");
	const answer = await api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/proposals/${encodeURIComponent(proposal.id)}/reject`, `<Reject ${attrs}/>`);
	clearProposals(tenantId, yearId);
	return answer;
}

/** Error-Attribut einer Accepted/Rejected-Antwort, sonst leer. */
export function answerError(xml: string): string {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return doc.documentElement?.getAttribute("error") || "";
}
