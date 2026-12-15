export type CourseMovement = {
	valueDate: string;
	amount: number;
	costs: number;
	id: string;
	paymentDetail: string;
	/** Gespeicherter Saldo nach dieser Buchung — wenn gesetzt, bevorzugt die Kurve diesen Wert. */
	saldoAmount?: number;
};

export type CoursePoint = {
	day: number;
	saldo: number;
	date: string;
	transactions: { id: string; amount: number; paymentDetail: string }[];
};

export function yearDays(year: number): number {
	return year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0) ? 366 : 365;
}

export function dayOfYear(isoDate: string): number {
	const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
	const utc = Date.UTC(year, month - 1, day);
	const start = Date.UTC(year, 0, 1);
	return Math.floor((utc - start) / 86400000) + 1;
}

export function monthBounds(year: number): Array<{ name: string; start: number; end: number }> {
	const names = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
	return names.map((name, month) => {
		const start = dayOfYear(`${year}-${String(month + 1).padStart(2, "0")}-01`);
		const next = month === 11 ? yearDays(year) + 1 : dayOfYear(`${year}-${String(month + 2).padStart(2, "0")}-01`);
		return { name, start, end: next - 1 };
	});
}

function moneyRound(value: number): number {
	return Math.round(value * 100) / 100;
}

function movementChange(movement: CourseMovement): number {
	return movement.amount + (Number.isFinite(movement.costs) ? movement.costs : 0);
}

function hasStoredSaldo(movement: CourseMovement): boolean {
	return Number.isFinite(movement.saldoAmount as number);
}

/** Chronologisch nach Valuta, bei Gleichstand Dokumentreihenfolge. */
function chronological(movements: CourseMovement[]): Array<CourseMovement & { index: number }> {
	return movements
		.map((movement, index) => ({ ...movement, index }))
		.filter((movement) => Boolean(movement.valueDate.slice(0, 10)))
		.sort((left, right) => left.valueDate.localeCompare(right.valueDate) || left.index - right.index);
}

/**
 * Startsaldo für die Kurve: Attribut nutzen, wenn gesetzt und nicht 0.
 * Sonst aus der chronologisch ersten Buchung ableiten (saldo − Betrag − Kosten),
 * damit fehlende saldoInitAmount="0" die Kurve nicht unter die Nullinie schieben.
 */
export function resolveSaldoInit(saldoInitAmount: number | null | undefined, movements: CourseMovement[]): number {
	const attr = Number(saldoInitAmount);
	if (Number.isFinite(attr) && attr !== 0) {
		return moneyRound(attr);
	}
	const ordered = chronological(movements);
	const first = ordered[0];
	if (first && hasStoredSaldo(first)) {
		return moneyRound((first.saldoAmount as number) - movementChange(first));
	}
	return Number.isFinite(attr) ? attr : 0;
}

/** Verlauf aus gespeicherten Salden — entspricht der Tabelle, nicht einer Neuberechnung. */
function courseFromStoredSaldos(year: number, movements: CourseMovement[]): CoursePoint[] {
	const byDay = new Map<number, CoursePoint>();
	for (const movement of chronological(movements)) {
		const iso = movement.valueDate.slice(0, 10);
		const movementYear = Number(iso.slice(0, 4));
		if (movementYear !== year || !hasStoredSaldo(movement)) {
			continue;
		}
		const day = dayOfYear(iso);
		const point = byDay.get(day) || { day, saldo: 0, date: iso, transactions: [] };
		point.transactions.push({
			id: movement.id,
			amount: movement.amount,
			paymentDetail: movement.paymentDetail,
		});
		point.saldo = movement.saldoAmount as number;
		point.date = iso;
		byDay.set(day, point);
	}
	return Array.from(byDay.values()).sort((left, right) => left.day - right.day);
}

/** Fallback: Saldo linear aus Start + Beträgen (ohne gespeicherte Salden). */
function courseFromAmountSum(year: number, saldoInit: number, movements: CourseMovement[]): CoursePoint[] {
	const byDay = new Map<number, CoursePoint>();
	let opening = saldoInit;
	movements.forEach((movement) => {
		const iso = movement.valueDate.slice(0, 10);
		const movementYear = Number(iso.slice(0, 4));
		const change = movementChange(movement);
		if (movementYear < year) {
			opening += change;
			return;
		}
		if (movementYear > year) {
			return;
		}
		const day = dayOfYear(iso);
		const point = byDay.get(day) || { day, saldo: 0, date: iso, transactions: [] };
		point.transactions.push({ id: movement.id, amount: movement.amount, paymentDetail: movement.paymentDetail });
		byDay.set(day, point);
	});
	let saldo = opening;
	return Array.from(byDay.values())
		.sort((left, right) => left.day - right.day)
		.map((point) => {
			const change = movements
				.filter((movement) => movement.valueDate.slice(0, 10) === point.date)
				.reduce((sum, movement) => sum + movementChange(movement), 0);
			saldo = moneyRound(saldo + change);
			return { ...point, saldo };
		});
}

/** Balance after each value date. Preferiert gespeicherte saldoAmount-Werte. */
export function courseFromMovements(year: number, saldoInit: number, movements: CourseMovement[]): CoursePoint[] {
	if (movements.some(hasStoredSaldo)) {
		return courseFromStoredSaldos(year, movements);
	}
	return courseFromAmountSum(year, saldoInit, movements);
}

export function courseFromAccountXml(xml: string, year: number): { saldoInit: number; unit: string; points: CoursePoint[] } | null {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	if (!root || root.localName === "parsererror") {
		return null;
	}
	const accountings = root.localName === "Accountings"
		? root
		: doc.getElementsByTagName("Accountings")[0];
	if (!accountings) {
		return null;
	}
	const detail = doc.getElementsByTagName("BankAccountDetail")[0];
	const unit = detail?.getElementsByTagName("CurrencyUnit")[0]?.textContent || "EUR";
	const movements = Array.from(accountings.getElementsByTagName("Accounting")).map((row) => ({
		valueDate: row.getElementsByTagName("ValueDate")[0]?.textContent || "",
		amount: Number(row.getElementsByTagName("Amount")[0]?.textContent) || 0,
		costs: Number(row.getElementsByTagName("ExternalCosts")[0]?.textContent) || 0,
		id: row.getAttribute("id") || "",
		paymentDetail: row.getElementsByTagName("PaymentDetail")[0]?.textContent || "",
		saldoAmount: Number(row.getAttribute("saldoAmount")),
	}));
	const saldoInit = resolveSaldoInit(Number(accountings.getAttribute("saldoInitAmount")), movements);
	return { saldoInit, unit, points: courseFromMovements(year, saldoInit, movements) };
}

/** Opening balance at day 0, held until each value date, then kept until the last day of the year. */
export function steppedSaldo(saldoInit: number, points: Array<{ day: number; saldo: number }>, lastDay: number): Array<[number, number]> {
	const path: Array<[number, number]> = [[0, saldoInit]];
	let saldo = saldoInit;
	points.forEach((point) => {
		const day = Math.min(Math.max(point.day, 0), lastDay);
		path.push([day, saldo]);
		saldo = point.saldo;
		path.push([day, saldo]);
	});
	path.push([lastDay, saldo]);
	return path;
}
