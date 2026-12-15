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

import get from "lodash.get";
import { reaction } from "mobx";
import { Instance, flow, types } from "mobx-state-tree";

/**
 * This is the i18n store. It holds all the translations for the app.
 * We will support dynamic loading of translation files as well as string interpolation.
 * This is a mobX state tree adaption of the original care i18n store.
 */
export const I18NStoreModel = types.model("I18NStore", {
	availableLanguages: types.optional(types.array(types.string), ["de", "en"]),
	lang: types.optional(types.string, "de"),
	bundle: types.optional(types.map(types.frozen()), {}),
	isBundleLoaded: types.optional(types.boolean, true) // default Bundle wird automatisch geladen
}).actions(self => {

	/**
	 * Setzt die Sprache und lädt das entsprechende Sprachpaket.
	 */
	function setLanguage(lang: string) {
		const newLang = lang.substring(0, 2);

		if (self.availableLanguages.includes(newLang)) {
			self.lang = newLang;
			loadBundle();  // Sprachpaket laden, wenn die Sprache gewechselt wird
		} else {
			console.error("Invalid Language Code '" + lang + "'");
		}
	}

	/**
	 * Wird aufgerufen, nachdem der Store erstellt wurde.
	 * Lädt das Sprachpaket für die Standardsprache und reagiert auf Sprachwechsel.
	 */
	function afterAttach() {
		loadBundle();  // Lade das Bundle direkt beim Start

		reaction(() => self.lang, lang => {
			console.log("Language changed to: ", lang);
			loadBundle();  // Lade das Sprachpaket neu bei Sprachwechsel
		});
	}

	/**
	 * Lade das Sprachpaket dynamisch basierend auf der gewählten Sprache.
	 */
	const loadBundle = flow(function* () {
		try {
			// console.log("Loading language bundle for:", self.lang);
			const mod = yield import(`../i18n/${self.lang}.json`);
			// CRA/webpack liefert oft { default: {...} }, manche Bundler das Objekt direkt.
			const data = (mod && typeof mod === "object" && "default" in mod && mod.default) ? mod.default : mod;
			self.bundle.set("general", data && typeof data === "object" ? data : {});
			self.isBundleLoaded = true;
		} catch (e) {
			self.isBundleLoaded = false;
			console.error("Error loading i18N bundle: ", e);
		}
	});

	return {
		setLanguage,
		afterAttach,
		loadBundle
	};
}).views(self => ({
	text(key: string, values: Array<string|number>|{[key: string]: string|number} = {}) {
		// Zeige "Loading..." an, solange das Sprachpaket noch nicht geladen ist
		if (!self.isBundleLoaded) return `Loading ${self.lang}...`;

		const identifier = key.split(".");
		const bundle = self.bundle.get(identifier[0] ?? "general");
		const langkey = identifier.slice(1).join(".");
		const placeholderRegex = /%[%sd]/g;
		let str: string = get(bundle, langkey);

		if (typeof str !== "string") return `EI18NKEY: ${langkey}`;

		// Ersetzen von Platzhaltern wie %s, %d etc.
		if (Array.isArray(values)) {
			let i = 0;
			return str.replace(placeholderRegex, function(match) {
				if (i === values.length) return "EI18NVAL";
				switch (match) {
					case "%%":
						return "%";
					case "%s":
					case "%d": // Zahlenformatierung
						return String(values[i++]);
					default:
						return match;
				}
			});
		} else if (typeof values === "object" && values != null) {
			Object.keys(values).forEach((key) => str = str.replace(RegExp(`\\@\\@${key}\\@\\@`, "gi"), values[key] as string));
			return str;
		}

		return str;
	}
}));

// Typescript export
export interface II18NStoreModel extends Instance<typeof I18NStoreModel> {}