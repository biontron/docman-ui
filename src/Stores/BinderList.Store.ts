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
type BinderListType = {
	name: string;
	type: string;
	month?: string;
	files?: number;
	size?: number;
	sidecars?: number;
	empty?: boolean;
};

// Binder Model in mobx-state-tree
const BinderListModel = types.model("BinderList", {
	name: types.string,
	type: types.string,
	month: types.maybe(types.string),
	files: types.optional(types.number, 0),
	size: types.optional(types.number, 0),
	sidecars: types.optional(types.number, 0),
	empty: types.optional(types.boolean, true),
});

// Binder Store Model in mobx-state-tree
export const BinderListStoreModel = types
	.model("BinderListStore", {
		binders: types.optional(types.map(BinderListModel), {}), // Initialisiere binders als leere Map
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
			self.binders.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Binder-Daten von der API
		load: flow(function* (tenantId: string, yearId: number) {
			self.isLoading = true;
			try {
				const jsonData = yield api.getBinders(tenantId, yearId);
				// console.error("jsonData BinderList:", jsonData);

				if (!jsonData) {
					console.error("Unexpected JSON structure 'BinderList' (for tenantId=" + tenantId + " yearId=" + yearId + "): ", jsonData);
					throw new Error("Unexpected JSON structure at 'BinderList': invalid or missing.");
				}

				// Convert JSON data into BinderListType objects
				if (jsonData && Array.isArray(jsonData.Binder)) {
					const binders: BinderListType[] = jsonData.Binder.map((binder: Record<string, unknown>) => ({
						name: String(binder.name || ""),
						type: String(binder.type || ""),
						month: binder.month != null ? String(binder.month) : undefined,
						files: Number(binder.files || 0),
						size: Number(binder.size || 0),
						sidecars: Number(binder.sidecars || 0),
						empty: binder.empty !== false && binder.empty !== "false",
					}));

					// Erstelle ein bindersObj-Objekt im richtigen Format
					const bindersObj: Record<string, typeof BinderListModel.Type> = {};
					binders.forEach((binder, index) => {
						bindersObj[index] = BinderListModel.create(binder);
					});

					// Ersetzen der binders Map direkt durch bindersObj
					self.binders.replace(bindersObj);
				}

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'BinderList' Daten:", error);
			} finally {
				self.isLoading = false;
			}
		})
	}));

// Initialisierung des BinderListStore
export const BinderListStore = BinderListStoreModel.create({
	binders: {}, // Die binders-Map wird als leeres Objekt initialisiert
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den BinderListStore
export interface IBinderListStore extends Instance<typeof BinderListStoreModel> {}


