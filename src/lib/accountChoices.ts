import { IAccount } from "../Stores/Models/AccountList.Model";
import { SchemaChoices } from "../Components/Schema/SchemaEditor";

function hasClass(account: IAccount, name: string) {
	return account.classes.split(/\s+/).includes(name);
}

function option(account: IAccount) {
	return { value: String(account.kto), label: `${account.Name} (${account.kto})` };
}

export function accountName(option: { value: string; label: string }): string {
	const suffix = ` (${option.value})`;
	return option.label.endsWith(suffix) ? option.label.slice(0, -suffix.length) : option.label;
}

export function choicesFromAccounts(accounts: IAccount[], binders: { name: string }[]): SchemaChoices {
	return {
		kreditor: accounts.filter((account) => hasClass(account, "creditor")).map(option),
		debitor: accounts.filter((account) => hasClass(account, "debitor")).map(option),
		nominal: accounts.filter((account) => account.type === "nominal_account").map(option),
		account: accounts.map(option),
		binder: binders.map((binder) => ({ value: binder.name, label: binder.name })),
	};
}

export function creditorByIban(accounts: IAccount[], iban: string): string {
	const normalized = iban.replace(/\s/g, "");
	const match = accounts.find(
		(account) =>
			hasClass(account, "creditor") &&
			account.BankAccounts.some((bank) => bank.iban.replace(/\s/g, "") === normalized)
	);
	return match ? String(match.kto) : "";
}

export function accountKtoById(accounts: IAccount[], id: string): string {
	if (!id) {
		return "";
	}
	const match = accounts.find((account) => account.id === id);
	return match ? String(match.kto) : "";
}
