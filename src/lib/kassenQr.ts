/** KassenSichV QR (V0;…;Kassenbeleg-V1;…). */

export type KassenQr = {
	raw: string;
	tseSerial: string;
	amount: number;
	date: string;
	txNr: string;
	sigCounter: string;
	start: string;
	end: string;
};

function money(part: string): number {
	const value = Number(String(part || "").replace(",", ".").replace(/[^\d.\-]/g, ""));
	return Number.isFinite(value) ? value : 0;
}

function dateFromIso(value: string): string {
	const match = String(value || "").match(/(\d{4}-\d{2}-\d{2})/);
	return match ? match[1] : "";
}

/** Parst einen KassenSichV-QR-Text. Wirft bei ungültigem Format. */
export function parseKassenQr(raw: string): KassenQr {
	const text = raw.trim();
	const parts = text.split(";");
	if (parts.length < 8 || !/^V\d+$/i.test(parts[0] || "") || !/Kassenbeleg/i.test(parts[2] || "")) {
		throw new Error("Kein KassenSichV-QR (erwartet V0;…;Kassenbeleg-V1;…).");
	}
	const process = parts[3] || "";
	const paymentChunk = process.split("^").pop() || "";
	const amount = paymentChunk
		.split("_")
		.map((token) => {
			const colon = token.lastIndexOf(":");
			return colon >= 0 ? money(token.slice(colon + 1)) : money(token);
		})
		.reduce((sum, value) => sum + value, 0);
	const end = parts[7] || "";
	const date = dateFromIso(end) || dateFromIso(parts[6] || "");
	if (!(amount > 0) || !date) {
		throw new Error("Betrag oder Datum im QR nicht lesbar.");
	}
	return {
		raw: text,
		tseSerial: (parts[1] || "").trim(),
		amount: Math.round(amount * 100) / 100,
		date,
		txNr: (parts[4] || "").trim(),
		sigCounter: (parts[5] || "").trim(),
		start: (parts[6] || "").trim(),
		end,
	};
}

export function findContactIdByTse(contactsXml: string, tseSerial: string): string {
	const needle = tseSerial.trim().toLowerCase();
	if (!needle || !contactsXml) {
		return "";
	}
	const doc = new DOMParser().parseFromString(contactsXml, "application/xml");
	for (const contact of Array.from(doc.getElementsByTagName("Contact"))) {
		const hints = Array.from(contact.getElementsByTagName("Hint"));
		const hit = hints.some((hint) => {
			const key = (hint.getAttribute("key") || "").toLowerCase();
			const value = (hint.getAttribute("value") || hint.textContent || "").trim().toLowerCase();
			return key === "tse" && value === needle;
		});
		if (hit) {
			return contact.getAttribute("id") || "";
		}
	}
	return "";
}

export function ensureTseHint(contactXml: string, tseSerial: string): string {
	const serial = tseSerial.trim();
	if (!serial) {
		return contactXml;
	}
	const doc = new DOMParser().parseFromString(contactXml, "application/xml");
	const contact = doc.documentElement;
	if (!contact || contact.localName !== "Contact") {
		return contactXml;
	}
	let hints = Array.from(contact.children).find((node) => node.localName === "FieldHints");
	if (!hints) {
		hints = doc.createElement("FieldHints");
		contact.appendChild(hints);
	}
	const existing = Array.from(hints.getElementsByTagName("Hint")).find((hint) => (hint.getAttribute("key") || "").toLowerCase() === "tse");
	if (existing) {
		existing.setAttribute("value", serial);
		existing.textContent = "";
	} else {
		const hint = doc.createElement("Hint");
		hint.setAttribute("key", "tse");
		hint.setAttribute("value", serial);
		hints.appendChild(hint);
	}
	return new XMLSerializer().serializeToString(contact);
}
