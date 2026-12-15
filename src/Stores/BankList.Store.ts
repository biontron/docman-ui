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
import { xmlToJson, jsonToXml } from "../lib/xmlUtils";
import api from "../lib/api";
import { stringify } from "querystring";

// Definiere den Typ für BankAccountDetail
type BankAccountDetailType = {
	BankName: string;
	AccountName: string;
	AccountNick: string;
	KTNR: string | null;
	BLZ: string | null;
	IBAN: string | null;
	BIC: string | null;
	UserID: string;
	CustomerID: string;
	CustomerName: string;
};

type BankStatusType = {
	saldoInitAmount: string;
	saldoClosingAmount: string;
	creditCount: string;
	creditValue: string;
	debitCount: string;
	debitValue: string;
};

// Definiere den Typ für Bank-Objekte in TypeScript
type BankListType = {
	kto: string;
	year: number; // Ursprünglich als string, wird hier zu number konvertiert
	kind?: string;
	ledgerKto?: string;
	hasOnlineBanking: boolean; // Ursprünglich als string, wird hier zu boolean konvertiert
	fetchNote: string;
	BankAccountDetail: BankAccountDetailType;
	Status: BankStatusType | null;
};

// Definiere das Modell für BankAccountDetail
const BankAccountDetailModel = types.model("BankAccountDetail", {
	BankName: types.string,
	AccountName: types.string,
	AccountNick: types.string,
	KTNR: types.maybeNull(types.string),
	BLZ: types.maybeNull(types.string),
	IBAN: types.maybeNull(types.string),
	BIC: types.maybeNull(types.string),
	UserID: types.optional(types.string, ""),
	CustomerID: types.optional(types.string, ""),
	CustomerName: types.optional(types.string, "")
});

const BankStatusModel = types.model("BankStatus", {
	saldoInitAmount: types.optional(types.string, ""),
	saldoClosingAmount: types.optional(types.string, ""),
	creditCount: types.optional(types.string, "0"),
	creditValue: types.optional(types.string, "0"),
	debitCount: types.optional(types.string, "0"),
	debitValue: types.optional(types.string, "0")
});

// Bank Model in mobx-state-tree
const BankListModel = types.model("BankList", {
	kto: types.identifier,
	kind: types.optional(types.string, "Bank"),
	ledgerKto: types.optional(types.string, ""),
	hasOnlineBanking: types.boolean,
	fetchNote: types.optional(types.string, ""),
	BankAccountDetail: BankAccountDetailModel,
	Status: types.maybeNull(BankStatusModel)
});

// Bank Store Model in mobx-state-tree
export const BankListStoreModel = types
	.model("BankListStore", {
		banks: types.optional(types.map(BankListModel), {}), // Initialisiere banks als leere Map
		tenantId: types.maybe(types.string),
		yearId: types.maybe(types.string),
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
			self.banks.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Bank-Details Daten von der API
		load: flow(function* (tenantId: string, yearId: number) {
			self.isLoading = true;
			try {
				const jsonData = yield api.getBankList(tenantId, yearId);
				// console.error("jsonData BankList:", jsonData);

				if (!jsonData) {
					console.error("Unexpected JSON structure at 'Banklist' (for tenant=" + tenantId + " year=" + yearId + "): ", jsonData);
					throw new Error("Unexpected JSON structure at 'BankList': invalid or missing.");
				}

				// Convert JSON data into BankListType objects
				self.tenantId = jsonData.tenantId;
				self.yearId = jsonData.yearId;

				if (Array.isArray(jsonData.BankAccount)) {
					const banks: BankListType[] = jsonData.BankAccount.map((bank: BankListType) => ({
						kto: bank.kto,
						year: Number(bank.year),
						kind: bank.kind || "Bank",
						ledgerKto: bank.ledgerKto || "",
						hasOnlineBanking: Boolean(bank.hasOnlineBanking),
						fetchNote: bank.fetchNote || "",
						BankAccountDetail: bank.BankAccountDetail,
						Status: bank.Status
					}));

					// Erstelle ein banksObj-Objekt im richtigen Format
					const banksObj: Record<string, typeof BankListModel.Type> = {};
					banks.forEach((bank) => {
						banksObj[bank.kto] = BankListModel.create(bank);
					});

					// Ersetzen der banks Map direkt durch banksObj
					self.banks.replace(banksObj);
				}

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'BankList' Daten:", error);
			} finally {
				self.isLoading = false;
			}
		})
	}));

// Initialisierung des BankListStore
export const BankListStore = BankListStoreModel.create({
	banks: {}, // Die banks-Map wird als leeres Objekt initialisiert
	tenantId: undefined,
	yearId: undefined,
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den BankListStore
export interface IBankListStore extends Instance<typeof BankListStoreModel> {}


