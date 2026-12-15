export type RestKind = "data" | "document";

const DOCUMENT_PATH = /\.(pdf|gif|png|jpe?g|tif|tiff|xlsx?)(\?|$)/i;

/** Anzeige- und Fehlermeldungspfad immer als /api/... */
export function apiResourcePath(path: string): string {
	let value = (path || "").trim();
	const absolute = value.replace(/^https:\/(?!\/)/i, "https://").replace(/^http:\/(?!\/)/i, "http://");
	if (/^https?:\/\//i.test(absolute)) {
		try {
			const url = new URL(absolute);
			value = `${url.pathname}${url.search}`;
		} catch {
			// Der übergebene Pfad bleibt stehen.
		}
	}
	if (!value.startsWith("/")) {
		value = `/${value}`;
	}
	const apiAt = value.indexOf("/api/");
	if (apiAt >= 0) {
		return value.slice(apiAt);
	}
	if (value === "/api" || value.startsWith("/api?")) {
		return value;
	}
	if (value.startsWith("/app/") || value.startsWith("/exist-backend/")) {
		return value;
	}
	return `/api${value}`;
}

const STANDARD_BINDERS = [
	"01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12",
	"dokumente", "sonstige", "steuer", "transfer",
];

export function restKind(path: string, contentType = ""): RestKind {
	const type = contentType.toLowerCase();
	if (
		DOCUMENT_PATH.test(path)
		|| type.startsWith("image/")
		|| type.includes("pdf")
		|| type.includes("spreadsheet")
		|| type.includes("excel")
		|| type.includes("officedocument")
	) {
		return "document";
	}
	return "data";
}

export function isDocumentPath(path: string): boolean {
	return DOCUMENT_PATH.test(path);
}

export function restLabel(path: string): string {
	const bare = path.split("?")[0];
	const rules: Array<[RegExp, string]> = [
		[/\/access\/login$/, "Anmeldung"],
		[/\/access\/logout$/, "Abmeldung"],
		[/\/access\/auth$/, "Proxy-Auth"],
		[/\/users\/me$/, "Aktueller Benutzer"],
		[/\/tenants$/, "Mandanten"],
		[/\/tenants\/([^/]+)\/users\/me$/, "Mandantenrechte ($1)"],
		[/\/tenants\/([^/]+)$/, "Mandant $1"],

		[/\/years$/, "Jahre"],
		[/\/dashboard$/, "Fertigstellungsgrad"],
		[/\/binders$/, "Ablageordner"],
		[/\/binders\/([^/]+)\/documents\/([^/]+)$/, "Vorgang $2"],
		[/\/binders\/([^/]+)\/documents$/, "Vorgänge des Kontos $1"],
		[/\/binders\/([^/]+)\/?$/, "Übersicht Ordner $1"],
		[/\/accounts\/([^/]+)$/, "Konto $1"],
		[/\/accounts$/, "Konten"],
		[/\/banks$/, "Bankkonten"],
		[/\/banks\/0\/balancelist$/, "Jahressalden"],
		[/\/banks\/([^/]+)\/accountings$/, "Kontobewegungen $1"],
		[/\/banks\/([^/]+)\/balancelist$/, "Saldo $1"],
		[/\/transfer\/([^/]+)$/, "Dokument $1"],
		[/\/transfer$/, "Transfer"],
		[/\/trash$/, "Papierkorb"],
		[/\/files\/([^/]+)\/([^/]+)$/, "Unternehmensdokument $2"],
		[/\/files\/([^/]+)$/, "Unternehmensdokumente $1"],
		[/\/emails\/folders$/, "E-Mail-Ordner"],
		[/\/emails\/([^/]+)\/move$/, "E-Mail verschieben"],
		[/\/emails\/([^/]+)\/attachments\/([^/]+)/, "E-Mail-Anhang $2"],
		[/\/emails\/([^/]+)$/, "E-Mail $1"],
		[/\/emails$/, "Email Eingang"],
	];
	for (const [pattern, label] of rules) {
		const match = bare.match(pattern);
		if (match) {
			return label.replace(/\$(\d)/g, (_, index) => decodeURIComponent(match[Number(index)] || ""));
		}
	}
	return bare.replace(/^\/(?:api\/)?xml\//, "") || path;
}

export function expectedResources(tenant?: string, year?: string, binders: string[] = [], banks: string[] = []): Array<{ method: string; path: string }> {
	const items: Array<{ method: string; path: string }> = [
		{ method: "GET", path: "/xml/access/login" },
		{ method: "POST", path: "/xml/access/logout" },
		{ method: "GET", path: "/xml/users/me" },
		{ method: "GET", path: "/xml/tenants" },
		{ method: "POST", path: "/xml/tenants" },
	];
	if (!tenant) {
		return items;
	}
	items.push(
		{ method: "GET", path: `/xml/tenants/${tenant}/users/me` },
		{ method: "GET", path: `/xml/tenants/${tenant}/years` },

		{ method: "POST", path: `/xml/tenants/${tenant}/years/{year}` },
		{ method: "GET", path: `/xml/tenants/${tenant}/trash` },
		{ method: "GET", path: `/xml/tenants/${tenant}/papers` },
		{ method: "GET", path: `/xml/tenants/${tenant}/papers/{folder}` },
		{ method: "POST", path: `/xml/tenants/${tenant}/papers/{folder}` },
		{ method: "POST", path: `/xml/tenants/${tenant}/papers/{folder}/{document}/rename` },
		{ method: "POST", path: `/xml/tenants/${tenant}/papers/{folder}/{document}/trash` },
		{ method: "GET", path: `/xml/tenants/${tenant}/papers/{folder}/{document}/intelligence` },
		{ method: "POST", path: `/xml/tenants/${tenant}/papers/{folder}/{document}/intelligence` },
		{ method: "GET", path: `/xml/tenants/${tenant}/emails` },
	);
	if (!year) {
		return items;
	}
	const base = `/xml/tenants/${tenant}/years/${year}`;
	items.push(
		{ method: "GET", path: `${base}/binders` },
		{ method: "GET", path: `${base}/accounts` },
		{ method: "GET", path: `${base}/banks` },
		{ method: "GET", path: `${base}/banks/0/balancelist` },
		{ method: "GET", path: `${base}/categories` },
		{ method: "GET", path: `${base}/transfer` },
		{ method: "GET", path: `${base}/dashboard` },
		{ method: "GET", path: `${base}/alerts` },
		{ method: "GET", path: `${base}/bookings/accounts` },
		{ method: "GET", path: `${base}/bookings/sheet` },
		{ method: "POST", path: `${base}/bookings/refresh` },
	);
	const folderNames = Array.from(new Set([...STANDARD_BINDERS, ...binders]));
	for (const binder of folderNames) {
		items.push({ method: "GET", path: `${base}/binders/${encodeURIComponent(binder)}` });
		if (/^(0[1-9]|1[0-2])$/.test(binder)) {
			items.push({ method: "GET", path: `${base}/binders/${encodeURIComponent(binder)}/datev-export` });
		}
	}
	for (const bank of banks) {
		if (!bank || bank === "0") {
			continue;
		}
		items.push(
			{ method: "GET", path: `${base}/banks/${encodeURIComponent(bank)}/accountings` },
			{ method: "GET", path: `${base}/banks/${encodeURIComponent(bank)}/balancelist` },
		);
	}
	return items;
}
