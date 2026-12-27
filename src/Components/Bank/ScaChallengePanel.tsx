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

import React, { useEffect, useMemo, useState } from "react";
import {
	challengeLabel,
	deriveHbciProgress,
	HbciPollMessage,
	ParsedHbciChallenge,
	stepLabel,
	summarizeFinTsResult,
} from "../../lib/hbciChallenge";

function ChallengeMedia({ challenge }: { challenge: ParsedHbciChallenge }) {
	const colorImage = (challenge.type === "photo" || challenge.type === "qr") && challenge.fallbackBase64;
	if (colorImage) {
		return (
			<div className={`tan-challenge tan-challenge-${challenge.type}`}>
				<img
					alt={challengeLabel(challenge.type)}
					src={`data:${challenge.fallbackMime};base64,${challenge.fallbackBase64}`}
				/>
			</div>
		);
	}
	if (challenge.svgMarkup) {
		return (
			<div
				className={`tan-challenge tan-challenge-${challenge.type}`}
				dangerouslySetInnerHTML={{ __html: challenge.svgMarkup }}
			/>
		);
	}
	if (challenge.fallbackBase64) {
		return (
			<div className={`tan-challenge tan-challenge-${challenge.type}`}>
				<img
					alt={challengeLabel(challenge.type)}
					src={`data:${challenge.fallbackMime};base64,${challenge.fallbackBase64}`}
				/>
			</div>
		);
	}
	return null;
}

function challengeKey(message: HbciPollMessage | undefined): string {
	if (!message?.challenge) {
		return "";
	}
	return `${message.timestamp}|${message.challenge.type}|${message.challenge.text}|${message.challenge.svgMarkup}|${message.challenge.fallbackBase64}`;
}

function stateLabel(state: string): string {
	switch (state) {
		case "laeuft":
			return "läuft";
		case "erledigt":
			return "erledigt";
		case "fehlgeschlagen":
			return "fehlgeschlagen";
		default:
			return "wartend";
	}
}

type Props = {
	messages: HbciPollMessage[];
	busy: boolean;
	error: string;
	resultXml?: string;
	resultText?: string;
	paypal?: boolean;
	onSubmitTan: (tan: string) => Promise<void> | void;
};

