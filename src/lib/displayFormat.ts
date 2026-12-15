export type DateStyle = "iso" | "de" | "us";

export const FORMAT_HINT = "Der eingetragene Wert hat nicht das erwartete Format.";

export function normalizeDateStyle(value: string | undefined | null): DateStyle | undefined {
	const raw = (value || "").trim().toLowerCase();
	if (raw === "iso" || raw === "yyyy-mm-dd" || raw === "jjjj-mm-tt") {
		return "iso";
	}
	if (raw === "de" || raw === "dd.mm.yyyy" || raw === "tt.mm.jjjj" || raw === "de-de") {
		return "de";
	}
	if (raw === "us" || raw === "mm/dd/yyyy" || raw === "mm/tt/jjjj" || raw === "en-us") {
		return "us";
	}
	return undefined;
}

export function datePlaceholder(style: DateStyle): string {
	if (style === "iso") {
		return "JJJJ-MM-TT";
	}
	if (style === "us") {
		return "MM/TT/JJJJ";
	}
	return "TT.MM.JJJJ";
}

function validYmd(year: number, month: number, day: number): boolean {
	if (month < 1 || month > 12 || day < 1 || year < 1000) {
		return false;
	}
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function pad(value: number, size = 2): string {
	return String(value).padStart(size, "0");
}

/** Parses the tenant date format into canonical YYYY-MM-DD. Empty text yields "". Invalid text yields null. */
export function parseDisplayDate(text: string, style: DateStyle): string | null {
	const value = text.trim();
	if (!value) {
		return "";
	}
	let year = 0;
	let month = 0;
	let day = 0;
	if (style === "iso") {
		const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
		if (!match) {
			return null;
		}
		year = Number(match[1]);
		month = Number(match[2]);
		day = Number(match[3]);
	} else if (style === "us") {
		const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
		if (!match) {
			return null;
		}
		month = Number(match[1]);
		day = Number(match[2]);
		year = Number(match[3]);
	} else {
		const match = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
		if (!match) {
			return null;
		}
		day = Number(match[1]);
		month = Number(match[2]);
		year = Number(match[3]);
	}
	if (!validYmd(year, month, day)) {
		return null;
	}
	return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Formats a canonical ISO date (or datetime prefix) in the tenant style. The time part is not appended. */
export function formatIsoDate(value: string, style: DateStyle): string {
	const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
	if (!match) {
		return value;
	}
	const [, year, month, day] = match;
	if (style === "iso") {
		return `${year}-${month}-${day}`;
	}
	if (style === "us") {
		return `${month}/${day}/${year}`;
	}
	return `${day}.${month}.${year}`;
}

export function formatIsoStamp(value: string, style: DateStyle): string {
	const date = formatIsoDate(value, style);
	const time = value.match(/T(\d{2}:\d{2})/);
	if (!time || date === value) {
		return date;
	}
	return `${date} ${time[1]}`;
}

export function formatJsDate(date: Date, style: DateStyle): string {
	if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
		return "";
	}
	const utcMidnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
	const year = utcMidnight ? date.getUTCFullYear() : date.getFullYear();
	const month = (utcMidnight ? date.getUTCMonth() : date.getMonth()) + 1;
	const day = utcMidnight ? date.getUTCDate() : date.getDate();
	return formatIsoDate(`${pad(year, 4)}-${pad(month)}-${pad(day)}`, style);
}

const TYPING_BODY = /^(?:\d{1,3}(?:\.\d{3})*|\d+)?(?:,\d{0,2})?$/;
const COMMIT_BODY = /^(?:\d{1,3}(?:\.\d{3})*|\d+)(?:,\d{0,2})?$/;
const NEGATIVE_SUFFIX = " (-)";

function amountParts(text: string): { negative: boolean; body: string; pending: boolean } | null {
	const value = text.replace(/\s+/g, " ").trim();
	if (!value) {
		return { negative: false, body: "", pending: false };
	}
	const space = value.indexOf(" ");
	if (space >= 0) {
		const body = value.slice(0, space);
		const rest = value.slice(space);
		if (rest !== NEGATIVE_SUFFIX && !NEGATIVE_SUFFIX.startsWith(rest)) {
			return null;
		}
		return { negative: true, body, pending: rest !== NEGATIVE_SUFFIX };
	}
	if (value.startsWith("-")) {
		return { negative: true, body: value.slice(1).trim(), pending: false };
	}
	if (value.endsWith("-")) {
		return { negative: true, body: value.slice(0, -1).trim(), pending: false };
	}
	return { negative: false, body: value, pending: false };
}

/** True while the user is still typing the trailing ` (-)` of a negative amount. */
export function isPendingNegativeAmount(text: string): boolean {
	const parts = amountParts(text);
	return Boolean(parts?.pending && TYPING_BODY.test(parts.body));
}

/** True while the text can still become an amount, for example `123` or `1.233,3`. */
export function isTypingAmount(text: string): boolean {
	const parts = amountParts(text);
	if (!parts || parts.pending) {
		return false;
	}
	return TYPING_BODY.test(parts.body);
}

/**
 * Parses `123`, `1.233,3`, `1.234,99` or `1.234,99 (-)` into canonical `-1234.99` / `1234.99`.
 * A leading or trailing minus is the same sign as `(-)`. Empty text yields "". Invalid text yields null.
 */
export function parseDisplayAmount(text: string): string | null {
	const value = text.trim();
	if (!value) {
		return "";
	}
	const parts = amountParts(text);
	if (!parts || parts.pending || !COMMIT_BODY.test(parts.body)) {
		return null;
	}
	const number = Number(parts.body.replace(/\./g, "").replace(",", "."));
	if (!Number.isFinite(number)) {
		return null;
	}
	const signed = parts.negative && number !== 0 ? -number : number;
	return signed.toFixed(2);
}

/** Formats a canonical number (`-1234.5` or a JS number) as `1.234,50` or `1.234,50 (-)`. */
export function formatAmount(value: string | number | null | undefined): string {
	if (value === null || value === undefined) {
		return "";
	}
	const raw = typeof value === "number" ? (Number.isFinite(value) ? value.toFixed(2) : "") : String(value).trim();
	if (!raw) {
		return "";
	}
	if (!/^-?\d+(\.\d+)?$/.test(raw)) {
		return typeof value === "number" ? "" : String(value);
	}
	const negative = raw.startsWith("-");
	const absolute = Math.abs(Number(raw));
	if (!Number.isFinite(absolute)) {
		return String(value);
	}
	const [whole, fraction] = absolute.toFixed(2).split(".");
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	const text = `${grouped},${fraction}`;
	if (negative && absolute !== 0) {
		return `${text}${NEGATIVE_SUFFIX}`;
	}
	return text;
}

export const CURRENCY_CHOICES = [
	{ unit: "EUR", mark: "€" },
	{ unit: "CHF", mark: "CHF" },
	{ unit: "USD", mark: "$" },
	{ unit: "GBP", mark: "£" },
];

export function currencyChoice(unitOrMark: string): { unit: string; mark: string } | undefined {
	const raw = (unitOrMark || "").trim();
	if (!raw) {
		return undefined;
	}
	const mark = currencyMark(raw, raw);
	return CURRENCY_CHOICES.find((item) => item.unit === raw.toUpperCase() || item.mark === mark);
}

export function currencyMark(unit: string | undefined | null, fallback = "€"): string {
	const raw = (unit || "").trim();
	if (!raw) {
		return fallback || "€";
	}
	const upper = raw.toUpperCase();
	if (upper === "EUR" || raw === "€") {
		return "€";
	}
	if (upper === "USD" || raw === "$" || raw === "US$") {
		return "$";
	}
	if (upper === "GBP" || raw === "£") {
		return "£";
	}
	if (upper === "CHF") {
		return "CHF";
	}
	return raw;
}

/**
 * Anzeigeformat für Geldbeträge: `1.234,50` bzw. `-1.234,50` (ohne Währungssymbol).
 * `unit`/`fallback` bleiben in der Signatur für Aufrufer, werden aber nicht ausgegeben.
 */
export function formatMoney(value: string | number | null | undefined, _unit?: string | null, _fallback = "€"): string {
	if (value === null || value === undefined) {
		return "";
	}
	if (typeof value === "string" && value.trim() === "") {
		return "";
	}
	if (typeof value === "string" && !/^-?\d+(\.\d+)?$/.test(value.trim())) {
		return value;
	}
	if (typeof value === "number" && !Number.isFinite(value)) {
		return "";
	}
	const raw = typeof value === "number" ? value.toFixed(2) : String(value).trim();
	const negative = raw.startsWith("-");
	const absolute = Math.abs(Number(raw));
	if (!Number.isFinite(absolute)) {
		return typeof value === "number" ? "" : String(value);
	}
	const [whole, fraction] = absolute.toFixed(2).split(".");
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
	const text = `${grouped},${fraction}`;
	return negative && absolute !== 0 ? `-${text}` : text;
}
