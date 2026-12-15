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

import { Instance, types } from "mobx-state-tree";
import { rootStore } from "./Root.Store";

export const MessageModel = types.model({
	message: types.string,
	timestamp: types.Date
});

/**
 * Used for global error handling
 */
export const ErrorModel = types.model("ErrorModel", {
	message: types.string,
	code: types.number
});

/**
 * Baye Store with functionaliy for loading, error handling etc.
 */
export const UIStoreModel = types
	.model("UIStore", {
		messages: types.array(MessageModel),

		dateOptions: types.optional(types.frozen<Intl.DateTimeFormatOptions>(), {
			year: "numeric",
			month: "2-digit",
			day: "2-digit"
		}),
		moneyOptions: types.optional(types.frozen<Intl.NumberFormatOptions>(), {
			style: "currency",
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
			currency: "EUR"
		}),

		error: types.maybe(ErrorModel), // Optionales Error Handling
		loading: types.optional(types.boolean, false)
	})
	.actions((self) => {
		let interval: any; // Variable für das Intervall

		return {
			afterCreate() {
				// Starte das Intervall nach dem Erstellen des Stores
				interval = setInterval(() => {
					rootStore.uiStore.removeOldMessages();
				}, 5000); // Alle 5 Sekunden
			},

			beforeDestroy() {
				// Stoppe das Intervall, bevor der Store zerstört wird
				clearInterval(interval);
			},

			setLastMessage(message: string) {
				const text = (message || "").trim();
				if (!text) {
					self.messages.clear();
					return;
				}
				const last = self.messages[self.messages.length - 1];
				if (last && last.message === text) {
					last.timestamp = new Date();
					return;
				}
				self.messages.push({
					message: text,
					timestamp: new Date()
				});
			},

			clearMessages() {
				self.messages.clear();
			},

			removeOldMessages() {
				const currentTime = new Date().getTime();
				const timeLimit = 30 * 1000; // 30 Sekunden in Millisekunden

				const filteredMessages = self.messages.filter((msg) => {
					const messageTime = msg.timestamp.getTime(); // timestamp ist ein Date-Objekt
					return currentTime - messageTime <= timeLimit;
				});

				// Aktualisiere das messages-Array
				self.messages.replace(filteredMessages);
			}
		};
	});

// Typdefinition für den UIStore
export interface UIStoreInstance extends Instance<typeof UIStoreModel> {}
