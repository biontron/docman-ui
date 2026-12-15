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

// BankAccount Model
const BankAccountModel = types.model({
	name: types.optional(types.string, ""),
	iban: types.string,
	bic: types.optional(types.string, ""),
	usage: types.optional(types.string, ""),
	customerRef: types.optional(types.string, ""),
	mandateRef: types.optional(types.string, ""),
	creditorId: types.optional(types.string, ""),
	notes: types.optional(types.string, "")
});

// Contact Model
const ContactModel = types.model({
	Vorname: types.maybeNull(types.string),
	Nachname: types.maybeNull(types.string),
	Email: types.maybeNull(types.string),
	Website: types.maybeNull(types.string),
	Telefon: types.maybeNull(types.string)
});

// Accounting Model
const AccountingModel = types.model({
	openingBalance: types.string,
	closingBalance: types.string,
	debitSum: types.string,
	creditSum: types.string
});

// Person Model
export const PersonModel = types.model("Person", {
	vorname: types.optional(types.string, ""),
	nachname: types.optional(types.string, "")
});

const PaymentRuleModel = types.model("PaymentRule", {
	type: types.optional(types.string, ""),
	value: types.optional(types.string, ""),
});

// PeriodicPayment Model
export const PeriodicPaymentModel = types.model("PeriodicPayment", {
	name: types.optional(types.string, ""),
	interval: types.optional(types.string, ""),
	max: types.optional(types.number, 0),
	min: types.optional(types.number, 0),
	validFrom: types.optional(types.string, ""),
	validTill: types.optional(types.string, ""),
	description: types.optional(types.string, ""),
	rules: types.optional(types.array(PaymentRuleModel), []),
});

export const ProcessTemplateModel = types.model("ProcessTemplate", {
	otherKto: types.optional(types.string, ""),
	refId: types.optional(types.string, ""),
	transactionId: types.optional(types.string, ""),
	description: types.optional(types.string, ""),
	amount: types.optional(types.string, ""),
	unit: types.optional(types.string, "EUR"),
	taxRegion: types.optional(types.string, ""),
	taxKey: types.optional(types.string, ""),
	taxType: types.optional(types.string, ""),
	notes: types.optional(types.string, ""),
});

// Account Model
export const AccountModel = types.model({
	id: types.identifier,
	kto: types.number,
	ktoRaw: types.optional(types.string, ""),
	type: types.string,
	classes: types.string,
	contactsRef: types.optional(types.string, ""),
	banksRef: types.optional(types.string, ""),
	Name: types.string,
	Notes: types.maybeNull(types.string),
	Service: types.maybeNull(types.string),
	Company: types.maybeNull(
		types.model({
			Name: types.maybeNull(types.string)
		})
	),
	Person: types.maybeNull(
		types.model({
			Vorname: types.maybeNull(types.string),
			Nachname: types.maybeNull(types.string)
		})
	),
	Contact: types.maybeNull(ContactModel),
	CustomerID: types.maybeNull(types.string),
	BankAccounts: types.optional(types.array(BankAccountModel), []),
	ProcessTemplates: types.optional(types.array(ProcessTemplateModel), []),
	PeriodicPayments: types.optional(types.array(PeriodicPaymentModel), []),
	BudgetCategories: types.optional(types.array(types.string), []),
	Accounting: AccountingModel
});

// TypeScript-Typen aus den MobX-State-Tree Modellen ableiten
export interface IAccount extends Instance<typeof AccountModel> {}
export interface IProcessTemplate extends Instance<typeof ProcessTemplateModel> {}
export interface IBankAccount extends Instance<typeof BankAccountModel> {}
export interface IPerson extends Instance<typeof PersonModel> {}
export interface IContact extends Instance<typeof ContactModel> {}
export interface IPeriodicPayment extends Instance<typeof PeriodicPaymentModel> {}
