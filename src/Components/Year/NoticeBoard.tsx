import React, { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { DateTextInput } from "../Schema/FormattedInputs";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import {
	AlertFile,
	AlertKind,
	StoredAlert,
	loadAlerts,
	mergeAlerts,
	migratedNotices,
	saveAlerts,
	systemAlerts,
} from "../../lib/yearAlerts";
import { dropNotices } from "../../lib/yearNotices";
import { storeReminderProcess } from "../../lib/reminderProcess";
import { loadYearSignals, YearSignals } from "../../lib/yearSignals";
import { IntervalServerFinding, loadIntervalFindings } from "../../lib/intervalFindings";
import { restLogStore } from "../../Stores/RestLog.Store";
import { rootStore } from "../../Stores/Root.Store";

const KIND_KEY: Record<AlertKind, string> = {
	anomalie: "general.notice_kind_anomalie",
	notiz: "general.notice_kind_notiz",
	termin: "general.notice_kind_termin",
};

const KIND_ORDER: Record<AlertKind, number> = { anomalie: 0, termin: 1, notiz: 2 };

function failedFetches(): { kto: string; status: number }[] {
	const byBank = new Map<string, number>();
	restLogStore.entries.forEach((entry) => {
		if (entry.pending || (entry.status !== 0 && entry.status < 400)) {
			return;
		}
		const match = entry.path.match(/\/years\/\d+\/banks\/([^/]+)\/accountings(?:\?|$)/);
		if (!match) {
			return;
		}
		const kto = decodeURIComponent(match[1]);
		if (kto && kto !== "0") {
			byBank.set(kto, entry.status);
		}
	});
	return Array.from(byBank.entries()).map(([kto, status]) => ({ kto, status }));
}

const NoticeBoard: React.FC<{ tenantId: string; yearId: string }> = observer(({ tenantId, yearId }) => {
	const langtext = useLangtext();
	const { formatDate } = useTenantDisplay(tenantId);
	const lang = rootStore.i18nStore.lang === "en" ? "en" : "de";
	const routeLang = rootStore.i18nStore.lang;
	const [signals, setSignals] = useState<YearSignals | null>(null);
	const [intervalFindings, setIntervalFindings] = useState<IntervalServerFinding[]>([]);
	const [file, setFile] = useState<AlertFile | null>(null);
	const [failed, setFailed] = useState("");
	const [draft, setDraft] = useState<"notiz" | "termin" | null>(null);
	const [text, setText] = useState("");
	const [when, setWhen] = useState("");
	const [dateInvalid, setDateInvalid] = useState(false);

	useEffect(() => {
		let cancelled = false;
		setSignals(null);
		setFile(null);
		setFailed("");
		Promise.all([
			loadYearSignals(tenantId, yearId),
			loadIntervalFindings(tenantId, yearId).catch(() => ({ findings: [] as IntervalServerFinding[] })),
		]).then(([value, intervals]) => {
			if (!cancelled) {
				setSignals(value);
				setIntervalFindings(intervals.findings || []);
			}
		}).catch(() => {
			if (!cancelled) {
				setSignals({ parties: [], movements: [], banks: [] });
				setIntervalFindings([]);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId]);

	const failureKey = failedFetches().map((item) => `${item.kto}:${item.status}`).join("|");
	useEffect(() => {
		if (!signals) {
			return;
		}
		let cancelled = false;
		const migrated = migratedNotices(tenantId, yearId);
		const sync = async () => {
			const stored = await loadAlerts(tenantId, yearId);
			const incoming = systemAlerts(signals, failedFetches(), Number(yearId), lang, intervalFindings);
			const merged = mergeAlerts(stored, incoming, migrated);
			const next = merged.changed ? await saveAlerts(tenantId, yearId, merged.file) : merged.file;
			if (cancelled) {
				return;
			}
			if (migrated.length > 0) {
				dropNotices(tenantId, yearId);
			}
			setFile(next);
		};
		sync().catch((error: Error) => {
			if (!cancelled) {
				setFailed(error.message);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [signals, intervalFindings, tenantId, yearId, lang, failureKey]);

	const openOf = (alert: StoredAlert) => {
		if (alert.section.includes("/processes/")) {
			return `/${routeLang}/${tenantId}/${yearId}/${alert.section}`;
		}
		if (alert.section && alert.accountId) {
			const section = alert.section === "kreditoren" ? "accounts/payable"
				: alert.section === "debitoren" ? "accounts/receivable"
					: alert.section === "sachkonten" ? "accounts/ledger"
						: alert.section;
			return `/${routeLang}/${tenantId}/${yearId}/${section}/${encodeURIComponent(alert.accountId)}`;
		}
		if (alert.bankId) {
			return `/${routeLang}/${tenantId}/${yearId}/banks/${encodeURIComponent(alert.bankId)}`;
		}
		return undefined;
	};

	const persist = async (next: AlertFile) => {
		setFailed("");
		const saved = await saveAlerts(tenantId, yearId, next);
		setFile(saved);
	};
	const migratedKey = useRef("");
	useEffect(() => {
		const key = `${tenantId}/${yearId}`;
		if (!file || migratedKey.current === key) {
			return;
		}
		const pending = file.alerts.filter((alert) => alert.kind === "termin" && alert.source === "user" && !alert.section.includes("/processes/"));
		migratedKey.current = key;
		if (pending.length === 0) {
			return;
		}
		let cancelled = false;
		const run = async () => {
			const next = file.alerts.slice();
			for (const alert of pending) {
				try {
					const stored = await storeReminderProcess(tenantId, yearId, alert.when, alert.text);
					const index = next.findIndex((item) => item.id === alert.id);
					if (index >= 0) {
						next[index] = { ...next[index], section: `binders/${stored.binder}/processes/${stored.id}` };
					}
				} catch (error) {
					if (!cancelled) {
						setFailed(error instanceof Error ? error.message : langtext("general.notice_failed"));
					}
				}
			}
			if (!cancelled) {
				await persist({ alerts: next, dismissed: file.dismissed });
			}
		};
		void run();
		return () => {
			cancelled = true;
		};
	}, [file, tenantId, yearId]);

	const remove = async (alert: StoredAlert) => {
		if (!file) {
			return;
		}
		try {
			await persist({
				alerts: file.alerts.filter((item) => item.id !== alert.id),
				dismissed: alert.source === "system" ? file.dismissed.concat({ id: alert.id, text: alert.text }) : file.dismissed,
			});
		} catch (error) {
			setFailed(error instanceof Error ? error.message : langtext("general.notice_failed"));
		}
	};

	const save = async () => {
		if (!file || !draft || !text.trim() || (draft === "termin" && (!when || dateInvalid))) {
			return;
		}
		let section = "";
		if (draft === "termin") {
			const stored = await storeReminderProcess(tenantId, yearId, when.slice(0, 10), text.trim());
			section = `binders/${stored.binder}/processes/${stored.id}`;
		}
		const alert: StoredAlert = {
			id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			kind: draft,
			text: text.trim(),
			when: draft === "termin" ? when.slice(0, 10) : "",
			source: "user",
			section,
			accountId: "",
			bankId: "",
		};
		try {
			await persist({ alerts: file.alerts.concat(alert), dismissed: file.dismissed });
			setDraft(null);
			setText("");
			setWhen("");
			setDateInvalid(false);
		} catch (error) {
			setFailed(error instanceof Error ? error.message : langtext("general.notice_failed"));
		}
	};

	const rows = (file?.alerts || []).slice().sort((left, right) => (
		KIND_ORDER[left.kind] - KIND_ORDER[right.kind]
		|| left.when.localeCompare(right.when)
		|| left.text.localeCompare(right.text, lang)
	));

	return (
		<section className="notice-board">
			<h3>{langtext("general.notice_heading")}</h3>
			{!file && !failed ? <p>{langtext("general.notice_loading")}</p> : null}
			{failed ? <p>{failed}</p> : null}
			<div className="notice-scroll">
				<table>
					<thead>
						<tr>
							<th>{langtext("general.notice_kind")}</th>
							<th>{langtext("general.notice_text")}</th>
							<th>{langtext("general.notice_when")}</th>
							<th>{langtext("general.rest_action")}</th>
						</tr>
					</thead>
					<tbody>
						{rows.length === 0 && file ? (
							<tr>
								<td colSpan={4}>{langtext("general.notice_empty")}</td>
							</tr>
						) : null}
						{rows.map((row) => {
							const href = openOf(row);
							return (
								<tr key={row.id} className={`notice-kind-${row.kind}`}>
									<td>{langtext(KIND_KEY[row.kind])}</td>
									<td>
										{row.text}
										{href ? <> <a href={href}>{langtext("general.notice_open")}</a></> : null}
									</td>
									<td>{row.when ? formatDate(row.when) : ""}</td>
									<td>
										<button type="button" onClick={() => remove(row)}>{langtext("general.notice_remove")}</button>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
			<div className="notice-actions">
				<button type="button" onClick={() => { setDraft("termin"); setText(""); setWhen(""); }}>{langtext("general.notice_add_termin")}</button>
				<button type="button" onClick={() => { setDraft("notiz"); setText(""); setWhen(""); }}>{langtext("general.notice_add_notiz")}</button>
			</div>
			{draft ? (
				<div className="notice-draft">
					{draft === "termin" ? (
						<label>
							<span>{langtext("general.notice_when")}</span>
							<DateTextInput iso={when} onIso={setWhen} onInvalid={setDateInvalid} />
						</label>
					) : null}
					<label>
						<span>{draft === "termin" ? langtext("general.notice_kind_termin") : langtext("general.notice_text")}</span>
						<textarea
							value={text}
							placeholder={langtext(draft === "termin" ? "general.notice_placeholder_termin" : "general.notice_placeholder_notiz")}
							onChange={(event) => setText(event.target.value)}
						/>
					</label>
					<div className="notice-actions">
						<button type="button" onClick={save} disabled={!text.trim() || (draft === "termin" && (!when || dateInvalid))}>{langtext("general.notice_save")}</button>
						<button type="button" onClick={() => setDraft(null)}>{langtext("general.notice_cancel")}</button>
					</div>
				</div>
			) : null}
		</section>
	);
});

export default NoticeBoard;
