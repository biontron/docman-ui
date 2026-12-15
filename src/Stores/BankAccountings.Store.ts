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
import { BankAccountingModel, IBankAccountingModel, normalizeDivergentRecepient, normalizeSalesType } from "./Models/BankAccountings.Model";

export const BankAccountingsStoreModel = types
	.model("BankAccountingsStore", {
		tenantId: types.maybeNull(types.string),
		yearId: types.maybeNull(types.number),
		accountId: types.maybeNull(types.string),
		saldoInitAmount: types.optional(types.number, 0),
		accountings: types.array(BankAccountingModel), // Ändere dies zu einem Array

		isLoading: types.boolean,
		tableTimestamp: types.maybe(types.Date),
		cacheDuration: types.optional(types.number, 5 * 60 * 1000), // Cache-Dauer in Millisekunden
		error: types.maybeNull(types.string),
	})
	.views((self) => ({
		isTableCacheExpired() {
			return (
				!self.tableTimestamp ||
				Date.now() - self.tableTimestamp.getTime() > self.cacheDuration
			);
		},
	}))
	.actions((self) => ({
		clearData() {
			self.accountings.clear(); // Leert das Array
			self.saldoInitAmount = 0;
			self.tableTimestamp = undefined;
			self.error = null;
		},

		setBudgetCategory(accountingId: string, categoryId: string | null) {
			const row = self.accountings.find((item) => item.id === accountingId);
			if (row) {
				row.budgetCategory = categoryId && categoryId.trim() ? categoryId.trim() : null;
			}
		},

		// Laden der Bankbewegungen
		load: flow(function* (tenantId: string, yearId: number, accountId: string) {
			self.isLoading = true;
			self.error = null;

			try {
				const jsonData = yield api.getBankAccountings(tenantId, yearId, accountId);

				if (!jsonData || !Array.isArray(jsonData.Accountings?.Accounting)) {
					console.error(`Unexpected JSON structure at 'BankAccountings' (for tenant=${tenantId} year=${yearId} account=${accountId}):`,	jsonData);
					throw new Error("Unexpected JSON structure at 'BankAccountings': invalid or missing.");
				}

				self.tenantId = jsonData.tenantId;
				self.yearId = Number(jsonData.yearId);
				self.saldoInitAmount = Number(jsonData.Accountings?.saldoInitAmount) || 0;

				// Erstelle ein Array aus den API-Daten und lade es in das BankAccountingModel
				const accountings = jsonData.Accountings.Accounting.flatMap((accountingData: any) => {
					const saldoTimestamp = accountingData.saldoTimestamp
						? new Date(String(accountingData.saldoTimestamp).slice(0, 19) + ".000Z")
						: null;
					const bookingDay = String(accountingData.BookingDate || "").slice(0, 10);
					const valueDay = String(accountingData.ValueDate || "").slice(0, 10);
					const BookingDate = bookingDay ? new Date(`${bookingDay}T00:00:00.000Z`) : null;
					const ValueDate = valueDay ? new Date(`${valueDay}T00:00:00.000Z`) : null;
					try {
						return [BankAccountingModel.create({
							...accountingData,
							SalesType: normalizeSalesType(accountingData.SalesType),
							DivergentRecepient: normalizeDivergentRecepient(accountingData.DivergentRecepient),
							saldoTimestamp: saldoTimestamp && !Number.isNaN(saldoTimestamp.getTime()) ? saldoTimestamp : null,
							BookingDate,
							ValueDate,
						})];
					} catch (error) {
						console.error("Bankbewegung übersprungen", accountingData.id, error);
						return [];
					}
				});

				// Ersetze das bestehende Array mit den neuen Daten
				self.accountings.replace(accountings);
				self.tenantId = jsonData.tenantId;
				self.yearId = Number(jsonData.yearId);
				self.accountId = jsonData.accountId;
				// console.error("JSONdata " + self.accountings[1].id, JSON.stringify(accountings));

				self.tableTimestamp = new Date(); // Aktualisiere den Timestamp nach erfolgreichem Laden
			} catch (error) {
				console.error("Fehler beim Laden der 'BankAccountings' Daten:", error);
				self.error = (error as Error).message; // Fehlerzustand setzen
			} finally {
				self.isLoading = false;
			}
		}),
	}));

// Initialisiere den Store mit einem leeren Array für 'accountings'
export const BankAccountingsStore = BankAccountingsStoreModel.create({
	tenantId: undefined,
	yearId: undefined,
	accountId: null,
	saldoInitAmount: 0,
	accountings: [], // Leeres Array statt leere Map
	isLoading: false,
	error: null,
});

