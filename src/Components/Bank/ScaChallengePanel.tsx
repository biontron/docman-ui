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
	HbciPollMessage,
	ParsedHbciChallenge,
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

function ChallengeBlock({ message, showMedia }: { message: HbciPollMessage; showMedia: boolean }) {
	const challenge = message.challenge;
	if (!challenge) {
		return (
			<div className="tan-block">
				{message.timestamp ? <div className="hbci-ts">{message.timestamp}</div> : null}
				<pre className="hbci-plain">{message.text || "(leer)"}</pre>
			</div>
		);
	}
	return (
		<div className="tan-block">
			{message.timestamp ? <div className="hbci-ts">{message.timestamp}</div> : null}
			<strong>{challengeLabel(challenge.type)}</strong>
			{challenge.type === "decoupled" ? (
				<p className="tan-instruction">
					Bitte in der Bank-App freigeben. Die App zeigt oft nur „Freigeben?“, ohne den Vorgang. Danach hier auf „In der App freigegeben“ klicken.
				</p>
			) : challenge.text ? (
				<p className="tan-instruction">{challenge.text}</p>
			) : null}
			{showMedia ? <ChallengeMedia challenge={challenge} /> : null}
			{challenge.hhduc ? <div className="tan-hhduc">HHD: {challenge.hhduc}</div> : null}
		</div>
	);
}

type Props = {
	messages: HbciPollMessage[];
	busy: boolean;
	status: string;
	error: string;
	onSubmitTan: (tan: string) => Promise<void> | void;
};

const ScaChallengePanel: React.FC<Props> = ({ messages, busy, status, error, onSubmitTan }) => {
	const [tan, setTan] = useState("");
	const [sending, setSending] = useState(false);
	const latestChallengeIndex = useMemo(() => {
		for (let i = messages.length - 1; i >= 0; i -= 1) {
			if (messages[i].challenge) {
				return i;
			}
		}
		return -1;
	}, [messages]);
	const latestChallenge = latestChallengeIndex >= 0 ? messages[latestChallengeIndex].challenge || null : null;

	useEffect(() => {
		setTan("");
	}, [latestChallenge?.type, latestChallenge?.text, latestChallenge?.svgMarkup, latestChallenge?.fallbackBase64]);

	const lastText = messages.length > 0 ? (messages[messages.length - 1].text || "").trim() : "";
	const credentialsFirst = /^NEED_(PASSPHRASE_(LOAD|SAVE)|PT_PIN|USERID)/.test(lastText);
	const challengeStamp = latestChallengeIndex >= 0 ? Date.parse(messages[latestChallengeIndex].timestamp || "") : NaN;
	const challengeIsFresh = Number.isNaN(challengeStamp) || (Date.now() - challengeStamp) < 10 * 60 * 1000;
	const isDecoupled = latestChallenge?.type === "decoupled"
		|| messages.some((message) => message.type === "decoupled" || /NEED_PT_DECOUPLED/i.test(message.text || ""));
	// TAN-Feld erst, wenn die Bank die Challenge geschickt hat. Davor laufen Banking-ID und Passwort.
	const needsTanInput = Boolean(
		challengeIsFresh
		&& !credentialsFirst
		&& latestChallenge
		&& ["photo", "qr", "flicker", "text", "challenge"].includes(latestChallenge.type),
	);
	const showResponseForm = (isDecoupled && challengeIsFresh && !credentialsFirst) || needsTanInput;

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
		} finally {
			setSending(false);
		}
	};

	return (
		<div className="sca-panel">
			{status ? <p className="sca-status">{status}</p> : null}
			{error ? <p className="sca-error">{error}</p> : null}
			<div className="hbci-message-container" aria-live="polite">
				{messages.length === 0 ? (
					<p className="hbci-empty">{busy ? "Warte auf HBCI+/FinTS-Meldungen…" : "Aktuell keine neuen HBCI+/FinTS-Nachrichten"}</p>
				) : (
					messages.map((message, index) => (
						<ChallengeBlock
							key={`${message.nr}-${message.timestamp}`}
							message={message}
							showMedia={index === latestChallengeIndex}
						/>
					))
				)}
			</div>
			{credentialsFirst ? (
				<p className="sca-hint">Zuerst Banking-ID und Passwort aus den gespeicherten Kontodaten. Die Photo-TAN erscheint hier, sobald die Bank sie anfordert.</p>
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
		</div>
	);
};

export default ScaChallengePanel;
