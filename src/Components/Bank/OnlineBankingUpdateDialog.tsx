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
import { HbciPollMessage, normalizeHbciMessages, summarizeFinTsResult } from "../../lib/hbciChallenge";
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
			const summary = summarizeFinTsResult(xml, paypal);
			if (summary.ok) {
				setError("");
			} else {
				setError(summary.text);
			}
			return summary.ok;
		};

		const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

		void (async () => {
			try {
				if (paypal) {
					setMessages([{
						nr: 1,
						timestamp: new Date().toISOString().slice(0, 19),
						type: "step",
						text: "<Step name=\"paypal\" state=\"laeuft\">PayPal-Umsätze werden abgerufen.</Step>",
						step: { name: "paypal", state: "laeuft", text: "PayPal-Umsätze werden abgerufen." },
					}]);
					const xml = await api.onlineUpdateBank(tenantId, Number(yearId), bankAccount, {
						importTransactions: true,
						phase: "all",
					});
					if (cancelled || runId.current !== current) {
						return;
					}
					setResultXml(xml);
					const ok = explain(xml);
					setMessages([{
						nr: 1,
						timestamp: new Date().toISOString().slice(0, 19),
						type: "step",
						text: ok
							? "<Step name=\"paypal\" state=\"erledigt\">PayPal-Umsätze sind abgerufen.</Step>"
							: "<Step name=\"paypal\" state=\"fehlgeschlagen\">Der PayPal-Abruf ist fehlgeschlagen.</Step>",
						step: {
							name: "paypal",
							state: ok ? "erledigt" : "fehlgeschlagen",
							text: ok ? "PayPal-Umsätze sind abgerufen." : "Der PayPal-Abruf ist fehlgeschlagen.",
						},
					}]);
					finishedRef.current?.(ok);
					return;
				}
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
					finishedRef.current?.(ok);
					return;
				}
				const deadline = Date.now() + 15 * 60 * 1000;
				let statusXml = "";
				for (;;) {
					if (cancelled || runId.current !== current) {
						return;
					}
					if (Date.now() > deadline) {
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
				finishedRef.current?.(ok);
			} catch (err) {
				if (!cancelled && runId.current === current) {
					const raw = err instanceof Error ? err.message : String(err);
					const proxy404 = /404/.test(raw) && /nginx|Not Found|Nicht gefunden/i.test(raw);
					const module405 = /\b405\b/.test(raw);
					const network = /NetworkError|Failed to fetch|network/i.test(raw);
					setError(
						proxy404
							? "nginx hat die Anfrage mit 404 abgebrochen. phase=start darf den FinTS-Dialog nicht in dieser HTTP-Anfrage ausführen. module_banking.xqm neu laden und hbci4java 0.6.20 einspielen."
							: module405
								? "HTTP 405: module_banking.xqm ist nicht geladen. Die neue Datei einspielen, dazu hbci4java 0.6.20, danach eXist neu starten. Banking-ID und Passwort bleiben der erste Schritt, die Photo-TAN der zweite."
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
		await api.submitHbciTan(tenantId, bankAccount, tan);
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
			<ScaChallengePanel
				messages={messages}
				busy={busy}
				error={error}
				resultXml={resultXml}
				paypal={kind === "PayPal"}
				onSubmitTan={submitTan}
			/>
			<div className="move-dialog-actions">
				<button type="button" onClick={dismiss}>Schließen</button>
			</div>
		</dialog>
	);
};

export default OnlineBankingUpdateDialog;
