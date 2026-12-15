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

import { useContext } from "react";
import { Instance, types } from "mobx-state-tree";
import { rootStore } from "../Stores/Root.Store";


/**
 * Definition eines Texteintrags in einer Sprache
 */
export const MultilingualText = types.map(types.string);
export type IMultilingualText = Instance<typeof MultilingualText>;

/**
 * Provide the language specific text
 * @param languageTexts multi-language text array
 * @param lang the wanted language code (default is taken fror i18n.lang)
 * @returns the language text for the given language or the unspecific language code "und" (ISO 639-3) is been used
 */
export function getLanguageText (
	languageTexts: IMultilingualText,
	lang: string = rootStore.i18nStore.lang): string {
	const text = languageTexts.get(lang) || languageTexts.get("und") || "";
	return text;
} // Union für Felder und Gruppen

/**
 * Convenience function to get the langtext function from the i18n store.
 *
 * @export
 * @returns {*}
 */
export function useLangtext () {
	const i18n = rootStore.i18nStore;
	return i18n.text;
}

const MONTHS_DE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function binderNameLabel(type: string, name: string, lang: string): string {
	if (type.toLowerCase() === "month") {
		const month = (lang.startsWith("en") ? MONTHS_EN : MONTHS_DE)[Number(name) - 1];
		return month ? `${name} - ${month}` : name;
	}
	if (!name) {
		return name;
	}
	return name.charAt(0).toLocaleUpperCase(lang.startsWith("en") ? "en" : "de-DE") + name.slice(1);
}

