import api from "./api";
import { normalizeIban } from "./paymentInterval";

export type BudgetCategory = {
	id: string;
	name: string;
};

export type BankMovementRow = {
	bankKto: string;
	id: string;
	valueDate: string;
	bookingDate: string;
	amount: number;
	currency: string;
	recipient: string;
	divergentRecipient: string;
	usage: string;
	paymentDetail: string;
	additional: string;
	budgetCategory: string;
	salesTypeKey: string;
	salesTypeText: string;
	iban: string;
	bic: string;
	customerRef: string;
	mandantRef: string;
	creditorId: string;
	endToEndRef: string;
	primanota: string;
	externalCosts: string;
	isStorno: boolean;
};

export type MovementSummary = {
	rows: BankMovementRow[];
	count: number;
	sum: number;
};

function textOf(value: unknown): string {
	return value == null ? "" : String(value).trim();
}

function rowFromAccounting(bankKto: string, accounting: Record<string, unknown>): BankMovementRow {
	const amount = accounting.Amount as { value?: number } | undefined;
	const sales = accounting.SalesType as { key?: string; text?: string; "#text"?: string } | undefined;
	const divergent = accounting.DivergentRecepient as { "#text"?: string } | null | undefined;
	return {
		bankKto,
		id: textOf(accounting.id),
		valueDate: textOf(accounting.ValueDate).slice(0, 10),
		bookingDate: textOf(accounting.BookingDate).slice(0, 10),
		amount: Number(amount?.value || 0),
		currency: textOf(accounting.CurrencyUnit) || "EUR",
		recipient: textOf(accounting.Recipient),
		divergentRecipient: textOf(divergent?.["#text"]),
		usage: textOf(accounting.Usage),
		paymentDetail: textOf(accounting.PaymentDetail),
		additional: textOf(accounting.Additional),
		budgetCategory: textOf(accounting.budgetCategory),
		salesTypeKey: textOf(sales?.key),
		salesTypeText: textOf(sales?.text || sales?.["#text"]),
		iban: textOf(accounting.IBAN),
		bic: textOf(accounting.BIC),
		customerRef: textOf(accounting.CustomerRef),
		mandantRef: textOf(accounting.MandantRef),
		creditorId: textOf(accounting.CreditorID),
		endToEndRef: textOf(accounting.EndToEndRef),
		primanota: textOf(accounting.Primanota),
		externalCosts: textOf(accounting.ExternalCosts),
		isStorno: Boolean(accounting.isStorno),
	};
}

/** Lädt alle Bankbewegungen des Jahres (flach, mit bankKto). */
export async function loadAllBankAccountings(tenantId: string, yearId: string | number): Promise<BankMovementRow[]> {
	const year = Number(yearId);
	const bankList = await api.getBankList(tenantId, year);
	const banks = (bankList.BankAccount || [])
		.map((bank) => bank.kto)
		.filter((kto): kto is string => Boolean(kto) && kto !== "0");
	const lists = await Promise.all(banks.map(async (kto) => {
		try {
			const data = await api.getBankAccountings(tenantId, year, kto);
			return (data.Accountings?.Accounting || []).map((row) => rowFromAccounting(kto, row as Record<string, unknown>));
		} catch {
			return [] as BankMovementRow[];
		}
	}));
	return lists.flat();
}

export function summarizeMovements(rows: BankMovementRow[]): MovementSummary {
	return {
		rows,
		count: rows.length,
		sum: rows.reduce((total, row) => total + (Number.isFinite(row.amount) ? row.amount : 0), 0),
	};
}

export function filterByBudgetCategory(rows: BankMovementRow[], categoryId: string): MovementSummary {
	const id = categoryId.trim();
	return summarizeMovements(rows.filter((row) => row.budgetCategory === id));
}

export function filterByIbans(rows: BankMovementRow[], ibans: string[]): MovementSummary {
	const wanted = new Set(ibans.map(normalizeIban).filter(Boolean));
	if (wanted.size === 0) {
		return summarizeMovements([]);
	}
	return summarizeMovements(rows.filter((row) => wanted.has(normalizeIban(row.iban))));
}

export function categoryUsageMap(rows: BankMovementRow[], categories: BudgetCategory[]): Map<string, MovementSummary> {
	const map = new Map<string, MovementSummary>();
	for (const category of categories) {
		map.set(category.id, filterByBudgetCategory(rows, category.id));
	}
	return map;
}
