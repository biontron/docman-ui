/*
  ========================================================================
  LICENSE AGREEMENT:
  This software is distributed WITHOUT ANY WARRANTY and without even the
  implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
  ========================================================================
  This copy of an ISR (a kind of extended InfraStructure Repository)
  is licensed under the Affero General Public License (AGPL) v3
  ("the License"). See the License for details about distribution rights,
  modification and transformation of it.

  ========================================================================
  All rights reserved by bintellix GmbH, Germany
  ========================================================================
*/

import React, { useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import { HbciPollMessage, normalizeHbciMessages } from "../../lib/hbciChallenge";
import ScaChallengePanel from "./ScaChallengePanel";

type Props = {
	open: boolean;
	tenantId: string;
	yearId: string;
	bankAccount: string;
	bankLabel?: string;
	kind?: string;
	onClose: () => void;
	onFinished?: (ok: boolean) => void;
};

function hbciFailureText(xml: string): string {
	const decode = (value: string) => value
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, "\"")
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&");
	const inner = (tag: string) => {
		const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
		if (!match) {
			return "";
		}
		return decode(match[1]).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
	};
	const text = inner("bank-statement-text") || inner("Error");
	if (!text) {
		return "";
	}
	return text.length > 600 ? `${text.slice(0, 600)}…` : text;
}

