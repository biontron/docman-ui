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

// Definiere den Typ für Year-Objekte in TypeScript
type YearDetailsType = {
	id: string;
};

// Year Model in mobx-state-tree
const YearDetailsModel = types.model("YearDetails", {
	id: types.string
});

// Year Store Model in mobx-state-tree
export const YearDetailsStoreModel = types
	.model("YearDetailsStore", {
		years: types.optional(types.map(YearDetailsModel), {}), // Initialisiere years als leere Map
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
			self.years.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Year-Daten von der API
		load: flow(function* (tenantId: string) {
			self.isLoading = true;
			try {
				const jsonData = yield api.getYears(tenantId);
				console.error("jsonData:", jsonData);

				if (!jsonData) {
					console.error("Unexpected JSON structure at 'YearDetails' (for tenant=" + tenantId + "): ", jsonData);
					throw new Error("Unexpected JSON structure at 'YearDetails': invalid or missing.");
				}

				// Convert JSON data into YearDetailsType objects
				if (!jsonData && Array.isArray(jsonData.Year)) {
					const years: YearDetailsType[] = jsonData.Year.map((year: string) => ({
						id: year, // Set the id field to the year string
					}));

					// Erstelle ein yearsObj-Objekt im richtigen Format
					const yearsObj: Record<string, typeof YearDetailsModel.Type> = {};
					years.forEach((year) => {
						yearsObj[year.id] = YearDetailsModel.create(year);
					});

					// Ersetzen der years Map direkt durch yearsObj
					self.years.replace(yearsObj);
				}

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'YearDetails' Daten:", error);
			} finally {
				self.isLoading = false;
			}
		})
	}));

// Initialisierung des YearDetailsStore
export const YearDetailsStore = YearDetailsStoreModel.create({
	years: {}, // Die years-Map wird als leeres Objekt initialisiert
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den YearDetailsStore
export interface IYearDetailsStore extends Instance<typeof YearDetailsStoreModel> {}


