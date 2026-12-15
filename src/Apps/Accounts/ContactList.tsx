import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { useLangtext } from "../../lib/common";

type Tab = "stamm" | "banks";

type ContactCard = {
	id: string;
	name: string;
	alias: string;
	company: string;
	person: string;
	service: string;
	customer: string;
	email: string;
	phone: string;
	website: string;
	validFrom: string;
	validTill: string;
	banks: string[];
	accounts: string[];
	intervals: number;
	self: boolean;
	haystack: string;
};

function child(parent: Element | undefined, name: string): Element | undefined {
	return Array.from(parent?.children || []).find((node) => node.localName === name);
}

function text(parent: Element | undefined, name: string): string {
	return child(parent, name)?.textContent?.trim() || "";
}

function linksFromAccounts(xml: string): { selfIds: Set<string>; ktos: Map<string, string[]> } {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const selfIds = new Set<string>();
	const ktos = new Map<string, string[]>();
	for (const account of Array.from(doc.documentElement?.children || [])) {
		if (account.localName !== "Account") {
			continue;
		}
		const kto = account.getAttribute("kto") || "";
		const classes = account.getAttribute("classes") || "";
		const ref = (account.getAttribute("contactsRef") || "").trim()
			|| (/\b(creditor|debitor|self)\b/.test(classes) ? account.getAttribute("id") || "" : "");
		if (kto === "1" && ref) {
			selfIds.add(ref);
		}
		if (!ref || !kto) {
			continue;
		}
		const list = ktos.get(ref) || [];
		list.push(kto);
		ktos.set(ref, list);
	}
	return { selfIds, ktos };
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

function labelOf(card: ContactCard): string {
	return (card.name || card.id).trim();
}

function initialOf(label: string): string {
	const first = label.trim().charAt(0).toLocaleUpperCase("de-DE");
	if (first === "Ä") {
		return "A";
	}
	if (first === "Ö") {
		return "O";
	}
	if (first === "Ü") {
		return "U";
	}
	if (first === "ẞ") {
		return "S";
	}
	const folded = first.normalize("NFD").replace(/\p{Diacritic}/gu, "");
	return /^[A-Z]$/.test(folded) ? folded : "";
}

function partyOf(card: ContactCard): string {
	return card.company.trim() || card.person.trim();
}

function cardsFromXml(xml: string, links: { selfIds: Set<string>; ktos: Map<string, string[]> }): ContactCard[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("Contacts")[0]?.children || [])
		.filter((node) => node.localName === "Contact")
		.map((contact) => {
			const channels = Array.from(child(contact, "contacts")?.children || []).filter((node) => node.localName === "contact");
			const legacy = child(contact, "Contact");
			const channelText = (type: string) => {
				const current = channels.filter((node) => node.getAttribute("type") === type).map((node) => node.textContent?.trim() || "").filter(Boolean);
				if (current.length > 0 || !legacy) {
					return current;
				}
				if (type === "email") {
					return text(legacy, "Email").split(";").map((part) => part.trim()).filter(Boolean);
				}
				if (type === "phone") {
					return [text(legacy, "Telefon")].filter(Boolean);
				}
				if (type === "website") {
					return [text(legacy, "Website")].filter(Boolean);
				}
				return current;
			};
			const spoken = channels.filter((node) => node.getAttribute("type") === "person").map((node) => [text(node, "Vorname"), text(node, "Nachname")].filter(Boolean).join(" ")).filter(Boolean);
			const identity = [text(child(contact, "Person"), "Vorname"), text(child(contact, "Person"), "Nachname")].filter(Boolean).join(" ");
			const legacySpoken = [text(legacy, "Vorname"), text(legacy, "Nachname")].filter(Boolean).join(" ");
			const person = [identity, ...spoken, legacySpoken && legacySpoken !== identity ? legacySpoken : ""].filter(Boolean).join(", ");
			const banks = Array.from(child(contact, "BankAccounts")?.children || [])
				.filter((node) => node.localName === "BankAccount")
				.map((bank) => [bank.getAttribute("iban"), bank.getAttribute("name")].filter(Boolean).join(" "));
			const intervals = Array.from(child(contact, "PeriodicPayments")?.children || [])
				.filter((node) => node.localName === "PeriodicPayment").length;
			const id = contact.getAttribute("id") || "";
			const accounts = links.ktos.get(id) || [];
			const card: ContactCard = {
				id,
				name: text(contact, "Name"),
				alias: text(contact, "Alias"),
				company: text(child(contact, "Company"), "Name"),
				person,
				service: text(contact, "Service"),
				customer: text(contact, "CustomerID"),
				email: channelText("email").join(", "),
				phone: channelText("phone").join(", "),
				website: channelText("website").join(", "),
				validFrom: contact.getAttribute("valid-from") || "",
				validTill: contact.getAttribute("valid-till") || "",
				banks,
				accounts,
				intervals,
				self: links.selfIds.has(id),
				haystack: "",
			};
			card.haystack = [card.id, card.name, card.alias, card.company, card.person, card.service, card.customer, card.email, card.phone, ...card.banks, ...card.accounts].join(" ").toLowerCase();
			return card;
		});
}

