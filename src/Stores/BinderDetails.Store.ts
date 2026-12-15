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

// Definiere den Typ für Binder-Objekte in TypeScript
type BinderDetailsType = {
	name: string;
	date: Date;
};

// Binder Model in mobx-state-tree
const BinderDetailsModel = types.model("BinderDetails", {
	name: types.string,
	date: types.Date,
});

// Binder Store Model in mobx-state-tree
export const BinderDetailsStoreModel = types
	.model("BinderDetailsStore", {
		processes: types.array(BinderDetailsModel),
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
			self.processes.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Binder-Daten von der API
		load: flow(function* (tenantId: string, yearId: number, binderId: string) {
			self.isLoading = true;
			try {
				const jsonData = yield api.getBinderDetails(tenantId, yearId, binderId);
				// console.error("jsonData BinderDetails:", jsonData);

				if (!jsonData) {
					console.error("Unexpected JSON structure at 'BinderDetails' (for tenant=" + tenantId + " year=" + yearId + " binder=" + binderId + "): ", jsonData);
					throw new Error("Unexpected JSON structure at 'BinderDetails': invalid or missing.");
				}

				// Convert JSON data into BinderDetailsType objects
				if (jsonData && Array.isArray(jsonData.Binder)) {

					const binders = jsonData.Accountings.Accounting.map((binder: any) => ({
						name: binder.name,
						date: binder.date
					}));

					// Ersetzen der binders Map direkt durch bindersObj
					self.processes.replace(binders);
				}

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'BinderDetails' Daten:", error);
			} finally {
				self.isLoading = false;
			}
		})
	}));

// Initialisierung des BinderDetailsStore
export const BinderDetailsStore = BinderDetailsStoreModel.create({
	processes: [],
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den BinderDetailsStore
export interface IBinderDetailsStore extends Instance<typeof BinderDetailsStoreModel> {}


