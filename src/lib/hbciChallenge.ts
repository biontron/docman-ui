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

export type HbciChallengeType = "photo" | "qr" | "flicker" | "text" | "challenge" | "decoupled";

export type ParsedHbciChallenge = {
	type: HbciChallengeType;
	text: string;
	hhduc: string;
	svgMarkup: string;
	fallbackMime: string;
	fallbackBase64: string;
};

export type HbciStepState = "wartend" | "laeuft" | "erledigt" | "fehlgeschlagen";

export type ParsedHbciStep = {
	name: string;
	state: HbciStepState;
	text: string;
};

export type HbciPollMessage = {
	nr: number;
	timestamp: string;
	type?: string;
	text: string;
	challenge?: ParsedHbciChallenge | null;
	step?: ParsedHbciStep | null;
};

const STEP_STATES: HbciStepState[] = ["wartend", "laeuft", "erledigt", "fehlgeschlagen"];

export function parseHbciStep(raw: string): ParsedHbciStep | null {
	if (!raw || raw.indexOf("<Step") < 0) {
		return null;
	}
	try {
		const doc = new DOMParser().parseFromString(raw, "application/xml");
		const step = doc.getElementsByTagName("Step")[0];
		if (!step) {
			return null;
		}
		const stateRaw = (step.getAttribute("state") || "laeuft").toLowerCase();
		const state = (STEP_STATES.includes(stateRaw as HbciStepState) ? stateRaw : "laeuft") as HbciStepState;
		return {
			name: step.getAttribute("name") || "schritt",
			state,
			text: (step.textContent || "").trim(),
		};
	} catch {
		return null;
	}
}

export type HbciProgress = {
	current: string;
	steps: ParsedHbciStep[];
};

function step(name: string, state: HbciStepState, text: string): ParsedHbciStep {
	return { name, state, text };
}

function messageBlob(messages: HbciPollMessage[]): string {
	return messages.map((message) => message.text || "").join("\n");
}

function challengeCount(messages: HbciPollMessage[]): number {
	return messages.filter((message) => Boolean(message.challenge)).length;
}

function lastChallengeIndex(messages: HbciPollMessage[]): number {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		if (messages[i].challenge) {
			return i;
		}
	}
	return -1;
}

function lastTanIndex(messages: HbciPollMessage[]): number {
	for (let i = messages.length - 1; i >= 0; i -= 1) {
		if (/PT_PHOTOTAN\s*=|PT_QRTAN\s*=|PT_TAN\s*=|Freigabe ist angenommen/i.test(messages[i].text || "")) {
			return i;
		}
	}
	return -1;
}

function loginStarted(blob: string): boolean {
	return /PASSPORT |HOST = |NEED_PT_PIN|PT_PIN|NEED_USERID|PASSPHRASE_|Anzahl Konten/i.test(blob);
}

function waitingForStore(blob: string): boolean {
	return /Schlüsseldatei ist noch im Dialog|anderes Konto wird noch per FinTS/i.test(blob);
}

function dialogClosing(blob: string): boolean {
	return /Dialog wird geschlossen|Dialog ist geschlossen|Internetverbindung jetzt beenden/i.test(blob);
}

function markFailed(stepItem: ParsedHbciStep | null): ParsedHbciStep | null {
	return stepItem && stepItem.state === "laeuft"
		? { ...stepItem, state: "fehlgeschlagen" }
		: stepItem;
}

