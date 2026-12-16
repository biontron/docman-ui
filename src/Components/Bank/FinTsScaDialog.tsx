/*
  ========================================================================
  Shared SCA / photoTAN dialog for FinTS actions (Kontoauszug, Überweisung, …).
  Starts a long-running action while polling HBCI challenges; TAN goes to receive.
  ========================================================================
*/

import React, { useEffect, useRef, useState } from "react";
import api from "../../lib/api";
import { HbciPollMessage, normalizeHbciMessages } from "../../lib/hbciChallenge";
import ScaChallengePanel from "./ScaChallengePanel";

export type FinTsActionOutcome = "ok" | "sca" | "failed";

type Props = {
	open: boolean;
	tenantId: string;
	bankAccount: string;
	bankLabel?: string;
	title: string;
	hint?: string;
	/** Long-running FinTS call (blocks until TAN or done). */
	runAction: () => Promise<string>;
	onClose: () => void;
	onFinished?: (outcome: FinTsActionOutcome, xml: string) => void;
};

function classifyResult(xml: string): FinTsActionOutcome {
	if (/SCA_REQUIRED/i.test(xml) || /\bsca="true"/i.test(xml)) {
		return "sca";
	}
	if (/ok="true"/i.test(xml) || /ok='true'/i.test(xml)) {
		return "ok";
	}
	if (/<error[\s>]/i.test(xml) || /ok="false"/i.test(xml)) {
		return "failed";
	}
	return "ok";
}

const FinTsScaDialog: React.FC<Props> = ({
	open,
	tenantId,
	bankAccount,
	bankLabel,
	title,
	hint,
	runAction,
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
	const actionRef = useRef(runAction);
	actionRef.current = runAction;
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
		if (!open || !bankAccount) {
			return;
		}
		const current = ++runId.current;
		let cancelled = false;
		setMessages([]);
		setError("");
		setResultXml("");
		setBusy(true);
		setStatus(`Bankaktion für Konto ${bankLabel || bankAccount} wird gestartet…`);

		const poll = async () => {
			try {
				const payload = await api.getHbciMessages(tenantId, bankAccount);
				if (cancelled || runId.current !== current) {
					return;
				}
				setMessages(normalizeHbciMessages(payload));
			} catch (err) {
				if (!cancelled && runId.current === current) {
					setError(err instanceof Error ? err.message : String(err));
				}
			}
		};

		void poll();
		const timer = window.setInterval(() => { void poll(); }, 1000);

		void (async () => {
			try {
				const xml = await actionRef.current();
				if (cancelled || runId.current !== current) {
					return;
				}
				setResultXml(xml);
				const outcome = classifyResult(xml);
				if (outcome === "sca") {
					setStatus("Freigabe erforderlich. Bitte photoTAN/QR prüfen, TAN eingeben und ggf. erneut senden.");
					setError("Die Bank verlangt eine Freigabe (starke Kundenauthentifizierung).");
				} else if (outcome === "failed") {
					setStatus("Bankaktion mit Fehler beendet.");
					setError("Die Bankaktion konnte nicht ausgeführt werden.");
				} else {
					setStatus("Bankaktion abgeschlossen.");
					setError("");
				}
				finishedRef.current?.(outcome, xml);
			} catch (err) {
				if (!cancelled && runId.current === current) {
					setStatus("Bankaktion fehlgeschlagen.");
					setError(err instanceof Error ? err.message : String(err));
					finishedRef.current?.("failed", "");
				}
			} finally {
				if (!cancelled && runId.current === current) {
					setBusy(false);
					window.clearInterval(timer);
					void poll();
				}
			}
		})();

		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [open, tenantId, bankAccount, bankLabel]);

	const dismiss = () => {
		runId.current += 1;
		busyRef.current = false;
		dialog.current?.close();
	};

	const submitTan = async (tan: string) => {
		setError("");
		setStatus("TAN wird an die Bank übermittelt…");
		await api.submitHbciTan(tenantId, bankAccount, tan);
		setStatus("TAN gesendet. Warte auf Fortsetzung…");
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
			<h2>{title}</h2>
			<p className="sca-account">Konto {bankLabel || bankAccount}</p>
			<p className="sca-hint">
				{hint || "Bei photoTAN, QR-TAN oder chipTAN erscheint die Challenge hier. Danach TAN eingeben."}
			</p>
			<ScaChallengePanel
				messages={messages}
				busy={busy}
				status={status}
				error={error}
				onSubmitTan={submitTan}
			/>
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

export default FinTsScaDialog;
