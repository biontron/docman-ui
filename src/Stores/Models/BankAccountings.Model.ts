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

import { types, Instance } from "mobx-state-tree";

// SalesType Model (Feld `text` statt `#text` – zuverlässiger in MST)
export const SalesTypeModel = types.model("SalesType", {
	text: types.maybeNull(types.string),
	key: types.string,
});

/** Normalisiert SalesType aus XML/JSON zu { key, text }. */
export function normalizeSalesType(raw: unknown): { key: string; text: string | null } {
	if (raw == null || raw === "") {
		return { key: "", text: null };
	}
	if (typeof raw === "string") {
		const text = raw.trim();
		return { key: "", text: text || null };
	}
	if (typeof raw === "object") {
		const node = raw as { key?: unknown; code?: unknown; "#text"?: unknown; text?: unknown; _?: unknown };
		const key = String(node.key ?? node.code ?? "").trim();
		const text = String(node.text ?? node["#text"] ?? node._ ?? "").trim();
		return { key, text: text || null };
	}
	return { key: "", text: null };
}

// Amount Model
export const AmountModel = types.model("Amount", {
	value: types.number, // Muss ein number (decimal) sein
	type: types.enumeration("AmountType", ["DEBIT", "CREDIT"]), // Enums für Sicherheit und Klarheit
});

export const DivergentRecepientModel = types.model("DivergentRecepient", {
	type: types.optional(types.string, ""),
	"#text": types.optional(types.string, ""),
});

/** Normalisiert API-/XML-Werte zu { type, "#text" } oder null. */
export function normalizeDivergentRecepient(raw: unknown): { type: string; "#text": string } | null {
	if (raw == null || raw === "" || raw === false) {
		return null;
	}
	if (typeof raw === "string") {
		const text = raw.trim();
		return text ? { type: "", "#text": text } : null;
	}
	if (typeof raw === "object") {
		const node = raw as { type?: unknown; "#text"?: unknown; text?: unknown; _?: unknown };
		const text = String(node["#text"] ?? node.text ?? node._ ?? "").trim();
		if (!text) {
			return null;
		}
		return { type: String(node.type ?? "").trim(), "#text": text };
	}
	return null;
}

// Online Banking
export const OnlineBanking = types.model({
	Auth: types.maybeNull(
		types.model({
			PIN: types.string, // PIN als Pflichtfeld
			type: types.optional(types.string, ""), // Optionaler Typ als Attribut
		})
	),
	Hostname: types.string, // Pflichtfeld
	Port: types.optional(types.number, 0), // PositiveInteger, Port
	MessageIn: types.optional(
		types.model({
			url: types.optional(types.string, ""),
		}),
		{ url: "" }
	),
	MessageOut: types.optional(
		types.model({
			url: types.optional(types.string, ""),
		}),
		{ url: "" }
	),
	Passport: types.optional(
		types.model({
			url: types.optional(types.string, ""),
		}),
		{ url: "" }
	),
	Parameters: types.optional(
		types.array(
			types.model({
				name: types.string, // Parametername ist erforderlich
				value: types.string, // Optionaler Wert des Parameters
			})
		),
		[]
	), // Liste von Parametern
});

// BankAccounting Model
export const BankAccountingModel = types.model("BankAccounting", {
	id: types.identifier, // id ist ein Pflichtfeld
	saldoAmount: types.number, // Muss vorhanden sein (required)
	saldoTimestamp: types.maybeNull(types.Date), // Optionaler timestamp
	origin: types.optional(types.enumeration("Origin", ["FinTS", "CSV", "Manual", "Hibiscus", "MT940", "PayPal"]), "Manual"), // Enum mit vordefinierten Werten
	isStorno: types.optional(types.boolean, false), // Optionales Attribut
	isSepa: types.optional(types.boolean, false), // Optionales Attribut
	isCamt: types.optional(types.boolean, false), // Optionales Attribut
	budgetCategory: types.maybeNull(types.string), // Muss ein Token (string) sein
	SalesType: SalesTypeModel,
	BookingDate: types.Date, // Pflichtfeld
	ValueDate: types.Date, // Pflichtfeld
	Recipient: types.maybeNull(types.string),
	DivergentRecepient: types.maybeNull(DivergentRecepientModel), // Optional und mixed
	PaymentDetail: types.maybeNull(types.string),
	Usage: types.maybeNull(types.string),
	Additional: types.maybeNull(types.string),
	IBAN: types.maybeNull(types.string),
	BIC: types.maybeNull(types.string),
	MandantRef: types.maybeNull(types.string),
	CustomerRef: types.maybeNull(types.string),
	EndToEndRef: types.maybeNull(types.string),
	CreditorID: types.maybeNull(types.string),
	Primanota: types.maybeNull(types.string),
	Amount: AmountModel, // Verknüpftes AmountModel (Pflichtfeld)
	OriginalAmount: types.maybeNull(types.string),
	CurrencyUnit: types.string, // Pflichtfeld als NCName
	ExternalCosts: types.maybeNull(types.string),
	booked: types.optional(types.string, ""),
	bookedAmount: types.optional(types.string, ""),
	OnlineBanking: types.maybeNull(OnlineBanking), // Optionales OnlineBanking-Objekt
});

export interface IBankAccountingModel extends Instance<typeof BankAccountingModel> {}