/** Eine Schrittliste aus Java-Schritten oder, falls die fehlen, aus den Callback-Zeilen. */
export function deriveHbciProgress(
	messages: HbciPollMessage[],
	opts: { busy: boolean; error?: string; resultText?: string; paypal?: boolean },
): HbciProgress {
	if (opts.paypal) {
		const failed = Boolean(opts.error);
		const done = Boolean(opts.resultText) && !opts.busy;
		const paypalState: HbciStepState = failed ? "fehlgeschlagen" : done ? "erledigt" : "laeuft";
		const resultState: HbciStepState = failed ? "fehlgeschlagen" : done ? "erledigt" : "wartend";
		const steps = [
			step("paypal", paypalState, failed
				? "Der PayPal-Abruf ist fehlgeschlagen."
				: done
					? "PayPal-Umsätze sind abgerufen."
					: "PayPal-Umsätze werden abgerufen."),
			step("ergebnis", resultState, opts.error || opts.resultText || "Das Ergebnis steht noch aus."),
		];
		return {
			current: opts.error || opts.resultText || "PayPal-Umsätze werden abgerufen.",
			steps,
		};
	}

	const javaSteps = new Map<string, ParsedHbciStep>();
	messages.forEach((message) => {
		if (message.step) {
			javaSteps.set(message.step.name, message.step);
		}
	});

	const blob = messageBlob(messages);
	const challenges = challengeCount(messages);
	const lastChallenge = lastChallengeIndex(messages);
	const lastTan = lastTanIndex(messages);
	const challengeOpen = lastChallenge >= 0 && lastChallenge > lastTan;
	const failed = Boolean(opts.error);
	const finished = Boolean(opts.resultText) && !opts.busy && !failed;

	let warten = javaSteps.get("warten") || (waitingForStore(blob)
		? step("warten", "laeuft", "Ein anderes Konto derselben Schlüsseldatei ist noch im Dialog.")
		: null);
	const waitingNow = Boolean(warten && warten.state === "laeuft" && !loginStarted(blob));
	let anmeldung = javaSteps.get("anmeldung") || step(
		"anmeldung",
		waitingNow ? "wartend" : (loginStarted(blob) || opts.busy ? "laeuft" : "wartend"),
		"Banking-ID und Passwort werden aus den Kontodaten verwendet.",
	);
	let freigabe = javaSteps.get("freigabe") || step(
		"freigabe",
		"wartend",
		"Photo-TAN, chipTAN oder Bank-App, sobald die Bank die Challenge schickt.",
	);
	let umsaetze = javaSteps.get("umsaetze") || step(
		"umsaetze",
		"wartend",
		"Die Umsätze werden geladen, sobald Anmeldung und Freigabe stehen.",
	);
	let ende = javaSteps.get("ende") || step("ende", "wartend", "Der Dialog wird geschlossen.");
	let ergebnis = javaSteps.get("ergebnis") || step("ergebnis", "wartend", "Das Ergebnis steht noch aus.");

	if (warten && loginStarted(blob) && warten.state === "laeuft") {
		warten = step("warten", "erledigt", "Die Schlüsseldatei ist frei. Die Anmeldung beginnt.");
	}
	if (!waitingNow && (loginStarted(blob) || opts.busy) && anmeldung.state === "wartend") {
		anmeldung = step("anmeldung", "laeuft", "Banking-ID und Passwort werden aus den Kontodaten verwendet.");
	}
	if (challenges > 0 || /Anzahl Konten|Die Anmeldung bei der Bank ist abgeschlossen/i.test(blob)) {
		if (anmeldung.state !== "fehlgeschlagen") {
			anmeldung = step("anmeldung", "erledigt", "Die Anmeldung bei der Bank ist abgeschlossen.");
		}
	}
	if (challenges > 0 && freigabe.state !== "fehlgeschlagen") {
		freigabe = step(
			"freigabe",
			challengeOpen ? "laeuft" : (lastTan >= 0 ? "erledigt" : freigabe.state),
			challenges > 1
				? "Die Bank verlangt die Freigabe für den Umsatzabruf."
				: challengeOpen
					? "Photo-TAN, chipTAN oder Bank-App. Die Challenge steht unten."
					: "Die Freigabe ist angenommen.",
		);
	} else if (challenges === 0 && freigabe.state === "laeuft" && lastTan < 0) {
		freigabe = step(
			"freigabe",
			"laeuft",
			"Die Bank verlangt die Freigabe. Die Challenge ist noch nicht angekommen.",
		);
	}
	if ((challengeOpen || (challenges === 0 && freigabe.state === "laeuft" && lastTan < 0)) && umsaetze.state === "laeuft") {
		umsaetze = step(
			"umsaetze",
			"wartend",
			"Die Bank hält die Umsätze zurück, bis die Photo-TAN oder App-Freigabe da ist.",
		);
	} else if (lastTan >= 0 && !challengeOpen && umsaetze.state === "wartend") {
		umsaetze = step("umsaetze", "laeuft", "Die Umsätze werden geladen.");
	} else if (/Umsätze vom |Umsätze sind geladen|Dialoghinweis, Umsätze/i.test(blob) && !challengeOpen && umsaetze.state === "wartend") {
		umsaetze = step("umsaetze", "laeuft", "Die Umsätze werden geladen.");
	}
	if (dialogClosing(blob)) {
		if (umsaetze.state !== "fehlgeschlagen") {
			umsaetze = step("umsaetze", "erledigt", "Die Umsätze sind geladen.");
		}
		if (ende.state === "wartend") {
			ende = step("ende", "laeuft", "Der Dialog wird geschlossen.");
		}
	}

	if (finished) {
		if (warten) {
			warten = { ...warten, state: "erledigt" };
		}
		anmeldung = { ...anmeldung, state: "erledigt" };
		freigabe = freigabe.state === "wartend"
			? step("freigabe", "erledigt", "Die Bank hat keine Freigabe verlangt.")
			: { ...freigabe, state: "erledigt" };
		umsaetze = { ...umsaetze, state: "erledigt", text: "Die Umsätze sind geladen." };
		ende = { ...ende, state: "erledigt", text: "Der Dialog ist geschlossen." };
		ergebnis = step("ergebnis", "erledigt", opts.resultText || "Abruf abgeschlossen.");
	} else if (failed) {
		warten = markFailed(warten);
		anmeldung = markFailed(anmeldung) || anmeldung;
		freigabe = markFailed(freigabe) || freigabe;
		umsaetze = markFailed(umsaetze) || umsaetze;
		ende = markFailed(ende) || ende;
		ergebnis = step("ergebnis", "fehlgeschlagen", opts.error || "Der Abruf ist fehlgeschlagen.");
	}

	const steps = [warten, anmeldung, freigabe, umsaetze, ende, ergebnis].filter((item): item is ParsedHbciStep => Boolean(item));
	const active = steps.find((item) => item.state === "laeuft") || steps.find((item) => item.state === "fehlgeschlagen") || steps[steps.length - 1];
	return {
		current: opts.error || (finished ? (opts.resultText || active.text) : active.text),
		steps,
	};
}

