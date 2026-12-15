/** Nur für die Jahres-Einstellung der Buchungskonten: Kontorahmen SKR04 und Nummernkreise A–Z. A = 70001–70099 bis Z = 72501–72599. */

export type Skr04Block = {
	letter: string;
	from: number;
	to: number;
	next: number | null;
};

export function skr04Letter(name: string): string {
	const raw = name.trim().charAt(0);
	if (!raw) {
		return "";
	}
	const folded = raw
		.replace(/[Ää]/g, "A")
		.replace(/[Öö]/g, "O")
		.replace(/[Üü]/g, "U")
		.replace(/ß/g, "S")
		.toUpperCase();
	return /^[A-Z]$/.test(folded) ? folded : "";
}

export function skr04Block(letter: string, used: number[]): Skr04Block | null {
	const index = letter.charCodeAt(0) - 65;
	if (index < 0 || index > 25) {
		return null;
	}
	const from = 70001 + index * 100;
	const to = from + 98;
	const taken = used.filter((kto) => kto >= from && kto <= to);
	const candidate = taken.length === 0 ? from : Math.max(...taken) + 1;
	return { letter, from, to, next: candidate <= to ? candidate : null };
}

export function skr04ForName(name: string, used: number[]): Skr04Block | null {
	const letter = skr04Letter(name);
	return letter ? skr04Block(letter, used) : null;
}
