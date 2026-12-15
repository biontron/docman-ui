import api from "./api";

export type IntervalMark = { mark: "match" | "breach"; reason?: { de: string; en: string } };
export type IntervalServerFinding = {
	id: string;
	kind: "alert";
	when: string;
	text: { de: string; en: string };
	accountId?: string;
	bankId?: string;
	section?: string;
};

export type IntervalFindings = {
	marks: Record<string, IntervalMark>;
	marksByPayment: Record<string, IntervalMark>;
	findings: IntervalServerFinding[];
};

const cache = new Map<string, { at: number; value: IntervalFindings }>();
const CACHE_MS = 60_000;

function kids(parent: Element, name: string): Element[] {
	return Array.from(parent.children).filter((node) => node.localName === name);
}

export function clearIntervalFindings(tenantId?: string, yearId?: string) {
	if (!tenantId || !yearId) {
		cache.clear();
		return;
	}
	cache.delete(`${tenantId}:${yearId}`);
}

export function parseIntervalFindings(xml: string): IntervalFindings {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.getElementsByTagName("IntervalFindings")[0];
	const marks: Record<string, IntervalMark> = {};
	const marksByPayment: Record<string, IntervalMark> = {};
	const findings: IntervalServerFinding[] = [];
	if (!root) {
		return { marks, marksByPayment, findings };
	}
	kids(root, "Mark").forEach((mark) => {
		const bank = mark.getAttribute("bank") || "";
		const payment = mark.getAttribute("payment") || "";
		const level = mark.getAttribute("mark") === "breach" ? "breach" : "match";
		const finding = kids(mark, "Finding")[0];
		const text = (finding?.textContent || "").trim();
		const entry: IntervalMark = text ? { mark: level, reason: { de: text, en: text } } : { mark: level };
		if (payment) {
			marksByPayment[payment] = entry;
		}
		if (bank && payment) {
			marks[`${bank}:${payment}`] = entry;
		}
		if (finding) {
			findings.push({
				id: finding.getAttribute("id") || `breach:${bank}:${payment}`,
				kind: "alert",
				when: finding.getAttribute("when") || mark.getAttribute("date") || "",
				text: { de: text, en: text },
				accountId: finding.getAttribute("account") || undefined,
				bankId: finding.getAttribute("bank") || bank || undefined,
			});
		}
	});
	kids(root, "Finding").forEach((finding) => {
		const text = (finding.textContent || "").trim();
		findings.push({
			id: finding.getAttribute("id") || text,
			kind: "alert",
			when: finding.getAttribute("when") || "",
			text: { de: text, en: text },
			accountId: finding.getAttribute("account") || undefined,
			bankId: finding.getAttribute("bank") || undefined,
		});
	});
	return { marks, marksByPayment, findings };
}

export async function loadIntervalFindings(tenantId: string, yearId: string): Promise<IntervalFindings> {
	const key = `${tenantId}:${yearId}`;
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < CACHE_MS) {
		return hit.value;
	}
	const value = parseIntervalFindings(await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/interval-findings`, true));
	cache.set(key, { at: Date.now(), value });
	return value;
}