export function stepLabel(name: string): string {
	switch (name) {
		case "anmeldung":
			return "Anmeldung";
		case "warten":
			return "Warten";
		case "freigabe":
			return "Freigabe";
		case "umsaetze":
			return "Umsätze";
		case "ende":
			return "Ende";
		case "ergebnis":
			return "Ergebnis";
		case "paypal":
			return "PayPal";
		default:
			return name;
	}
}

const HINT_CODES = ["3076", "0020", "0940", "3060"];

export function summarizeFinTsResult(xml: string, paypal = false): { ok: boolean; text: string } {
	const decode = (value: string) => value
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, "\"")
		.replace(/&apos;/g, "'")
		.replace(/&amp;/g, "&");
	if (/SCA_REQUIRED/i.test(xml)) {
		return { ok: false, text: "Die Freigabe fehlt. Der Abruf wurde nicht abgeschlossen." };
	}
	const failed = /<error[\s>]/i.test(xml);
	if (!failed) {
		const imported = xml.match(/<summary\b[^>]*\bimported="(\d+)"/i);
		const retrieved = xml.match(/<summary\b[^>]*\bretrieved="(\d+)"/i);
		let count = 0;
		if (imported || retrieved) {
			count = Number((imported && imported[1]) || (retrieved && retrieved[1]) || 0);
		} else {
			const inserts = xml.match(/<insert\b/gi);
			const updates = xml.match(/<update\b/gi);
			const accountings = xml.match(/<Accounting\b/gi);
			count = (inserts ? inserts.length : 0) + (updates ? updates.length : 0);
			if (count === 0 && accountings) {
				count = accountings.length;
			}
		}
		if (paypal) {
			return { ok: true, text: `PayPal-Abruf abgeschlossen. ${count} Umsätze übernommen.` };
		}
		return { ok: true, text: `Abruf abgeschlossen. ${count} Umsätze übernommen.` };
	}
	const inner = (tag: string) => {
		const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
		if (!match) {
			return "";
		}
		return decode(match[1]).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
	};
	const raw = inner("bank-statement-text") || inner("Error") || inner("error") || xml;
	if (/TAN fehlt|Freigabe fehlt|keine Eingabe/i.test(raw)) {
		return { ok: false, text: "Die Freigabe fehlt. Es ist keine TAN angekommen." };
	}
	if (/\b0030\b/.test(raw) && /TAN fehlt|leere TAN|mindestens ein Zeichen/i.test(raw)) {
		return { ok: false, text: "Die Bank verlangt eine Freigabe. Die TAN ist nicht angekommen." };
	}
	const lines = raw.split(/(?=\b\d{4}:)/).map((line) => line.trim()).filter(Boolean);
	const errors = lines.filter((line) => {
		const code = (line.match(/^(\d{4}):/) || [])[1];
		return code ? !HINT_CODES.includes(code) && code !== "0010" : /fehler|fehlt|exception|abbruch/i.test(line);
	});
	const reason = (errors[errors.length - 1] || raw).replace(/\s+/g, " ").trim();
	const clipped = reason.length > 280 ? `${reason.slice(0, 280)}…` : reason;
	return {
		ok: false,
		text: clipped
			? `Der Abruf ist fehlgeschlagen. ${clipped}`
			: "Der Abruf ist fehlgeschlagen.",
	};
}

