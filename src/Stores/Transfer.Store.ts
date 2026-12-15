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

// Definiere den Typ für Transfer-Objekte in TypeScript
export type TransferType = {
	name: string;
	size: number;
	created: Date;
	hashcode: string;
	duplicate: string;
	note: string;
	metadata: string;
	intelStatus: string;
	intelMessage: string;
	intelStep: string;
	intelUpdated: string;
	intelOrigin: string;
	intelKind: string;
	intelDoctype: string;
	intelAccount: string;
	intelNumber: string;
};

// Transfer Model in mobx-state-tree
const FileModel = types.model("TransferList", {
	name: types.string,
	size: types.number,
	created: types.Date,
	hashcode: types.optional(types.string, ""),
	duplicate: types.optional(types.string, ""),
	note: types.optional(types.string, ""),
	metadata: types.optional(types.string, ""),
	intelStatus: types.optional(types.string, ""),
	intelMessage: types.optional(types.string, ""),
	intelStep: types.optional(types.string, ""),
	intelUpdated: types.optional(types.string, ""),
	intelOrigin: types.optional(types.string, ""),
	intelKind: types.optional(types.string, ""),
	intelDoctype: types.optional(types.string, ""),
	intelAccount: types.optional(types.string, ""),
	intelNumber: types.optional(types.string, ""),
});

// Transfer Store Model in mobx-state-tree
export const TransferListStoreModel = types
	.model("TransferListStore", {
		files: types.optional(types.map(FileModel), {}), // Initialisiere transfers als leere Map
		tenantId: types.maybe(types.string),
		yearId: types.maybe(types.number),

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
			self.files.clear();
			self.cacheTimestamp = undefined;
		},

		// Lädt Transfer-Daten von der API (ohne vorhandene Liste zu leeren)
		load: flow(function* (tenantId: string, yearId: number) {
			const silent = self.files.size > 0;
			if (!silent) {
				self.isLoading = true;
			}
			try {
				const jsonData = yield api.getTransfers(tenantId, yearId);

				if (!jsonData) {
					console.error("Unexpected JSON structure at 'TransferList': ", jsonData);
					throw new Error("Unexpected JSON structure at 'TransferList': invalid or missing.");
				}

				// Konvertiere JSON-Daten in TransferType-Objekte
				self.tenantId = jsonData.tenantId;
				self.yearId = jsonData.yearId;

				if (Array.isArray(jsonData.Files)) {
					const transfers: TransferType[] = jsonData.Files.map((file: any) => ({
						name: file.name,
						size: file.size,
						created: new Date(file.created.concat(".000Z")), // enshure not Timezone handling happens
						hashcode: file.hashcode || "",
						duplicate: file.duplicate || "",
						note: file.note || "",
						metadata: file.metadata || "",
						intelStatus: file.intelStatus || "",
						intelMessage: file.intelMessage || "",
						intelStep: file.intelStep || "",
						intelUpdated: file.intelUpdated || "",
						intelOrigin: file.intelOrigin || "",
						intelKind: file.intelKind || "",
						intelDoctype: file.intelDoctype || "",
						intelAccount: file.intelAccount || "",
						intelNumber: file.intelNumber || "",
					}));

					// Erstelle ein transfersObj-Objekt im richtigen Format
					const transfersObj: Record<string, typeof FileModel.Type> = {};
					transfers.forEach((transfer) => {
						transfersObj[transfer.name] = FileModel.create(transfer);
					});

					// Ersetzen der transfers Map direkt durch transfersObj
					self.files.replace(transfersObj);
				}

				self.cacheTimestamp = new Date();
			} catch (error) {
				console.error("Fehler beim Laden der 'TransferList' Daten:", error);
			} finally {
				if (!silent) {
					self.isLoading = false;
				}
			}
		}),

	}));

// Initialisierung des TransferStore
export const TransferListStore = TransferListStoreModel.create({
	files: {}, // Die transfers-Map wird als leeres Objekt initialisiert
	tenantId: undefined,
	yearId: undefined,
	isLoading: false,
	cacheTimestamp: undefined,
	cacheDuration: 5 * 60 * 1000, // Cache-Dauer
});

// Typescript Type für den TransferStore
export interface ITransferListStore extends Instance<typeof TransferListStoreModel> {}


