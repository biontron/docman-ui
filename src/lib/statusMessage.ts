import { rootStore } from "../Stores/Root.Store";

/** Fehlermeldung (REST oder fachlich) in der unteren Meldungszeile anzeigen. */
export function reportError(message: string) {
	const text = (message || "").trim();
	if (text) {
		rootStore.uiStore.setLastMessage(text);
	}
}

/** Fehlermeldung vollständig aufbereiten (ohne Kürzung, damit /api/...-URLs erhalten bleiben). */
export function errorText(error: unknown, fallback = "Aktion fehlgeschlagen."): string {
	const raw = error instanceof Error ? error.message : typeof error === "string" ? error : fallback;
	return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || fallback;
}

/** Fach- oder REST-Fehlertext aufbereiten und in der Meldungszeile anzeigen. */
export function reportFailure(error: unknown, fallback = "Aktion fehlgeschlagen."): string {
	const text = errorText(error, fallback);
	reportError(text);
	return text;
}
