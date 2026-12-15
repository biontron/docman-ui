import { useMatches } from "react-router-dom";

/** Params der tiefsten Route. Im Layout liegt useParams nur auf der Elternroute. */
export function useRouteParams(): Record<string, string | undefined> {
	const matches = useMatches();
	return matches.length > 0 ? matches[matches.length - 1].params : {};
}

/** Kalenderjahr in der URL (nicht „papers“ o. ä.). */
export function isCalendarYearId(yearId: string | undefined | null): boolean {
	return Boolean(yearId && /^\d{4}$/.test(yearId));
}
