import api from "./api";
import { BankFetchState, BankMovement, IntervalParty, partiesFromAccounts } from "./paymentInterval";

export type YearSignals = {
	parties: IntervalParty[];
	movements: BankMovement[];
	banks: BankFetchState[];
};

const cache = new Map<string, { at: number; value: YearSignals }>();
const CACHE_MS = 30_000;

export function clearYearSignals(tenantId?: string, yearId?: string) {
	if (!tenantId || !yearId) {
		cache.clear();
		return;
	}
	cache.delete(`${tenantId}:${yearId}`);
}

export async function loadYearSignals(tenantId: string, yearId: string): Promise<YearSignals> {
	const key = `${tenantId}:${yearId}`;
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < CACHE_MS) {
		return hit.value;
	}
	const year = Number(yearId);
	const [accounts, bankList] = await Promise.all([
		api.getAccounts(tenantId, year),
		api.getBankList(tenantId, year),
	]);
	const parties = partiesFromAccounts(accounts.Account || []);
	const banks = (bankList.BankAccount || [])
		.map((bank) => ({
			kto: bank.kto,
			hasOnlineBanking: Boolean(bank.hasOnlineBanking),
			fetchNote: bank.fetchNote || "",
		}))
		.filter((bank) => bank.kto && bank.kto !== "0");
	const lists = await Promise.all(banks.map(async (bank) => {
		try {
			const data = await api.getBankAccountings(tenantId, year, bank.kto);
			return (data.Accountings?.Accounting || []).map((row) => ({
				id: `${bank.kto}:${row.id}`,
				date: String(row.ValueDate || "").slice(0, 10),
				amount: Number(row.Amount?.value || 0),
				iban: row.IBAN || "",
				creditor: row.CreditorID || "",
				recipient: row.Recipient || "",
				isStorno: Boolean(row.isStorno),
				bankId: bank.kto,
				currency: row.CurrencyUnit || "EUR",
			}));
		} catch {
			return [] as BankMovement[];
		}
	}));
	const value = { parties, movements: lists.flat(), banks };
	cache.set(key, { at: Date.now(), value });
	return value;
}
