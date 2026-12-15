import React, { FormEvent, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";

export type SearchHit = {
	kind: string;
	id: string;
	binder: string;
	name: string;
	kto: string;
	folder: string;
	date: string;
	subject: string;
	from: string;
	amount: string;
	snippet: string;
	status: string;
};

export type SearchScope = "all" | "mail" | "transfer" | "binders" | "banking";

function hitsFromXml(xml: string): { q: string; count: number; hint: string; hits: SearchHit[] } {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const search = doc.getElementsByTagName("Search")[0];
	const hint = Array.from(search?.children || []).find((child) => child.localName === "Hint")?.textContent || "";
	const hits = Array.from(doc.getElementsByTagName("Hit")).map((hit) => ({
		kind: hit.getAttribute("kind") || "",
		id: hit.getAttribute("id") || "",
		binder: hit.getAttribute("binder") || "",
		name: hit.getAttribute("name") || "",
		kto: hit.getAttribute("kto") || "",
		folder: hit.getAttribute("folder") || "",
		date: hit.getAttribute("date") || "",
		subject: hit.getAttribute("subject") || "",
		from: hit.getAttribute("from") || "",
		amount: hit.getAttribute("amount") || "",
		snippet: hit.getAttribute("snippet") || "",
		status: hit.getAttribute("status") || "",
	}));
	return {
		q: search?.getAttribute("q") || "",
		count: Number(search?.getAttribute("count") || hits.length),
		hint,
		hits,
	};
}

function kindLabel(kind: string): string {
	switch (kind) {
		case "process":
			return "Vorgang";
		case "transfer":
			return "Transfer";
		case "banking":
			return "Bank";
		case "mail":
			return "E-Mail";
		default:
			return kind;
	}
}

function hitTitle(hit: SearchHit): string {
	if (hit.kind === "process") {
		return hit.name || hit.id;
	}
	if (hit.kind === "transfer") {
		return hit.name;
	}
	if (hit.kind === "banking") {
		return [hit.id, hit.amount].filter(Boolean).join(" · ");
	}
	if (hit.kind === "mail") {
		return hit.subject || hit.id;
	}
	return hit.name || hit.id || hit.snippet;
}

function hitHref(lang: string, tenantId: string, yearId: string, hit: SearchHit): string {
	const base = `/${lang}/${tenantId}/${yearId}`;
	if (hit.kind === "process" && hit.binder && hit.id) {
		return `${base}/binders/${encodeURIComponent(hit.binder)}/processes/${encodeURIComponent(hit.id)}`;
	}
	if (hit.kind === "transfer") {
		return `${base}/transfer`;
	}
	if (hit.kind === "banking" && hit.kto) {
		return `${base}/banks/${encodeURIComponent(hit.kto)}`;
	}
	if (hit.kind === "mail" && hit.id) {
		return `${base}/mail/${encodeURIComponent(hit.id)}`;
	}
	return base;
}

function searchUrl(
	tenantId: string,
	yearId: string,
	scope: SearchScope,
	q: string,
	binderId?: string,
	bankId?: string,
	folder?: string,
): string {
	const root = `/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/search`;
	const params = new URLSearchParams({ q });
	if (scope === "all") {
		params.set("scope", "all");
		return `${root}?${params}`;
	}
	if (scope === "mail") {
		if (folder) {
			params.set("folder", folder);
		}
		return `${root}/mail?${params}`;
	}
	if (scope === "transfer") {
		return `${root}/transfer?${params}`;
	}
	if (scope === "binders") {
		return `${root}/binders/${encodeURIComponent(binderId || "")}?${params}`;
	}
	if (bankId) {
		return `${root}/banks/${encodeURIComponent(bankId)}?${params}`;
	}
	return `${root}/banks?${params}`;
}

const DEFAULT_NOTES: Record<SearchScope, string> = {
	all: "Über Vorgänge, Transfer, Banken und E-Mails (inkl. Document Intelligence / Mail-Inhalt).",
	mail: "Volltext über den Mailserver (Header und Inhalt). Treffer zeigen nur Metadaten.",
	transfer: "Dateiname und Document-Intelligence (OCR-Text, Felder, Notizen).",
	binders: "Vorgänge inkl. Description, Notizen und Document Intelligence.",
	banking: "Bankbewegungen (Verwendungszweck, Empfänger, Referenzen, IBAN, …).",
};

type Props = {
	tenantId: string;
	yearId: string;
	scope: SearchScope;
	binderId?: string;
	bankId?: string;
	folder?: string;
	title?: string;
	note?: string;
};

const ResourceSearch: React.FC<Props> = ({
	tenantId,
	yearId,
	scope,
	binderId,
	bankId,
	folder,
	title,
	note,
}) => {
	const { lang = "de" } = useParams();
	const [query, setQuery] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [hint, setHint] = useState("");
	const [count, setCount] = useState<number | null>(null);
	const [hits, setHits] = useState<SearchHit[]>([]);

	async function runSearch(event?: FormEvent) {
		event?.preventDefault();
		const q = query.trim();
		if (!q) {
			setHits([]);
			setCount(null);
			setHint("Bitte einen Suchbegriff eingeben.");
			setError("");
			return;
		}
		if (scope === "binders" && !binderId) {
			setError("Ordner fehlt.");
			return;
		}
		setLoading(true);
		setError("");
		setHint("");
		try {
			const xml = await api.getText(searchUrl(tenantId, yearId, scope, q, binderId, bankId, folder));
			const parsed = hitsFromXml(xml);
			setHits(parsed.hits);
			setCount(parsed.count);
			setHint(parsed.hint);
		} catch (err) {
			setHits([]);
			setCount(null);
			setError(err instanceof Error ? err.message : "Suche fehlgeschlagen.");
		} finally {
			setLoading(false);
		}
	}

	const heading = title || (scope === "all" ? `Suche ${yearId}` : "Volltextsuche");

	return (
		<section className="year-search">
			<h3>{heading}</h3>
			<p className="year-search-note">{note || DEFAULT_NOTES[scope]}</p>
			<form className="year-search-form" onSubmit={runSearch}>
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					placeholder="Suchbegriff…"
					aria-label={heading}
				/>
				<button type="submit" disabled={loading}>
					{loading ? "…" : "Suchen"}
				</button>
			</form>
			{error ? <p className="year-search-error">{error}</p> : null}
			{hint ? <p className="year-search-note">{hint}</p> : null}
			{count !== null && !hint ? (
				<p className="year-search-note">
					{count === 0 ? `Keine Treffer für „${query.trim()}“.` : `${count} Treffer`}
				</p>
			) : null}
			{hits.length > 0 ? (
				<ul className="year-search-hits">
					{hits.map((hit, index) => (
						<li key={`${hit.kind}-${hit.id || hit.name}-${index}`}>
							<a href={hitHref(lang, tenantId, yearId, hit)}>
								<span className="year-search-kind">{kindLabel(hit.kind)}</span>
								<span className="year-search-title">{hitTitle(hit)}</span>
							</a>
							{hit.snippet ? <div className="year-search-snippet">{hit.snippet}</div> : null}
						</li>
					))}
				</ul>
			) : null}
		</section>
	);
};

export default ResourceSearch;
