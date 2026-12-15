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

import { types, flow, Instance } from "mobx-state-tree";
import { AccountModel, IAccount } from "./Models/AccountList.Model";
import api from "../lib/api";

// Account Store Model in mobx-state-tree
export const AccountListStoreModel = types
	.model("AccountListStore", {
		accounts: types.optional(types.map(AccountModel), {}), // Initialisiere accounts als leere Map
		tenantId: types.maybe(types.string),
		yearId: types.maybe(types.number),
		chart: types.optional(types.string, ""),
		personNumbers: types.optional(types.string, ""),
		isLoading: types.boolean,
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

		// Löscht die Daten im Store
		clearData() {
			self.accounts.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Account-Daten von der API
		load: flow(function* (tenantId: string, yearId: number) {
			self.isLoading = true;
			try {
				const jsonData = yield api.getAccounts(tenantId, yearId);

				if (!jsonData || !Array.isArray(jsonData.Account)) {
					console.error(
						`Unexpected JSON structure at 'Accountlist' (for tenant=${tenantId} year=${yearId}):`,
						jsonData
					);
					throw new Error("Unexpected JSON structure at 'AccountList': invalid or missing.");
				}

				// Convert JSON data directly into AccountModel instances
				self.tenantId = jsonData.tenantId;
				self.yearId = jsonData.yearId;
				self.chart = jsonData.chart || "";
				self.personNumbers = jsonData.personNumbers || "";

				const accountsObj: Record<string, IAccount> = {};
				jsonData.Account.forEach((accountData: any, index: number) => {
					try {
						// Lade den Snapshot direkt in das AccountModel
						const account = AccountModel.create({ ...accountData });

						// Füge den Account zum Objekt hinzu
						accountsObj[account.id] = account;
					} catch (error) {
						console.error(`Fehler beim Verarbeiten des Accounts an Index ${index} mit ID: ${accountData.id || "unbekannt"}:`, error);
					}
				});

				// Ersetzen der accounts Map direkt durch accountsObj
				self.accounts.replace(accountsObj);

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'AccountList' Daten:", error);
			} finally {
				self.isLoading = false;
			}
		}),

		setNumbering(chart: string, personNumbers: string) {
			self.chart = chart;
			self.personNumbers = personNumbers;
		},
	}))
	.views((self) => ({
		// Erstelle eine Map für die IBAN-Suche
		get ibanIndex() {
			const ibanMap = new Map();
			self.accounts.forEach((account) => {
				account.BankAccounts.forEach((bankAccount) => {
					if (bankAccount.iban) {
						ibanMap.set(bankAccount.iban, account);
					}
				});
			});
			return ibanMap;
		},

		// Methode zum schnellen Abrufen des Accounts anhand der IBAN
		findAccountByIBAN(iban: string) {
			return this.ibanIndex.get(iban) || null;
		},
	}));


// Initialisierung des AccountListStore
export const AccountListStore = AccountListStoreModel.create({
	accounts: {}, // Die accounts-Map wird als leeres Objekt initialisiert
	tenantId: undefined,
	yearId: undefined,
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den AccountListStore
export interface IAccountListStore extends Instance<typeof AccountListStoreModel> {}

