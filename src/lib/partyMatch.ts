import { IAccount } from "../Stores/Models/AccountList.Model";

export type PartyHit = { id: string; name: string; alias: string; kto: string; kind: string };

function isUuid(value: string): boolean {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

export function normalizeParty(value: string): string {
	return value
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();
}

/** Rechtsformen und Füllwörter — zählen nicht als markanter Name. */
const partyNoise = new Set([
	"gmbh", "ag", "kg", "ohg", "ug", "eg", "ev", "se", "sas", "sarl", "sca", "ltd", "llc", "inc", "corp",
	"co", "cie", "und", "and", "the", "der", "die", "das", "von", "van", "europe", "europa", "eu",
	"payments", "payment", "services", "service", "group", "holding", "deutschland", "germany",
]);

function partyTokens(value: string): string[] {
	return normalizeParty(value).split(" ").filter((token) => token.length > 1);
}

function isPartyBrand(token: string): boolean {
	return token.length >= 4 && !partyNoise.has(token);
}

/** Teilstring nur bei ausreichend langem kürzeren Token — sonst trifft „ks“ auf „tankstelle“. */
function tokensLooselyMatch(left: string, right: string): boolean {
	if (left === right) {
		return true;
	}
	const shorter = left.length <= right.length ? left : right;
	const longer = left.length <= right.length ? right : left;
	return shorter.length >= 4 && longer.includes(shorter);
}

/** Fuzzy-Ähnlichkeit 0–100 für Bezeichner/ID gegen bestehende Kontakte. */
export function partyScore(query: string, target: string): number {
	const left = normalizeParty(query);
	const right = normalizeParty(target);
	if (!left || !right) {
		return 0;
	}
	if (left === right) {
		return 100;
	}
	const shorter = left.length <= right.length ? left : right;
	const longer = left.length <= right.length ? right : left;
	if (shorter.length >= 4 && longer.includes(shorter)) {
		return 85;
	}
	const leftTokens = partyTokens(query);
	const rightTokens = partyTokens(target);
	if (leftTokens.length === 0 || rightTokens.length === 0) {
		return 0;
	}
	let exact = 0;
	let partial = 0;
	let strong = 0;
	for (const token of leftTokens) {
		if (rightTokens.some((other) => other === token)) {
			exact += 1;
			if (isPartyBrand(token)) {
				strong += 1;
			}
			continue;
		}
		if (rightTokens.some((other) => tokensLooselyMatch(token, other))) {
			partial += 1;
			if (isPartyBrand(token)) {
				strong += 1;
			}
		}
	}
	const meaningfulLeft = leftTokens.filter(isPartyBrand);
	const meaningfulRight = rightTokens.filter(isPartyBrand);
	const fromQuery = ((exact + partial * 0.5) / leftTokens.length) * 80;
	const fromTarget = (exact / rightTokens.length) * 70;
	const fromBrand =
		meaningfulLeft.length > 0 && meaningfulRight.length > 0
			? (meaningfulLeft.filter((token) => meaningfulRight.includes(token)).length / meaningfulLeft.length) * 75
			: 0;
	const brand = strong > 0 ? 60 + Math.min(25, strong * 10) : 0;
	return Math.round(Math.max(fromQuery, fromTarget, fromBrand, brand));
}

export function partyCatalog(accounts: IAccount[], contactsXml: string): PartyHit[] {
	const byId = new Map<string, PartyHit>();
	for (const account of accounts) {
		const classes = `${account.classes} ${account.type}`.split(/\s+/);
		const kind = classes.includes("debitor") ? "Debitor" : classes.includes("creditor") ? "Kreditor" : "";
		const ref = (account.contactsRef || account.id || "").trim();
		if (!kind || !ref) {
			continue;
		}
		byId.set(ref.toLowerCase(), {
			id: ref,
			name: (account.Name || "").trim() || ref,
			alias: "",
			kto: String(account.kto || ""),
			kind,
		});
	}
	if (contactsXml) {
		const doc = new DOMParser().parseFromString(contactsXml, "application/xml");
		for (const node of Array.from(doc.getElementsByTagName("Contact"))) {
			const id = node.getAttribute("id") || "";
			if (!id) {
				continue;
			}
			const key = id.toLowerCase();
			const name = Array.from(node.children).find((child) => child.localName === "Name")?.textContent?.trim() || id;
			const alias = Array.from(node.children).find((child) => child.localName === "Alias")?.textContent?.trim() || "";
			const known = byId.get(key);
			if (known) {
				if (!known.name || known.name === id) {
					known.name = name;
				}
				if (alias) {
					known.alias = alias;
				}
			} else {
				byId.set(key, { id, name, alias, kto: "", kind: "Kontakt" });
			}
		}
	}
	return Array.from(byId.values());
}

export function findPartyHits(name: string, id: string, catalog: PartyHit[]): { hit: PartyHit; score: number }[] {
	const needleName = name.trim();
	const needleId = id.trim();
	if (needleName.length < 2 && (needleId.length < 2 || isUuid(needleId))) {
		return [];
	}
	return catalog
		.map((hit) => {
			const byName = needleName ? partyScore(needleName, hit.name) : 0;
			const byAlias = needleName && hit.alias ? partyScore(needleName, hit.alias) : 0;
			const byId = needleId && !isUuid(needleId) && !isUuid(hit.id)
				? Math.max(partyScore(needleId, hit.id), partyScore(needleId, hit.name))
				: 0;
			return { hit, score: Math.max(byName, byAlias, byId) };
		})
		.filter((row) => row.score >= 55)
		.sort((left, right) => right.score - left.score || left.hit.name.localeCompare(right.hit.name, "de"))
		.slice(0, 5);
}

/** Kreditoren mit kto für Shopping-Auswahl. */
export function creditorHits(query: string, catalog: PartyHit[]): { hit: PartyHit; score: number }[] {
	const creditors = catalog.filter((hit) => hit.kind === "Kreditor" && hit.kto);
	return findPartyHits(query, "", creditors);
}