function local(node: Element | Document, name: string): Element | null {
	const direct = Array.from((node as Element).children || []).find((child) => child.localName === name);
	if (direct) {
		return direct;
	}
	return (node as Document | Element).getElementsByTagName(name)[0] || null;
}

export function parseHbciChallenge(raw: string): ParsedHbciChallenge | null {
	if (!raw || raw.indexOf("<Challenge") < 0) {
		return null;
	}
	try {
		const xml = raw.replace(/\]\]>\s*<\/svg>/gi, "");
		const doc = new DOMParser().parseFromString(xml, "application/xml");
		const challenge = local(doc, "Challenge");
		if (!challenge) {
			return null;
		}
		const typeAttr = (challenge.getAttribute("type") || "text").toLowerCase();
		const type = (["photo", "qr", "flicker", "text", "challenge", "decoupled"].includes(typeAttr)
			? typeAttr
			: "text") as HbciChallengeType;
		const text = local(challenge, "text")?.textContent || "";
		const hhduc = local(challenge, "hhduc")?.textContent || "";
		const svgNode = local(challenge, "svg");
		const svgMarkup = (svgNode?.textContent || "").trim();
		const fallback = local(challenge, "fallback");
		return {
			type,
			text,
			hhduc,
			svgMarkup: svgMarkup.indexOf("<svg") >= 0 ? svgMarkup : "",
			fallbackMime: fallback?.getAttribute("mediaType") || "image/png",
			fallbackBase64: (fallback?.textContent || "").trim(),
		};
	} catch {
		return null;
	}
}

/** eXist speichert text/plain-PUT als Base64. Klartext und Challenge-XML wiederherstellen. */
export function decodeHbciText(raw: string): string {
	const text = raw.replace(/^\uFEFF/, "");
	const trimmed = text.trim();
	if (!trimmed || trimmed.indexOf("<") >= 0 || /\s/.test(trimmed)) {
		return text;
	}
	const compact = trimmed.replace(/\s+/g, "");
	if (compact.length < 8 || compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
		return text;
	}
	try {
		const binary = atob(compact);
		const bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i += 1) {
			bytes[i] = binary.charCodeAt(i);
		}
		const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
		if (!decoded || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(decoded)) {
			return text;
		}
		if (decoded.indexOf("<") >= 0 || decoded.indexOf(" ") >= 0 || /^[A-Z][A-Z0-9_]{2,}/.test(decoded)) {
			return decoded;
		}
	} catch {
		return text;
	}
	return text;
}

export function normalizeHbciMessages(payload: unknown): HbciPollMessage[] {
	if (payload == null || payload === "") {
		return [];
	}
	const list = Array.isArray(payload) ? payload : [payload];
	const messages: HbciPollMessage[] = [];
	list.forEach((entry, index) => {
		if (entry == null || typeof entry !== "object") {
			return;
		}
		const row = entry as Record<string, unknown>;
		const text = decodeHbciText(String(row.text ?? row.challenge ?? ""));
		const challenge = parseHbciChallenge(text);
		const step = parseHbciStep(text);
		messages.push({
			nr: Number(row.nr) || index + 1,
			timestamp: String(row.timestamp || ""),
			type: String(step ? "step" : challenge?.type || row.type || (text.indexOf("<Challenge") >= 0 ? "challenge" : "text")),
			text,
			challenge,
			step,
		});
	});
	return messages;
}

export function challengeLabel(type: string): string {
	switch (type) {
		case "photo":
			return "Photo-TAN";
		case "qr":
			return "QR-TAN";
		case "flicker":
			return "chipTAN / Flicker";
		case "decoupled":
			return "App-Freigabe";
		case "challenge":
			return "TAN-Challenge";
		default:
			return "TAN";
	}
}
