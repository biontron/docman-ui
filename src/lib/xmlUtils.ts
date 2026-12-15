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

import { parseStringPromise, Builder } from "xml2js";

// Überprüft, ob ein String ein ISO-Datum ist (z.B. "2023-12-31T23:59:59Z")
function isIsoDateString(str: string): boolean {
	const isoDateRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
	return isoDateRegex.test(str);
}

// Rekursive Funktion zur Konvertierung von ISO-Datumsstrings in Date-Objekte
function convertDatesInObject(obj: any): any {
	if (typeof obj === "string" && isIsoDateString(obj)) {
		return new Date(obj); // Konvertiere ISO-Datumsstring zu Date-Objekt
	} else if (Array.isArray(obj)) {
		return obj.map(convertDatesInObject); // Wende Konvertierung rekursiv auf Array an
	} else if (typeof obj === "object" && obj !== null) {
		return Object.keys(obj).reduce((acc, key) => {
			acc[key] = convertDatesInObject(obj[key]); // Wende Konvertierung rekursiv auf Objekt an
			return acc;
		}, {} as any);
	}
	return obj;
}

// XML -> JSON Konvertierung mit Datumsumwandlung
export const xmlToJson = async (xml: string): Promise<any> => {
	try {
		const result = await parseStringPromise(xml, {
			explicitArray: false, // Verhindert unnötige Arrays bei einzelnen Elementen
			explicitRoot: false,  // Entfernt die Wurzelebene aus dem Ergebnis
			mergeAttrs: true      // Merged Attribute mit dem Parent-Objekt
		});

		// Wandelt alle ISO-Datumsstrings in Date-Objekte um
		return convertDatesInObject(result);
	} catch (error) {
		console.error("Fehler bei der XML-Konvertierung:", error);
		throw error;
	}
};

// Rekursive Funktion zur Umwandlung von Date-Objekten in ISO-Datumsstrings
function convertDatesInJson(obj: any): any {
	if (obj instanceof Date) {
		return obj.toISOString(); // Konvertiere Date zu ISO-Datumsstring
	} else if (Array.isArray(obj)) {
		return obj.map(convertDatesInJson); // Wende Konvertierung rekursiv auf Array an
	} else if (typeof obj === "object" && obj !== null) {
		return Object.keys(obj).reduce((acc, key) => {
			acc[key] = convertDatesInJson(obj[key]); // Wende Konvertierung rekursiv auf Objekt an
			return acc;
		}, {} as any);
	}
	return obj;
}

// JSON -> XML Konvertierung mit Datumsumwandlung
export const jsonToXml = (json: any): string => {
	const builder = new Builder({ headless: true, renderOpts: { pretty: false } });

	// Konvertiere alle Date-Objekte zu ISO-Datumsstrings
	const convertedJson = convertDatesInJson(json.replace("/\n/g", " "));

	// Baue XML aus JSON
	return builder.buildObject(convertedJson);
};
