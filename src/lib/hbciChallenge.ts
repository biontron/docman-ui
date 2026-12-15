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

export type HbciPollMessage = {
	nr: number;
	timestamp: string;
	type?: string;
	text: string;
	challenge?: ParsedHbciChallenge | null;
};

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
		messages.push({
			nr: Number(row.nr) || index + 1,
			timestamp: String(row.timestamp || ""),
			type: String(challenge?.type || row.type || (text.indexOf("<Challenge") >= 0 ? "challenge" : "text")),
			text,
			challenge,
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
