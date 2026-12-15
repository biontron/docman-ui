import api from "./api";
import { onlineBankingFindings } from "./paymentInterval";
import { IntervalServerFinding } from "./intervalFindings";
import { readNotices } from "./yearNotices";
import { YearSignals } from "./yearSignals";

export type AlertKind = "anomalie" | "notiz" | "termin";

export type StoredAlert = {
	id: string;
	kind: AlertKind;
	text: string;
	when: string;
	source: "system" | "user";
	section: string;
	accountId: string;
	bankId: string;
};

export type DismissedAlert = { id: string; text: string };

export type AlertFile = {
	alerts: StoredAlert[];
	dismissed: DismissedAlert[];
};

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function kindOf(value: string | null): AlertKind | null {
	if (value === "hinweis") {
		return "notiz";
	}
	if (value === "anomalie" || value === "notiz" || value === "termin") {
		return value;
	}
	return null;
}

export function parseAlerts(xml: string): AlertFile {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	if (!root || root.localName !== "Alerts" || root.getElementsByTagName("parsererror").length > 0) {
		throw new Error("Die Meldungen haben kein gültiges Alerts-Dokument.");
	}
	const alerts = Array.from(root.children).flatMap((node) => {
		if (node.localName !== "Alert") {
			return [];
		}
		const kind = kindOf(node.getAttribute("kind"));
		const text = (node.textContent || "").trim();
		const id = node.getAttribute("id") || "";
		if (!kind || !text || !id) {
			return [];
		}
		const source = node.getAttribute("source") === "user" || kind !== "anomalie" ? "user" : "system";
		return [{
			id,
			kind,
			text,
			when: kind === "termin" || kind === "anomalie" ? (node.getAttribute("when") || "").slice(0, 10) : "",
			source: kind === "anomalie" ? "system" : source,
			section: node.getAttribute("section") || "",
			accountId: node.getAttribute("account") || "",
			bankId: node.getAttribute("bank") || "",
		} satisfies StoredAlert];
	});
	const dismissed = Array.from(root.children).flatMap((node) => {
		if (node.localName !== "Dismissed") {
			return [];
		}
		const id = node.getAttribute("id") || "";
		return id ? [{ id, text: node.getAttribute("text") || "" }] : [];
	});
	return { alerts, dismissed };
}

export function serializeAlerts(file: AlertFile): string {
	const alerts = file.alerts.map((alert) => (
		`<Alert id="${escapeXml(alert.id)}" kind="${alert.kind}" when="${escapeXml(alert.when)}" source="${alert.source}" section="${escapeXml(alert.section)}" account="${escapeXml(alert.accountId)}" bank="${escapeXml(alert.bankId)}">${escapeXml(alert.text)}</Alert>`
	));
	const dismissed = file.dismissed.map((item) => `<Dismissed id="${escapeXml(item.id)}" text="${escapeXml(item.text)}"/>`);
	return `<?xml version="1.0" encoding="UTF-8"?>\n<Alerts version="1.0">\n${alerts.concat(dismissed).join("\n")}\n</Alerts>`;
}

function sameAlert(left: StoredAlert, right: StoredAlert): boolean {
	return left.text === right.text
		&& left.when === right.when
		&& left.section === right.section
		&& left.accountId === right.accountId
		&& left.bankId === right.bankId;
}

export function systemAlerts(
	signals: YearSignals,
	failed: { kto: string; status: number }[],
	year: number,
	lang: "de" | "en",
	intervalFindings: IntervalServerFinding[] = [],
): StoredAlert[] {
	const interval = intervalFindings.filter((finding) => failed.length === 0 || finding.kind === "alert");
	return [...interval, ...onlineBankingFindings(signals.banks, failed)].map((finding) => ({
		id: finding.id,
		kind: "anomalie",
		text: finding.text[lang],
		when: finding.when,
		source: "system",
		section: finding.section || "",
		accountId: finding.accountId || "",
		bankId: finding.bankId || "",
	}));
}

export function mergeAlerts(file: AlertFile, incoming: StoredAlert[], migrated: StoredAlert[]): { file: AlertFile; changed: boolean } {
	const closed = (finding: StoredAlert) => file.dismissed.some((item) => item.id === finding.id && item.text === finding.text);
	const alerts = file.alerts.slice();
	let changed = false;
	migrated.forEach((notice) => {
		if (alerts.some((alert) => alert.id === notice.id) || closed(notice)) {
			return;
		}
		alerts.push(notice);
		changed = true;
	});
	incoming.forEach((finding) => {
		if (closed(finding)) {
			return;
		}
		const index = alerts.findIndex((alert) => alert.id === finding.id);
		if (index < 0) {
			alerts.push(finding);
			changed = true;
			return;
		}
		if (alerts[index].source === "system" && !sameAlert(alerts[index], finding)) {
			alerts[index] = finding;
			changed = true;
		}
	});
	return { file: { alerts, dismissed: file.dismissed }, changed };
}

export function alertsPath(tenantId: string, yearId: string): string {
	return `/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/alerts`;
}

export async function loadAlerts(tenantId: string, yearId: string): Promise<AlertFile> {
	return parseAlerts(await api.getText(alertsPath(tenantId, yearId), true));
}

export async function saveAlerts(tenantId: string, yearId: string, file: AlertFile): Promise<AlertFile> {
	return parseAlerts(await api.putRawXml(alertsPath(tenantId, yearId), serializeAlerts(file)));
}

export function migratedNotices(tenantId: string, yearId: string): StoredAlert[] {
	return readNotices(tenantId, yearId).map((notice) => ({
		id: notice.id,
		kind: notice.kind === "termin" ? "termin" : "notiz",
		text: notice.text,
		when: notice.kind === "termin" ? notice.when : "",
		source: "user",
		section: "",
		accountId: "",
		bankId: "",
	}));
}
