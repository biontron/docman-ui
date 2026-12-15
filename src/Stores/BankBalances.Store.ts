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

import { types, flow } from "mobx-state-tree";
import api from "../lib/api";
import { Instance } from "mobx-state-tree";


export const TransactionModel = types.model({
	id: types.string,
	amount: types.number,
	paymentDetail: types.string,
	Bookings: types.maybeNull(types.frozen()), // bookings kann jeder Typ oder null sein
});

export const BalanceModel = types.model({
	date: types.Date,
	day: types.number,
	amount: types.number,
	saldo: types.number,
	Transactions: types.array(TransactionModel),
});

export const BankBalancesStore = types
	.model("BankBalancesStore", {
		tenantId: types.maybe(types.string),
		yearId: types.maybe(types.string),
		bankAccountId: types.optional(types.string, ""),
		bankName: types.optional(types.string, ""),
		unit: types.optional(types.string, "EUR"),
		saldoInitAmount: types.optional(types.number, 0),
		numberOfPaymentTasks: types.optional(types.number, 0),
		balances: types.optional(types.array(types.late(() => BalanceModel)), []),
		isLoading: types.optional(types.boolean, false),
		cacheTimestamp: types.maybe(types.Date),
		cacheDuration: types.optional(types.number, 5 * 60 * 1000), // Cache-Dauer in Millisekunden (hier: 5 Minuten)
	})
	.actions((self) => ({

		// Überprüft, ob der Cache abgelaufen ist
		isCacheExpired() {
			return (
				!self.cacheTimestamp ||
				Date.now() - self.cacheTimestamp.getTime() > self.cacheDuration
			);
		},

		load: flow(function* (tenantId: string, yearId: number, bankId: string) {
			self.isLoading = true;
			try {
				// API-Aufruf und Daten laden
				const jsonData = yield api.getBankBalances(tenantId, yearId, bankId);

				self.tenantId = jsonData.tenantId;
				self.yearId = jsonData.yearId;

				self.tenantId = jsonData.tenantId;
				self.yearId = jsonData.yearId;
				self.bankAccountId = jsonData.bankAccountId;
				self.bankName = jsonData["bank-name"];
				self.unit = jsonData.unit;
				self.saldoInitAmount = parseFloat(jsonData.saldoInitAmount);
				self.numberOfPaymentTasks = parseInt(jsonData.numberOfPaymentTasks, 10);

				// Balance-Daten verarbeiten
				self.balances = jsonData.Balances.map((balance: any) => mapBalance(balance));

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Failed to load bank balances", error);
			} finally {
				self.isLoading = false;
			}
		}),

		// Löscht die Daten im Store
		clearData() {
			self.balances.clear();
			self.cacheTimestamp = undefined;
		},
	}))
	.views((self) => ({
		get totalSaldo() {
			return self.balances.reduce((sum, balance) => sum + balance.saldo, 0);
		},
	}));

// Hilfsfunktion zum Mapping der Balance-Daten
function mapBalance(balance: any) {
	return {
		date: new Date(balance.date.concat("T00:00:00.000Z")), // Zeitstempel hinzufügen
		day: balance.day,
		amount: parseFloat(balance.amount),
		saldo: parseFloat(balance.saldo),
		Transactions: balance.Transactions.map((t: any) => ({
			id: t.id,
			amount: parseFloat(t.amount),
			paymentDetail: t.paymentDetail,
			Bookings: t.bookings || null,
		})),
	};
}

// Typescript type / interface export
export interface IBankBalancesStore extends Instance<typeof BankBalancesStore> {}
