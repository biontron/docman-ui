import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../../lib/api";

type QueueItem = {
	position: string;
	tenant: string;
	year: string;
	file: string;
	status: string;
	updated: string;
};

type CheckInfo = {
	verdict: string;
	installed: string;
	who: string;
	command: string;
	probeWho: string;
	probeExit: string;
	probeOut: string;
	probeError: string;
	queueCount: number;
	activeCount: number;
	scheduledCount: number;
	statusState: string;
	statusAt: string;
	statusWho: string;
	statusQueued: string;
	statusAge: string;
	setuid: { job: string; module: string; check: string; statusAdmin: string };
	schedule: { name: string; state: string; expression: string; previous: string; next: string; start: string };
	queue: QueueItem[];
	active: QueueItem[];
};

function directChild(parent: Element | null, name: string): Element | undefined {
	return parent ? Array.from(parent.children).find((node) => node.localName === name) : undefined;
}

function childText(parent: Element | null, name: string): string {
	return directChild(parent, name)?.textContent?.replace(/\s+/g, " ").trim() || "";
}

function readItems(parent: Element | undefined): QueueItem[] {
	if (!parent) {
		return [];
	}
	return Array.from(parent.children)
		.filter((node) => node.localName === "Item")
		.map((item) => ({
			position: item.getAttribute("position") || "",
			tenant: item.getAttribute("tenant") || "",
			year: item.getAttribute("year") || "",
			file: item.getAttribute("file") || item.getAttribute("source") || "",
			status: item.getAttribute("status") || "",
			updated: item.getAttribute("updated") || "",
		}));
}

function readCheck(xml: string): CheckInfo {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	const probe = directChild(root, "Probe");
	const scheduled = directChild(root, "Scheduled");
	const active = directChild(root, "Active");
	const queue = directChild(root, "Queue");
	const status = directChild(root, "DocumentIntelligenceStatus");
	const setuid = directChild(root, "Setuid");
	const job = scheduled ? Array.from(scheduled.getElementsByTagName("*")).find((node) => node.localName === "job") : undefined;
	const trigger = job ? Array.from(job.getElementsByTagName("*")).find((node) => node.localName === "trigger") : undefined;
	const triggerText = (name: string) =>
		trigger ? Array.from(trigger.children).find((node) => node.localName === name)?.textContent?.trim() || "" : "";
	return {
		verdict: childText(root, "Verdict"),
		installed: childText(root, "Installed"),
		who: childText(root, "Who"),
		command: directChild(root, "Command")?.getAttribute("path") || "",
		probeWho: probe?.getAttribute("who") || "",
		probeExit: probe?.getAttribute("exit") || "",
		probeOut: probe?.getAttribute("out") || "",
		probeError: probe?.getAttribute("error") || "",
		queueCount: Number(queue?.getAttribute("count") || 0),
		activeCount: Number(active?.getAttribute("count") || 0),
		scheduledCount: Number(scheduled?.getAttribute("count") || 0),
		statusState: status?.getAttribute("state") || "",
		statusAt: status?.getAttribute("at") || "",
		statusWho: status?.getAttribute("who") || "",
		statusQueued: status?.getAttribute("queued") || "",
		statusAge: childText(root, "StatusAge"),
		setuid: {
			job: setuid?.getAttribute("job") || "",
			module: setuid?.getAttribute("module") || "",
			check: setuid?.getAttribute("check") || "",
			statusAdmin: setuid?.getAttribute("status-who-admin") || "",
		},
		schedule: {
			name: job?.getAttribute("name") || "",
			state: triggerText("state"),
			expression: triggerText("expression"),
			previous: triggerText("previous"),
			next: triggerText("next"),
			start: triggerText("start"),
		},
		queue: readItems(queue),
		active: readItems(active),
	};
}