const ScaChallengePanel: React.FC<Props> = ({
	messages,
	busy,
	error,
	resultXml,
	resultText,
	paypal,
	onSubmitTan,
}) => {
	const [tan, setTan] = useState("");
	const [sending, setSending] = useState(false);
	const [answeredKey, setAnsweredKey] = useState("");
	const latestChallengeIndex = useMemo(() => {
		for (let i = messages.length - 1; i >= 0; i -= 1) {
			if (messages[i].challenge) {
				return i;
			}
		}
		return -1;
	}, [messages]);
	const latestChallengeMessage = latestChallengeIndex >= 0 ? messages[latestChallengeIndex] : undefined;
	const latestChallenge = latestChallengeMessage?.challenge || null;
	const openKey = challengeKey(latestChallengeMessage);
	const finishedXml = !busy && resultXml && !/<started\b/i.test(resultXml) && !/state="running"/i.test(resultXml)
		? resultXml
		: "";
	const summary = finishedXml ? summarizeFinTsResult(finishedXml, Boolean(paypal)) : null;
	const panelError = error || (summary && !summary.ok ? summary.text : "");
	const panelResult = resultText || (summary?.ok ? summary.text : "");
	const progress = useMemo(
		() => deriveHbciProgress(messages, { busy, error: panelError, resultText: panelResult, paypal }),
		[messages, busy, panelError, panelResult, paypal],
	);
	const technical = messages.filter((message) => !message.step);

	useEffect(() => {
		setTan("");
	}, [openKey]);

	const challengeStamp = latestChallengeIndex >= 0 ? Date.parse(messages[latestChallengeIndex].timestamp || "") : NaN;
	const challengeIsFresh = Number.isNaN(challengeStamp) || (Date.now() - challengeStamp) < 10 * 60 * 1000;
	const isDecoupled = latestChallenge?.type === "decoupled"
		|| messages.some((message) => message.type === "decoupled" || /NEED_PT_DECOUPLED/i.test(message.text || ""));
	const freigabeDone = progress.steps.some((item) => item.name === "freigabe" && item.state === "erledigt");
	const dialogClosing = progress.steps.some((item) => item.name === "ende" && (item.state === "laeuft" || item.state === "erledigt"));
	const tanSubmitted = Boolean(openKey && openKey === answeredKey);
	const freigabeFailed = progress.steps.some((item) => item.name === "freigabe" && item.state === "fehlgeschlagen");
	const challengeOpen = Boolean(
		!paypal
		&& challengeIsFresh
		&& latestChallenge
		&& openKey
		&& !tanSubmitted
		&& !freigabeDone
		&& !freigabeFailed
		&& !dialogClosing
		&& !panelError
		&& !panelResult,
	);
	const showChallenge = challengeOpen;
	const needsTanInput = Boolean(
		challengeOpen
		&& latestChallenge
		&& ["photo", "qr", "flicker", "text", "challenge"].includes(latestChallenge.type),
	);
	const showResponseForm = (isDecoupled && challengeOpen) || needsTanInput;
	const waitingForBank = Boolean(tanSubmitted && busy && !freigabeFailed && !dialogClosing && !panelResult);
	const waitingForChallenge = Boolean(
		!paypal
		&& busy
		&& !latestChallenge
		&& !waitingForBank
		&& !freigabeDone
		&& !freigabeFailed
		&& !dialogClosing
		&& !panelError
		&& !panelResult
		&& progress.steps.some((item) => item.name === "freigabe" && item.state === "laeuft"),
	);
	const secondChallenge = latestChallengeIndex >= 0
		&& messages.slice(0, latestChallengeIndex).some((message) => Boolean(message.challenge));

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (sending) {
			return;
		}
		if (!isDecoupled && !tan.trim()) {
			return;
		}
		setSending(true);
		try {
			await onSubmitTan(isDecoupled ? (tan.trim() || "OK") : tan.trim());
			setTan("");
			setAnsweredKey(openKey);
		} finally {
			setSending(false);
		}
	};

	return (
		<div className="sca-panel">
			<p className={panelError ? "sca-current sca-error" : "sca-current"}>{progress.current}</p>
			<ol className="sca-steps">
				{progress.steps.map((item) => (
					<li key={item.name} className={`sca-step sca-step-${item.state}`}>
						<strong>{stepLabel(item.name)} · {stateLabel(item.state)}</strong>
						<span>{item.text}</span>
					</li>
				))}
			</ol>
			{showChallenge && latestChallenge ? (
				<div className="tan-block">
					<strong>{challengeLabel(latestChallenge.type)}</strong>
					{secondChallenge ? (
						<p className="tan-instruction">Die Bank verlangt die Freigabe für den Umsatzabruf.</p>
					) : null}
					{latestChallenge.type === "decoupled" ? (
						<p className="tan-instruction">
							Bitte in der Bank-App freigeben. Die App zeigt oft nur „Freigeben?“, ohne den Vorgang. Danach hier auf „In der App freigegeben“ klicken.
						</p>
					) : latestChallenge.text ? (
						<p className="tan-instruction">{latestChallenge.text}</p>
					) : null}
					<ChallengeMedia challenge={latestChallenge} />
					{latestChallenge.hhduc ? <div className="tan-hhduc">HHD: {latestChallenge.hhduc}</div> : null}
				</div>
			) : waitingForBank ? (
				<p className="tan-instruction">Die TAN ist gesendet. Die Bank prüft die Freigabe.</p>
			) : waitingForChallenge ? (
				<p className="tan-instruction">Die Bank hat die Freigabe verlangt. Grafik und Eingabefeld erscheinen, sobald die Challenge angekommen ist.</p>
			) : null}
			{showResponseForm ? (
				<form className="sca-tan-form" onSubmit={(event) => { void submit(event); }}>
					{isDecoupled ? (
						<p className="sca-hint">
							Nach der Freigabe in der Bank-App hier bestätigen. Der Klick setzt den Abruf fort.
						</p>
					) : (
						<label>
							{latestChallenge ? `${challengeLabel(latestChallenge.type)} eingeben` : "TAN"}
							<input
								type="text"
								name="tan"
								autoComplete="off"
								autoCapitalize="off"
								autoCorrect="off"
								spellCheck={false}
								inputMode="text"
								value={tan}
								onChange={(event) => setTan(event.target.value)}
								disabled={sending}
								placeholder={latestChallenge?.type === "photo" ? "Photo-TAN aus der App" : "TAN"}
							/>
						</label>
					)}
					<div className="move-dialog-actions">
						<button type="submit" disabled={sending || (!isDecoupled && !tan.trim())}>
							{sending ? "Sende…" : isDecoupled ? "In der App freigegeben" : "TAN senden"}
						</button>
					</div>
				</form>
			) : null}
			{technical.length > 0 || resultXml ? (
				<details className="sca-result">
					<summary>Technische Details</summary>
					{technical.length > 0 ? (
						<div className="hbci-message-container">
							{technical.map((message) => (
								<div className="tan-block" key={`${message.nr}-${message.timestamp}`}>
									{message.timestamp ? <div className="hbci-ts">{message.timestamp}</div> : null}
									<pre className="hbci-plain">{message.text || "(leer)"}</pre>
								</div>
							))}
						</div>
					) : null}
					{resultXml ? <pre>{resultXml}</pre> : null}
				</details>
			) : null}
		</div>
	);
};

export default ScaChallengePanel;
