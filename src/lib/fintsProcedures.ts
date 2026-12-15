/** Deutsche Bezeichner für FinTS-/HBCI-Geschäftsvorfälle (High- und Lowlevel-Codes). */
export const FINTS_PROCEDURE_LABELS: Record<string, string> = {
	TAN2Step: "Zwei-Schritt-TAN",
	Saldo: "Kontosaldo abrufen",
	SaldoReq: "Kontosaldo abrufen",
	VoPCheck: "Empfängerprüfung (VoP)",
	TANMediaList: "TAN-Medienliste",
	TermUebSEPA: "Terminierte SEPA-Überweisung",
	InstUebSEPAStatus: "Status Sofortüberweisung (SEPA)",
	SammelUebSEPA: "SEPA-Sammelüberweisung",
	DauerSEPAList: "SEPA-Daueraufträge auflisten",
	UebSEPA: "SEPA-Überweisung",
	UmbSEPA: "SEPA-Umbuchung",
	WPDepotList: "Wertpapier-Depotliste",
	KUmsZeit: "Kontoumsätze (Zeitraum)",
	KUmsAll: "Kontoumsätze",
	TermUebSEPAList: "Terminierte SEPA-Überweisungen auflisten",
	TermUebSEPADel: "Terminierte SEPA-Überweisung löschen",
	LastB2BSEPA: "SEPA-Firmenlastschrift (B2B)",
	SammelLastSEPA: "SEPA-Sammellastschrift",
	KUmsZeitCamt: "Kontoumsätze camt (Zeitraum)",
	Status: "Statusprotokoll",
	SammelLastB2BSEPA: "SEPA-Firmensammellastschrift (B2B)",
	DauerSEPADel: "SEPA-Dauerauftrag löschen",
	WPDepotUms: "Wertpapier-Depotumsätze",
	LastSEPA: "SEPA-Lastschrift",
	InstUebSEPA: "SEPA-Sofortüberweisung",
	SEPAInfo: "SEPA-Kontoinformationen",
	ChangePINOld: "PIN ändern (alt)",
	ChangePIN: "PIN ändern",
	DauerSEPANew: "SEPA-Dauerauftrag anlegen",
	DauerSEPAEdit: "SEPA-Dauerauftrag ändern",
	TermSammelUebSEPA: "Terminierte SEPA-Sammelüberweisung",
	// Lowlevel-Codes (HK*/DK*)
	HKKAZ: "Kontoumsätze (Zeitraum)",
	HKCAZ: "Kontoumsätze camt (Zeitraum)",
	HKCCS: "SEPA-Überweisung",
	HKCCM: "SEPA-Sammelüberweisung",
	HKCUM: "SEPA-Umbuchung",
	HKDSE: "SEPA-Lastschrift",
	HKDSN: "SEPA-Firmenlastschrift (B2B)",
	HKCSE: "SEPA-Sammellastschrift",
	HKCSA: "Terminierte SEPA-Überweisung ändern",
	HKCSB: "Terminierte SEPA-Überweisungen abrufen",
	HKCMB: "Terminierte SEPA-Überweisungen Bestand",
	HKCME: "Terminierte SEPA-Sammelüberweisung",
	HKIPP: "Zwei-Schritt-TAN",
	HKTAN: "TAN-Verfahren",
	HKSPA: "SEPA-Kontoinformationen",
	HKUEB: "Überweisung",
	HKSAL: "Kontosaldo",
};

export function fintsProcedureLabel(code: string, fallback = ""): string {
	const key = code.trim();
	return FINTS_PROCEDURE_LABELS[key] || fallback.trim() || key || "Unbekanntes Verfahren";
}

/** name-Attribut der Bank ist oft die Segment-Version („7“, „1“). */
export function fintsProcedureVersion(name: string): string {
	const raw = name.trim();
	return /^\d+$/.test(raw) ? raw : "";
}