const ContactList: React.FC = () => {
	const langtext = useLangtext();
	const { lang, tenantId, yearId } = useParams();
	const [ended, setEnded] = useState(false);
	const [tab, setTab] = useState<Tab>("stamm");
	const [query, setQuery] = useState("");
	const [letter, setLetter] = useState("");
	const [cards, setCards] = useState<ContactCard[]>([]);
	const [message, setMessage] = useState("");
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		if (!tenantId || !yearId) {
			return;
		}
		let cancelled = false;
		setLoading(true);
		const suffix = ended ? "?ended=true" : "";
		Promise.all([
			api.getText(`/xml/tenants/${tenantId}/years/${yearId}/contacts${suffix}`),
			api.getText(`/xml/tenants/${tenantId}/years/${yearId}/accounts`),
		])
			.then(([xml, accounts]) => {
				if (!cancelled) {
					setCards(cardsFromXml(xml, linksFromAccounts(accounts)));
					setMessage("");
				}
			})
			.catch((error: Error) => {
				if (!cancelled) {
					setMessage(error.message);
				}
			})
			.finally(() => {
				if (!cancelled) {
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, ended]);

	const sorted = useMemo(() => {
		return [...cards].sort((a, b) => labelOf(a).localeCompare(labelOf(b), "de", { sensitivity: "base", numeric: true }));
	}, [cards]);

	const searched = useMemo(() => {
		const needle = query.trim().toLowerCase();
		return needle ? sorted.filter((card) => card.haystack.includes(needle)) : sorted;
	}, [sorted, query]);

	const present = useMemo(() => {
		const letters = new Set<string>();
		for (const card of searched) {
			const initial = initialOf(labelOf(card));
			if (initial) {
				letters.add(initial);
			}
		}
		return letters;
	}, [searched]);

	const visible = useMemo(() => {
		if (!letter) {
			return searched;
		}
		return searched.filter((card) => initialOf(labelOf(card)) === letter);
	}, [searched, letter]);

	if (!lang || !tenantId || !yearId) {
		return <div>Parameter fehlen.</div>;
	}

	const href = (id: string) => `/${lang}/${tenantId}/${yearId}/contacts/${encodeURIComponent(id)}`;

	return (
		<div>
			<h1>Kontaktbuch</h1>
			<div className="contact-toolbar">
				<label>
					Suche
					<input value={query} onChange={(event) => setQuery(event.target.value)} />
				</label>
				<label>
					<input type="checkbox" checked={ended} onChange={(event) => setEnded(event.target.checked)} />
					Beendete einblenden
				</label>
				<a className="action-button" href={`/${lang}/${tenantId}/${yearId}/contacts/neu`}>Kontakt neu</a>
				<a className="action-button" href={`/${lang}/${tenantId}/${yearId}/contacts/proposals`}>Stammdaten-Vorschläge</a>
			</div>
			<nav className="contact-letters" aria-label="Buchstabenfilter">
				<button type="button" aria-pressed={letter === ""} onClick={() => setLetter("")}>Alle</button>
				{LETTERS.map((item) => (
					<button
						key={item}
						type="button"
						aria-pressed={letter === item}
						disabled={!present.has(item)}
						onClick={() => setLetter(letter === item ? "" : item)}
					>
						{item}
					</button>
				))}
			</nav>
			<div className="contact-tabs" role="tablist">
				{(["stamm", "banks"] as Tab[]).map((item) => (
					<button key={item} type="button" aria-pressed={tab === item} onClick={() => setTab(item)}>
						{item === "stamm" ? "Stamm" : "Bankverbindungen"}
					</button>
				))}
			</div>
			{message ? <p>{message}</p> : null}
			{loading ? <p>{langtext("general.loading")}</p> : <p>{visible.length} Einträge</p>}
			<div className="contact-grid">
				{visible.map((card) => (
					<article className={card.self ? "contact-card is-self" : "contact-card"} key={card.id}>
						<h2><a href={href(card.id)}>{labelOf(card)}</a></h2>
						{card.alias ? <p className="contact-alias">{card.alias}</p> : null}
						{partyOf(card) ? <p className="contact-party">{partyOf(card)}</p> : null}
						{tab === "stamm" ? (
							<>
								{card.self ? <p>Eigene Firma</p> : null}
								{card.service ? <p>{card.service}</p> : null}
								{card.customer ? <p>Kunde {card.customer}</p> : null}
								{card.email ? <p>{card.email}</p> : null}
								{card.phone ? <p>{card.phone}</p> : null}
								{card.website ? <p>{card.website}</p> : null}
								{card.accounts.length > 0 ? <p>Konto {card.accounts.join(", ")}</p> : null}
								{card.intervals > 0 ? <p>Zahlungsintervalle: {card.intervals}</p> : null}
								{card.validTill ? <p>bis {card.validTill}</p> : null}
							</>
						) : null}
						{tab === "banks" ? (
							card.banks.length > 0 ? card.banks.map((bank) => <p key={bank}>{bank}</p>) : <p>Keine Bankverbindung</p>
						) : null}
					</article>
				))}
			</div>
		</div>
	);
};

export default ContactList;
