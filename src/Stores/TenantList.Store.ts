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
import authStore from "./Auth.Store";
import { stringify } from "querystring";

// Definiere den Typ für Tenant-Objekte in TypeScript
export type TenantType = {
	id: string;
	priority: number;
	name: string;
	dateFormat: string;
	currency: string;
	currencies: string;
};

// Tenant Model in mobx-state-tree
const TenantModel = types.model("TenantList", {
	id: types.identifier,
	priority: types.number,
	name: types.string,
	dateFormat: types.optional(types.string, ""),
	currency: types.optional(types.string, ""),
	currencies: types.optional(types.string, ""),
});

// Tenant Store Model in mobx-state-tree
export const TenantListStoreModel = types
	.model("TenantListStore", {
		tenants: types.optional(types.map(TenantModel), {}), // Initialisiere tenants als leere Map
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
			self.tenants.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Tenant-Daten von der API
		load: flow(function* () {
			if (!authStore.isLoggedIn()) {
				return;
			}
			self.isLoading = true;
			try {
				const jsonData = yield api.getTenants();

				if (!jsonData) {
					console.error("Unexpected JSON structure at 'TenantList': ", jsonData);
					throw new Error("Unexpected JSON structure at 'TenantList': invalid or missing.");
				}

				// Konvertiere JSON-Daten in TenantType-Objekte
				if (jsonData && Array.isArray(jsonData.Tenant)) {
					const tenants: TenantType[] = jsonData.Tenant.map((tenant: any) => ({
						id: tenant.id,
						priority: parseInt(tenant.priority, 10), // Konvertiere priority zu einer Zahl
						name: tenant.Name, // Verwende 'Name' statt 'name' aus dem JSON
						dateFormat: tenant.dateFormat || "",
						currency: tenant.currency || "",
						currencies: tenant.currencies || "",
					}));

					// Erstelle ein tenantsObj-Objekt im richtigen Format
					const tenantsObj: Record<string, typeof TenantModel.Type> = {};
					tenants.forEach((tenant) => {
						tenantsObj[tenant.id] = TenantModel.create(tenant);
					});

					// Ersetzen der tenants Map direkt durch tenantsObj
					self.tenants.replace(tenantsObj);
				}

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'TenantList' Daten:", error);
				if (error instanceof Response) {
					throw error;
				}
			} finally {
				self.isLoading = false;
			}
		}),

		// Speichert Tenant-Daten in der API
		saveTenants: flow(function* () {
			try {
				const tenantsArray = Array.from(self.tenants.values()).map((tenant) => ({
					id: tenant.id,
					priority: tenant.priority,
					name: tenant.name
				}));

				const xmlData = jsonToXml({ Tenants: { Tenant: tenantsArray } }); // JSON zu XML konvertieren
				yield fetch("https://example.xcom/api/tenants", {
					method: "PUT",
					headers: { "Content-Type": "application/xml" },
					body: xmlData,
				});
			} catch (error) {
				console.error("Fehler beim Speichern der 'TenantList' Daten:", error);
			}
		}),

		// Sortiert die Tenants nach dem Namen
		sortByName(asc: boolean) {
			// Umwandlung der tenants Map in ein Array
			const sortedTenants = Array.from(self.tenants.values()).sort((a, b) => {
				if (a.name < b.name) return asc ? -1 : 1;
				if (a.name > b.name) return asc ? 1 : -1;
				return 0;
			});

			// Aktualisiere die tenants Map mit der sortierten Reihenfolge
			self.tenants.replace(new Map(sortedTenants.map((tenant) => [tenant.id, tenant])));
		},

		applySettings(id: string, values: { name: string; priority: number; dateFormat: string; currency: string; currencies: string }) {
			const current = self.tenants.get(id);
			if (!current) {
				return;
			}
			current.name = values.name;
			current.priority = values.priority;
			current.dateFormat = values.dateFormat;
			current.currency = values.currency;
			current.currencies = values.currencies;
		},

	}));

// Initialisierung des TenantStore
export const TenantListStore = TenantListStoreModel.create({
	tenants: {}, // Die tenants-Map wird als leeres Objekt initialisiert
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den TenantStore
export interface ITenantListStore extends Instance<typeof TenantListStoreModel> {}


