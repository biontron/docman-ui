export type IntervalRule = {
	name: string;
	interval: string;
	min: number;
	max: number;
	validFrom: string;
	validTill: string;
};

export type IntervalParty = {
	id: string;
	kto: number;
	name: string;
	classes: string;
	ibans: string[];
	creditorIds: string[];
	rules: IntervalRule[];
};

export type BankMovement = {
	id: string;
	date: string;
	amount: number;
	iban: string;
	creditor?: string;
	recipient: string;
	isStorno?: boolean;
	bankId?: string;
	currency?: string;
};

export type MovementMark = {
	mark: "match" | "breach";
	reason: { de: string; en: string };
};

export type IntervalFinding = {
	id: string;
	kind: "anomalie" | "alert";
	when: string;
	text: { de: string; en: string };
	accountId?: string;
	section?: "accounts/payable" | "accounts/receivable";
	bankId?: string;
};

export type BankFetchState = {
	kto: string;
	hasOnlineBanking: boolean;
	fetchNote: string;
};

type ParsedInterval = { unit: "week" | "biweek" | "month" | "quarter" | "half" | "year" | "days"; days?: number };

type Lang = "de" | "en";

const MONTHS: Record<Lang, string[]> = {
	de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
	en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export function localToday(now = new Date()): string {
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${now.getFullYear()}-${month}-${day}`;
}

export function parseInterval(value: string): ParsedInterval | null {
	const token = value.trim().toLowerCase().replace(/[\s._-]+/g, "");
	if (!token) {
		return null;
	}
	const named: Record<string, ParsedInterval> = {
		w: { unit: "week" },
		week: { unit: "week" },
		weekly: { unit: "week" },
		woechentlich: { unit: "week" },
		wöchentlich: { unit: "week" },
		"1w": { unit: "week" },
		p1w: { unit: "week" },
		biweekly: { unit: "biweek" },
		fortnight: { unit: "biweek" },
		zweiwöchentlich: { unit: "biweek" },
		zweiwoechentlich: { unit: "biweek" },
		"14tägig": { unit: "biweek" },
		"14taegig": { unit: "biweek" },
		"2w": { unit: "biweek" },
		p2w: { unit: "biweek" },
		m: { unit: "month" },
		month: { unit: "month" },
		monthly: { unit: "month" },
		monat: { unit: "month" },
		monatlich: { unit: "month" },
		"1m": { unit: "month" },
		p1m: { unit: "month" },
		q: { unit: "quarter" },
		quarter: { unit: "quarter" },
		quarterly: { unit: "quarter" },
		quartal: { unit: "quarter" },
		vierteljährlich: { unit: "quarter" },
		vierteljaehrlich: { unit: "quarter" },
		"3m": { unit: "quarter" },
		p3m: { unit: "quarter" },
		h: { unit: "half" },
		half: { unit: "half" },
		semiannual: { unit: "half" },
		halbjährlich: { unit: "half" },
		halbjaehrlich: { unit: "half" },
		"6m": { unit: "half" },
		p6m: { unit: "half" },
		y: { unit: "year" },
		year: { unit: "year" },
		yearly: { unit: "year" },
		annual: { unit: "year" },
		annually: { unit: "year" },
		jährlich: { unit: "year" },
		jaehrlich: { unit: "year" },
		"1y": { unit: "year" },
		p1y: { unit: "year" },
	};
	if (named[token]) {
		return named[token];
	}
	const days = /^(?:p)?(\d+)d$/.exec(token) || /^(\d+)tage?$/.exec(token);
	if (days) {
		const count = Number(days[1]);
		return count > 0 ? { unit: "days", days: count } : null;
	}
	if (/^\d+$/.test(token)) {
		const count = Number(token);
		return count > 0 ? { unit: "days", days: count } : null;
	}
	return null;
}

function classNames(classes: string): string[] {
	return classes.split(/\s+/).filter(Boolean);
}

function expectsInflow(classes: string): boolean {
	const names = classNames(classes);
	return names.includes("debitor") && !names.includes("creditor");
}

function sectionOf(classes: string): "accounts/payable" | "accounts/receivable" {
	return expectsInflow(classes) ? "accounts/receivable" : "accounts/payable";
}

function isoDay(value: string): string {
	return /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1] || "";
}

function parseUtc(iso: string): Date | null {
	const day = isoDay(iso);
	if (!day) {
		return null;
	}
	const [year, month, date] = day.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, date));
}

function formatUtc(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
	const date = parseUtc(iso);
	if (!date) {
		return iso;
	}
	date.setUTCDate(date.getUTCDate() + days);
	return formatUtc(date);
}

function dayNumber(iso: string): number {
	const date = parseUtc(iso);
	return date ? Math.floor(date.getTime() / 86400000) : 0;
}

function lastDayOfMonth(year: number, month: number): string {
	return formatUtc(new Date(Date.UTC(year, month, 0)));
}

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

function money(amount: number, currency: string, lang: Lang): string {
	const formatted = Math.abs(amount).toLocaleString(lang === "en" ? "en-GB" : "de-DE", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	});
	return `${amount < 0 ? "-" : ""}${formatted} ${currency || "EUR"}`;
}

function formatDay(iso: string, lang: Lang): string {
	const day = isoDay(iso);
	if (!day) {
		return iso;
	}
	const [year, month, date] = day.split("-");
	return lang === "en" ? `${year}-${month}-${date}` : `${date}.${month}.${year}`;
}

function intervalLabel(parsed: ParsedInterval, lang: Lang): string {
	if (parsed.unit === "days") {
		return lang === "en" ? `every ${parsed.days} days` : `alle ${parsed.days} Tage`;
	}
	const labels: Record<Exclude<ParsedInterval["unit"], "days">, Record<Lang, string>> = {
		week: { de: "wöchentlich", en: "weekly" },
		biweek: { de: "zweiwöchentlich", en: "every two weeks" },
		month: { de: "monatlich", en: "monthly" },
		quarter: { de: "vierteljährlich", en: "quarterly" },
		half: { de: "halbjährlich", en: "twice a year" },
		year: { de: "jährlich", en: "yearly" },
	};
	return labels[parsed.unit][lang];
}

function ruleTitle(rule: IntervalRule, parsed: ParsedInterval, lang: Lang): string {
	return rule.name.trim() || intervalLabel(parsed, lang);
}

function partyText(party: IntervalParty, lang: Lang): string {
	const role = expectsInflow(party.classes)
		? lang === "en" ? "Debtor" : "Debitor"
		: lang === "en" ? "Creditor" : "Kreditor";
	const name = party.name.trim() || party.id;
	return lang === "en" ? `${role} "${name}" (${party.kto})` : `${role} „${name}“ (${party.kto})`;
}

function quoted(value: string, lang: Lang): string {
	return lang === "en" ? `"${value}"` : `„${value}“`;
}

function rangeText(rule: IntervalRule, currency: string, lang: Lang): string {
	const hasMin = rule.min > 0;
	const hasMax = rule.max > 0;
	if (hasMin && hasMax) {
		return `${money(rule.min, currency, lang)}–${money(rule.max, currency, lang)}`;
	}
	if (hasMin) {
		return lang === "en" ? `at least ${money(rule.min, currency, lang)}` : `mindestens ${money(rule.min, currency, lang)}`;
	}
	if (hasMax) {
		return lang === "en" ? `at most ${money(rule.max, currency, lang)}` : `höchstens ${money(rule.max, currency, lang)}`;
	}
	return "";
}

function covers(date: string, rule: IntervalRule): boolean {
	const day = isoDay(date);
	if (!day) {
		return false;
	}
	const from = isoDay(rule.validFrom);
	const till = isoDay(rule.validTill);
	if (from && day < from) {
		return false;
	}
	if (till && day > till) {
		return false;
	}
	return true;
}

function amountFits(amount: number, rule: IntervalRule): boolean {
	const absolute = Math.abs(amount);
	if (rule.min > 0 && absolute + 0.001 < rule.min) {
		return false;
	}
	if (rule.max > 0 && absolute - 0.001 > rule.max) {
		return false;
	}
	return true;
}

function directionFits(amount: number, classes: string): boolean {
	if (amount === 0) {
		return true;
	}
	return expectsInflow(classes) ? amount > 0 : amount < 0;
}

function anchorOf(rule: IntervalRule, year: number): string {
	return isoDay(rule.validFrom) || `${year}-01-01`;
}

function weekOf(iso: string): { key: string; start: string; end: string; label: Record<Lang, string> } | null {
	const date = parseUtc(iso);
	if (!date) {
		return null;
	}
	const day = date.getUTCDay() || 7;
	const monday = new Date(date);
	monday.setUTCDate(date.getUTCDate() - day + 1);
	const sunday = new Date(monday);
	sunday.setUTCDate(monday.getUTCDate() + 6);
	const thursday = new Date(monday);
	thursday.setUTCDate(monday.getUTCDate() + 3);
	const weekYear = thursday.getUTCFullYear();
	const yearStart = new Date(Date.UTC(weekYear, 0, 1));
	const week = Math.ceil((((thursday.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
	const key = `${weekYear}-W${pad(week)}`;
	return {
		key,
		start: formatUtc(monday),
		end: formatUtc(sunday),
		label: { de: `KW ${week} ${weekYear}`, en: `week ${week} ${weekYear}` },
	};
}

function slotOf(iso: string, parsed: ParsedInterval, anchor: string): string {
	const day = isoDay(iso);
	if (parsed.unit === "week") {
		return weekOf(day)?.key || day;
	}
	if (parsed.unit === "month") {
		return day.slice(0, 7);
	}
	if (parsed.unit === "quarter") {
		const month = Number(day.slice(5, 7));
		return `${day.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
	}
	if (parsed.unit === "half") {
		const month = Number(day.slice(5, 7));
		return `${day.slice(0, 4)}-H${month <= 6 ? 1 : 2}`;
	}
	if (parsed.unit === "year") {
		return day.slice(0, 4);
	}
	const width = parsed.unit === "biweek" ? 14 : Math.max(1, parsed.days || 1);
	const index = Math.floor((dayNumber(day) - dayNumber(anchor)) / width);
	return `${anchor}:${width}:${index}`;
}

type Period = { key: string; start: string; label: Record<Lang, string> };

function periodsOf(rule: IntervalRule, parsed: ParsedInterval, year: number, today: string): Period[] {
	const yearStart = `${year}-01-01`;
	const yearEnd = `${year}-12-31`;
	const from = isoDay(rule.validFrom) || yearStart;
	const till = isoDay(rule.validTill) || yearEnd;
	const periods: Period[] = [];
	const push = (key: string, start: string, end: string, label: Record<Lang, string>) => {
		if (end < from || start > till || end < yearStart || start > yearEnd || end >= today) {
			return;
		}
		periods.push({ key, start, label });
	};
	if (parsed.unit === "month") {
		for (let month = 1; month <= 12; month += 1) {
			const start = `${year}-${pad(month)}-01`;
			push(start.slice(0, 7), start, lastDayOfMonth(year, month), {
				de: `${MONTHS.de[month - 1]} ${year}`,
				en: `${MONTHS.en[month - 1]} ${year}`,
			});
		}
		return periods;
	}
	if (parsed.unit === "quarter") {
		for (let quarter = 1; quarter <= 4; quarter += 1) {
			const startMonth = (quarter - 1) * 3 + 1;
			const start = `${year}-${pad(startMonth)}-01`;
			push(`${year}-Q${quarter}`, start, lastDayOfMonth(year, startMonth + 2), {
				de: `${quarter}. Quartal ${year}`,
				en: `Q${quarter} ${year}`,
			});
		}
		return periods;
	}
	if (parsed.unit === "half") {
		push(`${year}-H1`, `${year}-01-01`, `${year}-06-30`, { de: `1. Halbjahr ${year}`, en: `H1 ${year}` });
		push(`${year}-H2`, `${year}-07-01`, `${year}-12-31`, { de: `2. Halbjahr ${year}`, en: `H2 ${year}` });
		return periods;
	}
	if (parsed.unit === "year") {
		push(String(year), yearStart, yearEnd, { de: String(year), en: String(year) });
		return periods;
	}
	if (parsed.unit === "week") {
		const seen = new Set<string>();
		let cursor = yearStart;
		while (cursor <= yearEnd) {
			const week = weekOf(cursor);
			if (week && !seen.has(week.key)) {
				seen.add(week.key);
				push(week.key, week.start, week.end, week.label);
			}
			cursor = addDays(cursor, 7);
		}
		return periods;
	}
	const width = parsed.unit === "biweek" ? 14 : Math.max(1, parsed.days || 1);
	const anchor = anchorOf(rule, year);
	let index = 0;
	if (anchor < yearStart) {
		index = Math.max(0, Math.floor((dayNumber(yearStart) - dayNumber(anchor)) / width) - 1);
	}
	let start = addDays(anchor, index * width);
	let guard = 0;
	while (start <= yearEnd && guard < 400) {
		const end = addDays(start, width - 1);
		const label = `${formatDay(start, "de")}–${formatDay(end, "de")}`;
		push(`${anchor}:${width}:${index}`, start, end, { de: label, en: `${start}–${end}` });
		index += 1;
		guard += 1;
		start = addDays(anchor, index * width);
	}
	return periods;
}

function both(de: string, en: string): { de: string; en: string } {
	return { de, en };
}

export function normalizeIban(value: string): string {
	return value.replace(/\s/g, "").toUpperCase();
}

export function normalizeName(value: string): string {
	return value.trim().toLowerCase().replace(/\s+/g, " ");
}

type AccountLike = {
	id: string;
	kto: number;
	Name: string;
	classes: string;
	BankAccounts?: { iban?: string; creditorId?: string }[];
	PeriodicPayments?: Partial<IntervalRule>[];
};

export function partiesFromAccounts(accounts: AccountLike[]): IntervalParty[] {
	return accounts.flatMap((account) => {
		const classes = account.classes || "";
		const names = classNames(classes);
		if (!names.includes("creditor") && !names.includes("debitor")) {
			return [];
		}
		const rules = (account.PeriodicPayments || []).flatMap((rule) => {
			const interval = rule.interval || "";
			if (!parseInterval(interval)) {
				return [];
			}
			return [{
				name: rule.name || "",
				interval,
				min: Number(rule.min) > 0 ? Number(rule.min) : 0,
				max: Number(rule.max) > 0 ? Number(rule.max) : 0,
				validFrom: isoDay(rule.validFrom || ""),
				validTill: isoDay(rule.validTill || ""),
			}];
		});
		if (rules.length === 0) {
			return [];
		}
		return [{
			id: account.id,
			kto: Number(account.kto) || 0,
			name: account.Name || account.id,
			classes,
			ibans: (account.BankAccounts || []).map((bank) => normalizeIban(bank.iban || "")).filter(Boolean),
			creditorIds: (account.BankAccounts || []).map((bank) => normalizeIban(bank.creditorId || "")).filter(Boolean),
			rules,
		}];
	});
}

type UsableRule = { rule: IntervalRule; index: number; parsed: ParsedInterval };

export function classifyMovements(
	movements: BankMovement[],
	parties: IntervalParty[],
	year: number,
	today = localToday(),
): { marks: Record<string, MovementMark>; findings: IntervalFinding[] } {
	const byIban = new Map<string, IntervalParty>();
	const byCreditor = new Map<string, IntervalParty>();
	const byName = new Map<string, IntervalParty>();
	parties.forEach((party) => {
		party.ibans.forEach((iban) => {
			if (!byIban.has(iban)) {
				byIban.set(iban, party);
			}
		});
		(party.creditorIds || []).forEach((creditor) => {
			if (!byCreditor.has(creditor)) {
				byCreditor.set(creditor, party);
			}
		});
		const name = normalizeName(party.name);
		if (name && !byName.has(name)) {
			byName.set(name, party);
		}
	});
	const resolve = (movement: BankMovement): IntervalParty | undefined => {
		const creditor = normalizeIban(movement.creditor || "");
		if (creditor && byCreditor.has(creditor)) {
			return byCreditor.get(creditor);
		}
		const iban = normalizeIban(movement.iban);
		if (iban) {
			return byIban.get(iban);
		}
		return byName.get(normalizeName(movement.recipient));
	};
	const marks: Record<string, MovementMark> = {};
	const findings: IntervalFinding[] = [];
	const filled = new Set<string>();
	type Candidate = { movement: BankMovement; party: IntervalParty; rule: UsableRule; slot: string };
	const clean: Candidate[] = [];

	const breach = (movement: BankMovement, de: string, en: string) => {
		marks[movement.id] = { mark: "breach", reason: both(de, en) };
		findings.push({
			id: `breach:${movement.id}`,
			kind: "alert",
			when: isoDay(movement.date),
			text: both(de, en),
			accountId: undefined,
			bankId: movement.bankId,
		});
	};

	movements.forEach((movement) => {
		const party = resolve(movement);
		const day = isoDay(movement.date);
		if (!party || !day) {
			return;
		}
		const usable: UsableRule[] = party.rules.flatMap((rule, index) => {
			const parsed = parseInterval(rule.interval);
			return parsed ? [{ rule, index, parsed }] : [];
		});
		const covering = usable.filter((item) => covers(day, item.rule));
		const currency = movement.currency || "EUR";
		const who = partyText(party, "de");
		const whoEn = partyText(party, "en");
		const dated = formatDay(day, "de");
		const datedEn = formatDay(day, "en");
		const paid = money(movement.amount, currency, "de");
		const paidEn = money(movement.amount, currency, "en");
		const bank = movement.bankId ? ` auf Bankkonto ${movement.bankId}` : "";
		const bankEn = movement.bankId ? ` on bank account ${movement.bankId}` : "";
		if (covering.length === 0) {
			if (usable.length > 0) {
				const de = `${who}: Die Bankposition vom ${dated} über ${paid}${bank} liegt außerhalb der hinterlegten Zahlungsintervalle.`;
				const en = `${whoEn}: The bank entry of ${datedEn} for ${paidEn}${bankEn} falls outside the stored payment intervals.`;
				marks[movement.id] = { mark: "breach", reason: both(de, en) };
				findings.push({
					id: `breach:${movement.id}`,
					kind: "alert",
					when: day,
					text: both(de, en),
					accountId: party.id,
					section: sectionOf(party.classes),
					bankId: movement.bankId,
				});
			}
			return;
		}
		covering.sort((left, right) => fitDistance(movement.amount, left.rule) - fitDistance(movement.amount, right.rule));
		const chosen = covering[0];
		const slot = slotOf(day, chosen.parsed, anchorOf(chosen.rule, year));
		filled.add(`${party.id}:${chosen.index}:${slot}`);
		const title = ruleTitle(chosen.rule, chosen.parsed, "de");
		const titleEn = ruleTitle(chosen.rule, chosen.parsed, "en");
		const limits = rangeText(chosen.rule, currency, "de");
		const limitsEn = rangeText(chosen.rule, currency, "en");
		if (!amountFits(movement.amount, chosen.rule)) {
			const de = `${who}: Die Bankposition vom ${dated} über ${paid}${bank} liegt außerhalb des Zahlungsintervalls ${quoted(title, "de")}${limits ? ` (${limits})` : ""}.`;
			const en = `${whoEn}: The bank entry of ${datedEn} for ${paidEn}${bankEn} is outside the payment interval ${quoted(titleEn, "en")}${limitsEn ? ` (${limitsEn})` : ""}.`;
			breach(movement, de, en);
			findings[findings.length - 1].accountId = party.id;
			findings[findings.length - 1].section = sectionOf(party.classes);
			return;
		}
		if (movement.isStorno) {
			const de = `${who}: Die Bankposition vom ${dated} über ${paid}${bank} ist ein Storno im Zahlungsintervall ${quoted(title, "de")}.`;
			const en = `${whoEn}: The bank entry of ${datedEn} for ${paidEn}${bankEn} is a reversal inside the payment interval ${quoted(titleEn, "en")}.`;
			breach(movement, de, en);
			findings[findings.length - 1].accountId = party.id;
			findings[findings.length - 1].section = sectionOf(party.classes);
			return;
		}
		if (!directionFits(movement.amount, party.classes)) {
			const expected = expectsInflow(party.classes)
				? { de: "Beim Debitor ist ein Zahlungseingang erwartet.", en: "A debtor interval expects incoming money." }
				: { de: "Beim Kreditor ist ein Zahlungsausgang erwartet.", en: "A creditor interval expects outgoing money." };
			const de = `${who}: ${expected.de} Die Bankposition vom ${dated} über ${paid}${bank} verstößt gegen das Zahlungsintervall ${quoted(title, "de")}.`;
			const en = `${whoEn}: ${expected.en} The bank entry of ${datedEn} for ${paidEn}${bankEn} breaks the payment interval ${quoted(titleEn, "en")}.`;
			breach(movement, de, en);
			findings[findings.length - 1].accountId = party.id;
			findings[findings.length - 1].section = sectionOf(party.classes);
			return;
		}
		clean.push({ movement, party, rule: chosen, slot });
	});

	const groups = new Map<string, Candidate[]>();
	clean.forEach((candidate) => {
		const key = `${candidate.party.id}:${candidate.rule.index}:${candidate.slot}`;
		const list = groups.get(key) || [];
		list.push(candidate);
		groups.set(key, list);
	});
	groups.forEach((list) => {
		list.sort((left, right) => left.movement.date.localeCompare(right.movement.date) || left.movement.id.localeCompare(right.movement.id));
		list.forEach((candidate, index) => {
			const title = ruleTitle(candidate.rule.rule, candidate.rule.parsed, "de");
			const titleEn = ruleTitle(candidate.rule.rule, candidate.rule.parsed, "en");
			const who = partyText(candidate.party, "de");
			const whoEn = partyText(candidate.party, "en");
			const currency = candidate.movement.currency || "EUR";
			const limits = rangeText(candidate.rule.rule, currency, "de");
			const limitsEn = rangeText(candidate.rule.rule, currency, "en");
			if (index === 0) {
				const de = `${who}: Die Bankposition vom ${formatDay(candidate.movement.date, "de")} entspricht dem Zahlungsintervall ${quoted(title, "de")} (${intervalLabel(candidate.rule.parsed, "de")}${limits ? `, ${limits}` : ""}).`;
				const en = `${whoEn}: The bank entry of ${formatDay(candidate.movement.date, "en")} matches the payment interval ${quoted(titleEn, "en")} (${intervalLabel(candidate.rule.parsed, "en")}${limitsEn ? `, ${limitsEn}` : ""}).`;
				marks[candidate.movement.id] = { mark: "match", reason: both(de, en) };
				return;
			}
			const paid = money(candidate.movement.amount, currency, "de");
			const paidEn = money(candidate.movement.amount, currency, "en");
			const bank = candidate.movement.bankId ? ` auf Bankkonto ${candidate.movement.bankId}` : "";
			const bankEn = candidate.movement.bankId ? ` on bank account ${candidate.movement.bankId}` : "";
			const de = `${who}: Im Zahlungsintervall ${quoted(title, "de")} liegt am ${formatDay(candidate.movement.date, "de")} eine weitere Buchung über ${paid}${bank}.`;
			const en = `${whoEn}: The payment interval ${quoted(titleEn, "en")} already has another entry on ${formatDay(candidate.movement.date, "en")} for ${paidEn}${bankEn}.`;
			marks[candidate.movement.id] = { mark: "breach", reason: both(de, en) };
			findings.push({
				id: `duplicate:${candidate.movement.id}`,
				kind: "alert",
				when: isoDay(candidate.movement.date),
				text: both(de, en),
				accountId: candidate.party.id,
				section: sectionOf(candidate.party.classes),
				bankId: candidate.movement.bankId,
			});
		});
	});

	parties.forEach((party) => {
		party.rules.forEach((rule, index) => {
			const parsed = parseInterval(rule.interval);
			if (!parsed) {
				return;
			}
			const missing = periodsOf(rule, parsed, year, today).filter((period) => !filled.has(`${party.id}:${index}:${period.key}`));
			if (missing.length === 0) {
				return;
			}
			const shown = missing.slice(0, 12);
			const extra = missing.length - shown.length;
			const listDe = shown.map((period) => period.label.de).join(", ");
			const listEn = shown.map((period) => period.label.en).join(", ");
			const moreDe = extra > 0 ? ` und ${extra} weitere` : "";
			const moreEn = extra > 0 ? ` and ${extra} more` : "";
			const title = ruleTitle(rule, parsed, "de");
			const titleEn = ruleTitle(rule, parsed, "en");
			const de = `${partyText(party, "de")}: Im Zahlungsintervall ${quoted(title, "de")} fehlt die Zahlung für ${listDe}${moreDe}.`;
			const en = `${partyText(party, "en")}: The payment interval ${quoted(titleEn, "en")} has no bank entry for ${listEn}${moreEn}.`;
			findings.push({
				id: `missing:${party.id}:${index}`,
				kind: "anomalie",
				when: missing[0].start,
				text: both(de, en),
				accountId: party.id,
				section: sectionOf(party.classes),
			});
		});
	});

	return { marks, findings };
}

function fitDistance(amount: number, rule: IntervalRule): number {
	const absolute = Math.abs(amount);
	if (rule.min > 0 && absolute < rule.min) {
		return rule.min - absolute + 100000;
	}
	if (rule.max > 0 && absolute > rule.max) {
		return absolute - rule.max + 100000;
	}
	const min = rule.min > 0 ? rule.min : absolute;
	const max = rule.max > 0 ? rule.max : absolute;
	return Math.max(0, max - min);
}

export function onlineBankingFindings(banks: BankFetchState[], failed: { kto: string; status: number }[]): IntervalFinding[] {
	const statusOf = new Map(failed.map((item) => [item.kto, item.status]));
	return banks.flatMap((bank) => {
		const status = statusOf.get(bank.kto);
		const failedCall = Boolean(bank.hasOnlineBanking && status !== undefined);
		if (!bank.fetchNote && !failedCall) {
			return [];
		}
		const reasonDe = bank.fetchNote || (status === 0 ? "Verbindungsfehler" : `HTTP ${status}`);
		const reasonEn = bank.fetchNote || (status === 0 ? "connection failed" : `HTTP ${status}`);
		const de = `Die turnusmäßige Abholung der Kontobewegungen per Online Banking für Konto ${bank.kto} ist fehlgeschlagen (${reasonDe}).`;
		const en = `The scheduled online-banking retrieval of account movements for account ${bank.kto} failed (${reasonEn}).`;
		return [{
			id: `online:${bank.kto}`,
			kind: "alert" as const,
			when: "",
			text: both(de, en),
			bankId: bank.kto,
		}];
	});
}