const OnlineBankingUpdateDialog: React.FC<Props> = ({
	open,
	tenantId,
	yearId,
	bankAccount,
	bankLabel,
	kind,
	onClose,
	onFinished,
}) => {
	const dialog = useRef<HTMLDialogElement>(null);
	const [messages, setMessages] = useState<HbciPollMessage[]>([]);
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState("");
	const [error, setError] = useState("");
	const [resultXml, setResultXml] = useState("");
	const runId = useRef(0);
	const finishedRef = useRef(onFinished);
	finishedRef.current = onFinished;
	const busyRef = useRef(false);
	busyRef.current = busy;

	useEffect(() => {
		const node = dialog.current;
		if (!node) {
			return;
		}
		if (open && !node.open) {
			node.showModal();
		} else if (!open && node.open) {
			node.close();
		}
	}, [open]);

	useEffect(() => {
		if (!open) {
			return;
		}
		const current = ++runId.current;
		let cancelled = false;
		setMessages([]);
		setError("");
		setResultXml("");
		setBusy(true);
		setStatus(`Onlinebanking für Konto ${bankLabel || bankAccount} wird gestartet…`);

		const poll = async () => {
			try {
				const payload = await api.getHbciMessages(tenantId, bankAccount);
				if (cancelled || runId.current !== current) {
					return;
				}
				const nextMessages = normalizeHbciMessages(payload).filter((message) => {
					const stamp = Date.parse(message.timestamp || "");
					return Number.isNaN(stamp) || (Date.now() - stamp) < 12 * 60 * 1000;
				});
				setMessages(nextMessages);
				const lastText = nextMessages.length > 0 ? (nextMessages[nextMessages.length - 1].text || "").trim() : "";
				const photoAlreadyAsked = nextMessages.some((message) => message.challenge?.type === "photo" || /PT_PHOTOTAN|photoTAN/i.test(message.text || ""));
				if (/^NEED_(PASSPHRASE_(LOAD|SAVE)|PT_PIN|USERID)/.test(lastText) || /^PASSPHRASE_(LOAD|SAVE)/.test(lastText) || /^PT_PIN/.test(lastText) || /^USERID/.test(lastText)) {
					setStatus(photoAlreadyAsked
						? "Photo-TAN ist übernommen. Die Schlüsseldatei wird geschrieben, danach folgen die Umsätze."
						: "Zuerst Banking-ID und Passwort aus den Kontodaten. Die Photo-TAN fordert die Bank erst danach an.");
				}
			} catch (err) {
				if (!cancelled && runId.current === current) {
					setError(err instanceof Error ? err.message : String(err));
				}
			}
		};

		const paypal = kind === "PayPal";
		void (paypal ? undefined : poll());
		const timer = paypal ? 0 : window.setInterval(() => { void poll(); }, 1000);

		const explain = (xml: string): boolean => {
			const sca = /SCA_REQUIRED/i.test(xml);
			const failed = /<error[\s>]/i.test(xml) && !sca;
			if (sca) {
				setStatus("SCA erforderlich. Bitte Photo-TAN / TAN freigeben und den Vorgang ggf. erneut starten.");
				setError("Die Bank verlangt eine starke Kundenauthentifizierung (SCA).");
			} else if (failed) {
				const detail = hbciFailureText(xml);
				setStatus("Online-Update mit Fehler beendet.");
				setError(detail
					? `Die Bankverbindung konnte nicht vollständig aktualisiert werden. ${detail}`
					: "Die Bankverbindung konnte nicht vollständig aktualisiert werden.");
			}
			return !failed && !sca;
		};

		const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

		void (async () => {
			try {
				if (paypal) {
					setStatus("PayPal-Umsätze werden abgerufen…");
					const xml = await api.onlineUpdateBank(tenantId, Number(yearId), bankAccount, {
						importTransactions: true,
						phase: "all",
					});
					if (cancelled || runId.current !== current) {
						return;
					}
					setResultXml(xml);
					const ok = explain(xml);
					if (ok) {
						setStatus("PayPal-Abruf abgeschlossen.");
						setError("");
					}
					finishedRef.current?.(ok);
					return;
				}
				setStatus("Anmeldung bei der Bank. photoTAN oder Bank-App bitte hier bestätigen.");
				const startedXml = await api.onlineUpdateBank(tenantId, Number(yearId), bankAccount, {
					importTransactions: true,
					phase: "start",
				});
				if (cancelled || runId.current !== current) {
					return;
				}
				setResultXml(startedXml);
				if (!/<started\b/i.test(startedXml)) {
					const ok = explain(startedXml);
					if (ok) {
						setStatus("Online-Update abgeschlossen.");
						setError("");
					}
					finishedRef.current?.(ok);
					return;
				}
				setStatus(/already="true"/i.test(startedXml)
					? "Für dieses Konto läuft der Abruf schon. Die photoTAN für die Umsätze erscheint hier, sobald die Bank sie schickt."
					: "Verbindung läuft. photoTAN oder Bank-App bitte hier bestätigen.");
				const deadline = Date.now() + 15 * 60 * 1000;
				let statusXml = "";
				for (;;) {
					if (cancelled || runId.current !== current) {
						return;
					}
					if (Date.now() > deadline) {
						setStatus("Online-Update abgebrochen (Zeit überschritten).");
						setError("Der Abruf hat nach 15 Minuten kein Ergebnis geliefert.");
						finishedRef.current?.(false);
						return;
					}
					statusXml = await api.onlineUpdateBank(tenantId, Number(yearId), bankAccount, {
						importTransactions: true,
						phase: "status",
					});
					if (cancelled || runId.current !== current) {
						return;
					}
					if (/state="absent"/i.test(statusXml)) {
						setStatus("Online-Update fehlgeschlagen.");
						setError("Kein laufender FinTS-Abruf.");
						setResultXml(statusXml);
						finishedRef.current?.(false);
						return;
					}
					if (/state="running"/i.test(statusXml)) {
						await sleep(2000);
						continue;
					}
					break;
				}
				setResultXml(statusXml);
				const ok = explain(statusXml);
				if (ok) {
					setStatus("Online-Update abgeschlossen.");
					setError("");
				}
				finishedRef.current?.(ok);
			} catch (err) {
				if (!cancelled && runId.current === current) {
					const raw = err instanceof Error ? err.message : String(err);
					const proxy404 = /404/.test(raw) && /nginx|Not Found|Nicht gefunden/i.test(raw);
					const module405 = /\b405\b/.test(raw);
					const network = /NetworkError|Failed to fetch|network/i.test(raw);
					setStatus(proxy404 || network ? "Online-Update abgebrochen (Proxy-Timeout)." : "Online-Update fehlgeschlagen.");
					setError(
						proxy404
							? "nginx hat die Anfrage mit 404 abgebrochen. phase=start darf den FinTS-Dialog nicht in dieser HTTP-Anfrage ausführen. module_banking.xqm neu laden und hbci4java 0.6.18 einspielen."
							: module405
								? "HTTP 405: module_banking.xqm ist nicht geladen. Die neue Datei einspielen, dazu hbci4java 0.6.18, danach eXist neu starten. Banking-ID und Passwort bleiben der erste Schritt, die Photo-TAN der zweite."
								: network
									? "Die Verbindung wurde unterbrochen. FinTS-Meldungen siehe oben."
									: raw,
					);
					finishedRef.current?.(false);
					if (!paypal) {
						void poll();
					}
				}
			} finally {
				if (!cancelled && runId.current === current) {
					setBusy(false);
					if (timer) {
						window.clearInterval(timer);
					}
					if (!paypal) {
						void poll();
					}
				}
			}
		})();

		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [open, tenantId, yearId, bankAccount, bankLabel, kind]);

	const dismiss = () => {
		runId.current += 1;
		busyRef.current = false;
		dialog.current?.close();
	};

	const submitTan = async (tan: string) => {
		setError("");
		setStatus("TAN wird an HBCI+/FinTS übermittelt…");
		await api.submitHbciTan(tenantId, bankAccount, tan);
		setStatus("TAN gesendet. Warte auf Fortsetzung der Bank-Session…");
	};

	return (
		<dialog
			ref={dialog}
			className="move-dialog sca-dialog"
			onCancel={() => {
				runId.current += 1;
				busyRef.current = false;
			}}
			onClose={() => onClose()}
		>
			<button type="button" className="dialog-close" aria-label="Schließen" onClick={dismiss}>×</button>
			<h2>{kind === "PayPal" ? "PayPal-Umsätze abrufen" : "Bankverbindung per HBCI+/FinTS aktualisieren"}</h2>
			<p className="sca-account">Konto {bankLabel || bankAccount}</p>
			{kind === "PayPal" ? (
				<p className="sca-hint">Der Abruf holt abgeschlossene PayPal-Umsätze. Es gibt keine TAN-Freigabe.</p>
			) : (
				<p className="sca-hint">
					FinTS-Meldungen erscheinen unten. TAN-/App-Freigabe nur, wenn die Bank eine Challenge schickt (Photo-TAN, chipTAN, App).
					Große historyDays (&gt; 90) führen oft zu Timeouts.
				</p>
			)}
			{kind === "PayPal" ? (
				<p className="tenant-display-note">{error || status}</p>
			) : (
				<ScaChallengePanel
					messages={messages}
					busy={busy}
					status={status}
					error={error}
					onSubmitTan={submitTan}
				/>
			)}
			{resultXml ? (
				<details className="sca-result">
					<summary>Server-Antwort</summary>
					<pre>{resultXml}</pre>
				</details>
			) : null}
			<div className="move-dialog-actions">
				<button type="button" onClick={dismiss}>Schließen</button>
			</div>
		</dialog>
	);
};

export default OnlineBankingUpdateDialog;
