import React, { useEffect, useState } from "react";
import { Badge, Modal, Popover, message } from "antd";
import { CopyOutlined, EyeOutlined } from "@ant-design/icons";
import { observer } from "mobx-react";
import { restLogStore, RestLogEntry } from "../../Stores/RestLog.Store";
import { rootStore } from "../../Stores/Root.Store";
import { prettyBody } from "../../lib/prettyXml";
import { useLangtext } from "../../lib/common";
import { apiResourcePath } from "../../lib/restCatalog";
import config from "../../lib/config";
import authStore from "../../Stores/Auth.Store";

const STATUS_TEXT: Record<string, Record<number, string>> = {
	de: {
		200: "OK",
		201: "Angelegt",
		204: "Kein Inhalt",
		301: "Dauerhaft umgeleitet",
		302: "Umgeleitet",
		304: "Nicht geändert",
		400: "Ungültige Anfrage",
		401: "Nicht autorisiert",
		403: "Zugriff verweigert",
		404: "Nicht gefunden",
		405: "Methode nicht erlaubt",
		408: "Zeitüberschreitung",
		409: "Konflikt",
		415: "Medientyp nicht unterstützt",
		500: "Interner Serverfehler",
		502: "Fehlerhaftes Gateway",
		503: "Dienst nicht verfügbar",
		504: "Gateway-Zeitüberschreitung",
	},
	en: {
		200: "OK",
		201: "Created",
		204: "No Content",
		301: "Moved Permanently",
		302: "Found",
		304: "Not Modified",
		400: "Bad Request",
		401: "Unauthorized",
		403: "Forbidden",
		404: "Not Found",
		405: "Method Not Allowed",
		408: "Request Timeout",
		409: "Conflict",
		415: "Unsupported Media Type",
		500: "Internal Server Error",
		502: "Bad Gateway",
		503: "Service Unavailable",
		504: "Gateway Timeout",
	},
};

function statusTone(entry: RestLogEntry): string {
	if (entry.pending) {
		return "pending";
	}
	if (entry.status === 0) {
		return "network";
	}
	if (entry.status >= 500) {
		return "server";
	}
	if (entry.status >= 400) {
		return "client";
	}
	if (entry.status >= 300) {
		return "redirect";
	}
	if (entry.status >= 200) {
		return "ok";
	}
	return "network";
}