const DocumentIntelligence: React.FC = () => {
	const { lang, tenantId, yearId } = useParams();
	const [info, setInfo] = useState<CheckInfo | null>(null);
	const [message, setMessage] = useState("");
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);

	const load = useCallback(() => {
		if (!tenantId || !yearId) {
			return;
		}
		setLoading(true);
		setMessage("");
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/document-intelligence/check`, true)
			.then((xml) => setInfo(readCheck(xml)))
			.catch((error) => setMessage(error instanceof Error ? error.message : String(error)))
			.finally(() => setLoading(false));
	}, [tenantId, yearId]);

	useEffect(() => {
		load();
	}, [load]);

	const run = async (label: string, path: string) => {
		if (!tenantId || !yearId) {
			return;
		}
		setBusy(true);
		setMessage("");
		try {
			const xml = await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/document-intelligence/${path}`);
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			const root = doc.documentElement;
			const error = root?.localName === "error" ? root.textContent?.trim() : "";
			if (error) {
				setMessage(error);
			} else if (root?.localName === "reset") {
				setMessage(`${label}: ${root.getAttribute("count") || "0"} Belege wieder in der Warteschlange.`);
			} else if (root?.localName === "restart") {
				setMessage(`${label}: Job neu eingehängt.`);
			} else {
				setMessage(`${label} abgeschlossen.`);
			}
			const check = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/document-intelligence/check`, true);
			setInfo(readCheck(check));
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="document-intelligence-check">
			<p>
				Zustand von Programm und Scheduler. Die Auftragsqueue gehört zum Mandanten, nicht zum Jahr, und liegt unter den Mandanten-Einstellungen.
			</p>
			<p>
				<Link to={`/${lang || "de"}/${tenantId}/settings?tab=maintenance`}>Auftragsqueue dieses Mandanten</Link>
			</p>
			<p>
				<button type="button" onClick={load} disabled={loading || busy}>
					{loading ? "Prüfen…" : "Erneut prüfen"}
				</button>{" "}
				<button type="button" onClick={() => { void run("Neustart", "restart"); }} disabled={loading || busy}>
					Prozess neu starten
				</button>
			</p>
			{message ? <p className="notice">{message}</p> : null}
			{info ? (
				<>
					<p>
						<strong>Befund:</strong> {info.verdict}
					</p>

					<h3>Übersicht</h3>
					<table>
						<tbody>
							<tr>
								<th>Installiert</th>
								<td>{info.installed}</td>
							</tr>
							<tr>
								<th>Ausgeführt als</th>
								<td>{info.who}</td>
							</tr>
							<tr>
								<th>Befehl</th>
								<td>
									<code>{info.command}</code>
								</td>
							</tr>
							<tr>
								<th>Probe</th>
								<td>
									{info.probeError
										? info.probeError
										: `exit=${info.probeExit || "—"} · ${info.probeOut || "—"} (${info.probeWho || "—"})`}
								</td>
							</tr>
							<tr>
								<th>Setuid</th>
								<td>
									Job {info.setuid.job || "—"} · Modul {info.setuid.module || "—"} · check.xqy {info.setuid.check || "—"} ·
									Status-admin {info.setuid.statusAdmin || "—"}
								</td>
							</tr>
							<tr>
								<th>Scheduler</th>
								<td>
									{info.scheduledCount} Job(s)
									{info.schedule.name ? ` · ${info.schedule.name}` : ""}
									{info.schedule.state ? ` · ${info.schedule.state}` : ""}
									{info.schedule.expression ? ` · Intervall ${info.schedule.expression} ms` : ""}
								</td>
							</tr>
							<tr>
								<th>Letzter / nächster Lauf</th>
								<td>
									{info.schedule.previous || "—"} → {info.schedule.next || "—"}
								</td>
							</tr>
							<tr>
								<th>Aktiv</th>
								<td>{info.activeCount}</td>
							</tr>
							<tr>
								<th>Warteschlange, alle Mandanten</th>
								<td>{info.queueCount}</td>
							</tr>
							<tr>
								<th>Heartbeat</th>
								<td>
									{info.statusState || "—"}
									{info.statusAt ? ` · ${info.statusAt}` : ""}
									{info.statusWho ? ` · ${info.statusWho}` : ""}
									{info.statusQueued !== "" ? ` · queued=${info.statusQueued}` : ""}
									{info.statusAge ? ` · Alter ${info.statusAge}` : ""}
								</td>
							</tr>
						</tbody>
					</table>

				</>
			) : null}
		</div>
	);
};

export default DocumentIntelligence;