function sizeLabel(entry: RestLogEntry, lang: string): string {
	if (entry.bytes == null || !Number.isFinite(entry.bytes)) {
		return "—";
	}
	const formatted = (entry.bytes / 1024).toLocaleString(lang === "en" ? "en-GB" : "de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	return `${formatted} KB`;
}

function serverHost(): string {
	const normalized = config.apiRoot.replace(/^https:\/(?!\/)/, "https://").replace(/^http:\/(?!\/)/, "http://");
	try {
		return new URL(normalized).hostname;
	} catch {
		return config.apiRoot;
	}
}

type TlsInfo = {
	validFrom: string;
	validTo: string;
	covers: boolean;
};

function tlsLine(info: TlsInfo | null, lang: string): string {
	if (!info?.validFrom || !info.validTo) {
		return lang === "en" ? "TLS validity unavailable" : "TLS-Gültigkeit nicht verfügbar";
	}
	const locale = lang === "en" ? "en-GB" : "de-DE";
	const from = new Date(info.validFrom).toLocaleDateString(locale);
	const to = new Date(info.validTo).toLocaleDateString(locale);
	if (!info.covers) {
		return lang === "en"
			? `TLS ${from} – ${to}, name not covered`
			: `TLS ${from} – ${to}, Name nicht abgedeckt`;
	}
	return lang === "en" ? `TLS valid ${from} – ${to}` : `TLS gültig ${from} – ${to}`;
}

function loadSeconds(entry: RestLogEntry, lang: string): string {
	const seconds = entry.pending ? (Date.now() - (entry.startedAt || Date.now())) / 1000 : entry.seconds;
	if (seconds == null || !Number.isFinite(seconds)) {
		return "—";
	}
	const formatted = seconds.toLocaleString(lang === "en" ? "en-GB" : "de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	return `${formatted} s`;
}

function statusLabel(entry: RestLogEntry, lang: string): string {
	if (entry.pending) {
		return "Pending";
	}
	if (entry.status === 0) {
		return lang === "en" ? "Connection failed" : "Verbindungsfehler";
	}
	const text = (STATUS_TEXT[lang] || STATUS_TEXT.de)[entry.status] || (lang === "en" ? "Unknown status" : "Unbekannter Status");
	return `${entry.status} ${text}`;
}

const SERVER_PROBE = `${config.apiRoot.replace(/\/$/, "")}/xml/test`;

function useServerOnline(): boolean | null {
	const [online, setOnline] = useState<boolean | null>(null);
	useEffect(() => {
		let stopped = false;
		let running = false;
		const probe = async () => {
			if (running || stopped) {
				return;
			}
			running = true;
			const controller = new AbortController();
			const timeout = window.setTimeout(() => controller.abort(), 2500);
			try {
				const headers = new Headers({ Accept: "application/xml" });
				const token = localStorage.getItem("token");
				if (token) {
					headers.set("Authorization", `Bearer ${token}`);
					headers.set("X-Docman-Token", token);
				}
				const username = authStore.getUsername();
				const probeUrl = username ? `${SERVER_PROBE}?user=${encodeURIComponent(username)}` : SERVER_PROBE;
				const response = await fetch(probeUrl, {
					method: "GET",
					headers,
					credentials: "omit",
					cache: "no-store",
					signal: controller.signal,
				});
				const body = response.ok ? await response.text() : "";
				if (!stopped) {
					setOnline(response.ok && body.includes("SUCCESS"));
				}
			} catch {
				if (!stopped) {
					setOnline(false);
				}
			} finally {
				window.clearTimeout(timeout);
				running = false;
			}
		};
		void probe();
		const timer = window.setInterval(() => void probe(), 10000);
		return () => {
			stopped = true;
			window.clearInterval(timer);
		};
	}, []);
	return online;
}

const copyText = async (text: string): Promise<boolean> => {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		try {
			const area = document.createElement("textarea");
			area.value = text;
			area.setAttribute("readonly", "true");
			area.style.position = "fixed";
			area.style.left = "-9999px";
			document.body.appendChild(area);
			area.select();
			const ok = document.execCommand("copy");
			area.remove();
			return ok;
		} catch {
			return false;
		}
	}
};

const RestStatusButton: React.FC = observer(() => {
	// Geladene Ressourcen, der jüngste Aufruf zuerst.
	const langtext = useLangtext();
	const lang = rootStore.i18nStore.lang;
	const [open, setOpen] = [restLogStore.dialogOpen, (value: boolean) => value ? restLogStore.show() : restLogStore.hide()];
	const rows = restLogStore.entries;
	const pendingCount = rows.reduce((sum, entry) => sum + entry.inflight, 0);
	const errorCount = rows.filter((entry) => !entry.pending && (entry.status === 0 || entry.status >= 400)).length;
	const hasErrors = errorCount > 0;
	const badgeCount = pendingCount > 0 ? pendingCount : (hasErrors ? errorCount : 0);
	const pending = pendingCount > 0;
	const badgeColor = hasErrors ? "#d1242f" : "#d4a017";
	const badgeTitle = lang === "en"
		? `${pendingCount} pending, ${errorCount} failed`
		: `${pendingCount} ausstehend, ${errorCount} fehlgeschlagen`;
	const [, setClock] = useState(0);
	const online = useServerOnline();
	const onlineClass = online == null ? "checking" : online ? "online" : "offline";
	const onlineTitle = online == null ? "Verbindung wird geprüft" : online ? "Online" : "Server nicht erreichbar";
	const host = serverHost();
	const [tls, setTls] = useState<TlsInfo | null | undefined>(undefined);
	useEffect(() => {
		if (!open || tls !== undefined) {
			return;
		}
		let stopped = false;
		fetch("/docman-tls", { cache: "no-store" })
			.then((response) => (response.ok ? response.json() : null))
			.then((data: TlsInfo | null) => {
				if (!stopped) {
					setTls(data);
				}
			})
			.catch(() => {
				if (!stopped) {
					setTls(null);
				}
			});
		return () => {
			stopped = true;
		};
	}, [open, tls]);
	useEffect(() => {
		if (!open || !pending) {
			return;
		}
		const timer = window.setInterval(() => setClock((value) => value + 1), 200);
		return () => window.clearInterval(timer);
	}, [open, pending]);

	const copy = async (entry: RestLogEntry) => {
		const ok = await copyText(prettyBody(entry.body || ""));
		if (ok) {
			message.success(langtext("general.rest_copied"));
		} else {
			message.error(langtext("general.rest_copy_failed"));
		}
	};

	return (
		<>
			<Badge className="toolbar-status-badge" count={badgeCount} showZero={false} size="small" offset={[0, 0]} title={badgeTitle} color={badgeColor}>
				<button type="button" className={`toolbar-status ${onlineClass}`} title={onlineTitle} onClick={() => setOpen(true)}>
					{langtext("general.section_status")}
				</button>
			</Badge>
			<Modal
				title={langtext("general.section_status_overview")}
				open={open}
				onCancel={() => setOpen(false)}
				footer={null}
				width={1180}
				destroyOnClose
			>
				<div className="rest-log-scroll">
					<table className="rest-log">
						<thead>
							<tr>
								<th>#</th>
								<th>{langtext("general.rest_label")}</th>
								<th>{langtext("general.rest_kind")}</th>
								<th>{langtext("general.rest_resource")}</th>
								<th>{langtext("general.section_status")}</th>
								<th>{langtext("general.rest_time")}</th>
								<th>{langtext("general.rest_duration")}</th>
								<th>{langtext("general.rest_size")}</th>
								<th>{langtext("general.rest_action")}</th>
							</tr>
						</thead>
						<tbody>
							{rows.length === 0 && (
								<tr>
									<td colSpan={9}>{langtext("general.rest_empty")}</td>
								</tr>
							)}
							{rows.map((entry, index) => (
								<tr key={entry.id}>
									<td>{index + 1}</td>
									<td>{entry.label}</td>
									<td>{langtext(entry.kind === "document" ? "general.rest_kind_document" : "general.rest_kind_data")}</td>
									<td className="rest-resource"><strong>{entry.method}</strong> {apiResourcePath(entry.path)}</td>
									<td className={`rest-status ${statusTone(entry)}`}>{statusLabel(entry, lang)}</td>
									<td>{entry.at}</td>
									<td className="rest-duration">{loadSeconds(entry, lang)}</td>
									<td className="rest-duration">{sizeLabel(entry, lang)}</td>
									<td>
										{entry.body ? (
											<span className="rest-actions">
												<Popover
													trigger={["hover", "click"]}
													placement="left"
													overlayStyle={{ maxWidth: 720 }}
													content={<pre className="rest-body">{prettyBody(entry.body || "")}</pre>}
												>
													<button type="button" className="icon-button" title={langtext("general.rest_show")} aria-label={langtext("general.rest_show")}>
														<EyeOutlined />
													</button>
												</Popover>
												<button type="button" className="icon-button" title={langtext("general.rest_copy")} aria-label={langtext("general.rest_copy")} onClick={() => copy(entry)}>
													<CopyOutlined />
												</button>
											</span>
										) : null}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<p className="rest-server">{host} · {tls === undefined ? "…" : tlsLine(tls, lang)}</p>
			</Modal>
		</>
	);
});

export default RestStatusButton;
