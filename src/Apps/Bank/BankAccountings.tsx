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


import React, { useState, useMemo, useContext, Fragment, useRef, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { courseFromMovements, resolveSaldoInit } from "../../lib/bankCourse";
import { findProcessBinder } from "../../lib/binderDocuments";
import { normalizeIban, normalizeName } from "../../lib/paymentInterval";
import { IntervalMark, loadIntervalFindings } from "../../lib/intervalFindings";
import { observer } from "mobx-react-lite";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import BankBalanceGraph from "../../Components/Bank/BankBalanceGraph.Component";
import OnlineBankingUpdateDialog from "../../Components/Bank/OnlineBankingUpdateDialog";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { IBankAccountingModel } from "../../Stores/Models/BankAccountings.Model";
import { IAccount } from "../../Stores/Models/AccountList.Model";
import api from "../../lib/api";
import { clearYearSignals } from "../../lib/yearSignals";
import { useBudgetCategories } from "../../lib/budgetCategories";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import { useTableRowSelection } from "../../lib/tableRowSelection";
import TableLegend from "../../Components/Base/TableLegend";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";
import { bankingAccountingPdfSrc } from "../../lib/bankProcess";
import ResourceSearch from "../../Components/Search/ResourceSearch";


type SortKey = "number" | "date" | "amount" | "sales" | "origin" | "recipient" | "usage" | "saldo" | "category" | "activity" | "iban" | "bic" | "customer" | "mandate" | "creditor" | "other";

function originLabel(origin: string): string {
	if (origin === "FinTS") return "FinTS";
	if (origin === "MT940") return "MT940";
	if (origin === "Hibiscus") return "Hibiscus";
	if (origin === "PayPal") return "PayPal";
	if (origin === "Manual") return "Manuell";
	if (!origin) return "sonstiges";
	return `sonstiges (${origin})`;
}

type PartyChoice = { id: string; name: string; kind: "debitor" | "creditor"; score: number; kto: number };

type MapMode = "existing" | "new";

type IntervalForm = {
	name: string;
	interval: string;
	min: string;
	max: string;
	validFrom: string;
	matchType: "SEPA_PAYMENT-DETAILS_ASCII" | "SEPA_PAYMENT-DETAILS_REGEX";
	matchText: string;
	description: string;
};

const NUMERIC_SORT: SortKey[] = ["number", "date", "amount", "saldo"];

const INTERVAL_OPTIONS = [
	{ value: "weekly", label: "wöchentlich" },
	{ value: "biweekly", label: "zweiwöchentlich" },
	{ value: "monthly", label: "monatlich" },
	{ value: "quarterly", label: "vierteljährlich" },
	{ value: "semiannual", label: "halbjährlich" },
	{ value: "annually", label: "jährlich" },
];

function customerReference(accounting: IBankAccountingModel): string {
	const customer = accounting.CustomerRef && accounting.CustomerRef !== "NONREF" ? accounting.CustomerRef : "";
	return `${accounting.EndToEndRef || ""}${customer}`;
}

function isoDate(date: Date): string {
	if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
		return "";
	}
	return date.toISOString().slice(0, 10);
}

function usageForBank(accounting: IBankAccountingModel): string {
	return [accounting.Usage, accounting.PaymentDetail].filter(Boolean).join(" / ").trim();
}

function customerRefForBank(accounting: IBankAccountingModel): string {
	return accounting.CustomerRef && accounting.CustomerRef !== "NONREF" ? accounting.CustomerRef : "";
}

function partyKindOf(account: IAccount): "debitor" | "creditor" | null {
	const classes = `${account.classes} ${account.type}`.split(/\s+/);
	if (classes.includes("debitor")) {
		return "debitor";
	}
	if (classes.includes("creditor")) {
		return "creditor";
	}
	return null;
}

function accountLabel(account: IAccount): string {
	return [
		account.Name,
		account.Company?.Name,
		[account.Person?.Vorname, account.Person?.Nachname].filter(Boolean).join(" "),
	].filter(Boolean).join(" ");
}

/** Kurzname inkl. optional Service und Kontonummer, z. B. „Amazon (Webshop) (0001)“. */
function partyLinkLabel(account: IAccount): string {
	const name = (account.Name || "").trim() || account.id;
	const service = (account.Service || "").trim();
	const kto = String(account.kto).padStart(4, "0");
	const withService = service && !name.toLowerCase().includes(`(${service.toLowerCase()})`)
		? `${name} (${service})`
		: name;
	return `${withService} (${kto})`;
}

function tokenize(value: string): string[] {
	return normalizeName(value).split(/[^a-z0-9äöüß]+/).filter((token) => token.length > 1);
}

/** Fuzzy-Ähnlichkeit für Begünstigter ↔ Debitor/Kreditor-Name bzw. Sucheingabe. */
function fuzzyScore(query: string, target: string): number {
	const left = normalizeName(query);
	const right = normalizeName(target);
	if (!left || !right) {
		return 0;
	}
	if (left === right) {
		return 100;
	}
	if (right.includes(left) || left.includes(right)) {
		return 85;
	}
	const leftTokens = tokenize(query);
	const rightTokens = tokenize(target);
	if (leftTokens.length === 0 || rightTokens.length === 0) {
		return 0;
	}
	let exact = 0;
	let partial = 0;
	for (const token of leftTokens) {
		if (rightTokens.some((other) => other === token)) {
			exact += 1;
			continue;
		}
		if (rightTokens.some((other) => other.includes(token) || token.includes(other))) {
			partial += 1;
		}
	}
	return exact * 22 + partial * 10;
}

function ensureChild(parent: Element, name: string): Element {
	const existing = Array.from(parent.children).find((child) => child.localName === name);
	if (existing) {
		return existing;
	}
	const created = parent.ownerDocument.createElement(name);
	parent.appendChild(created);
	return created;
}

function appendBankAccount(account: Element, accounting: IBankAccountingModel) {
	const banks = ensureChild(account, "BankAccounts");
	const node = account.ownerDocument.createElement("BankAccount");
	node.setAttribute("name", accounting.Recipient || "");
	node.setAttribute("iban", normalizeIban(accounting.IBAN || ""));
	node.setAttribute("bic", accounting.BIC || "");
	node.setAttribute("usage", usageForBank(accounting));
	node.setAttribute("customerRef", customerRefForBank(accounting));
	node.setAttribute("mandateRef", accounting.MandantRef || "");
	node.setAttribute("creditorId", accounting.CreditorID || "");
	node.setAttribute("notes", "");
	banks.appendChild(node);
}

function appendPeriodicPayment(account: Element, form: IntervalForm) {
	const payments = ensureChild(account, "PeriodicPayments");
	const node = account.ownerDocument.createElement("PeriodicPayment");
	ensureChild(node, "Name").textContent = form.name;
	const period = ensureChild(node, "Period");
	period.setAttribute("interval", form.interval || "monthly");
	period.setAttribute("min", "1");
	period.setAttribute("max", "1");
	if (form.min.trim()) {
		period.setAttribute("amount-min", form.min.trim());
	}
	if (form.max.trim()) {
		period.setAttribute("amount-max", form.max.trim());
	}
	if (form.validFrom.trim()) {
		period.setAttribute("valid-from", form.validFrom.trim());
	}
	ensureChild(ensureChild(node, "DocumentTemplate"), "Description").textContent = form.description.trim();
	const rules = ensureChild(node, "PaymentRules");
	if (form.matchText.trim()) {
		const rule = account.ownerDocument.createElement("PaymentRule");
		rule.setAttribute("type", form.matchType);
		rule.textContent = form.matchText.trim();
		rules.appendChild(rule);
	}
	ensureChild(node, "Notes");
	payments.appendChild(node);
}

function usageText(accounting: IBankAccountingModel): string {
	return [accounting.PaymentDetail, accounting.Usage, accounting.Additional].filter(Boolean).join(" ");
}

function intervalFromMovement(row: IBankAccountingModel, interval: string): IntervalForm {
	const amount = Math.abs(row.Amount.value);
	const amountText = Number.isFinite(amount) ? amount.toFixed(2) : "";
	const usage = usageText(row).replace(/\s+/g, " ").trim();
	const label = (row.Usage || row.Recipient || "Zahlungsintervall").trim().slice(0, 80);
	return {
		name: label || "Zahlungsintervall",
		interval,
		min: amountText,
		max: amountText,
		validFrom: isoDate(row.ValueDate) || isoDate(row.BookingDate),
		matchType: "SEPA_PAYMENT-DETAILS_ASCII",
		matchText: usage,
		description: label || usage.slice(0, 80),
	};
}

function nextPartyKto(accounts: IAccount[], kind: "debitor" | "creditor"): string {
	const used = accounts.filter((account) => partyKindOf(account) === kind).map((account) => account.kto).filter((kto) => Number.isFinite(kto));
	const fallback = kind === "debitor" ? 10000 : 70000;
	const max = used.length > 0 ? Math.max(...used) : fallback;
	return String(max + 1);
}

function partyId(name: string, kto: string): string {
	return name
		.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
		.replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue")
		.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_") || `Kto_${kto}`;
}

function createPartyDocuments(options: {
	kto: string;
	kind: "debitor" | "creditor";
	name: string;
	year: string;
	accounting: IBankAccountingModel;
	intervals: IntervalForm[];
}): { id: string; contactXml: string; accountXml: string } {
	const id = partyId(options.name, options.kto);
	const contactDoc = new DOMParser().parseFromString(
		`<?xml version="1.0" encoding="UTF-8"?><Contact id="${id}" valid-from="${options.year}-01-01"><Name></Name><Notes></Notes><BankAccounts></BankAccounts><PeriodicPayments></PeriodicPayments></Contact>`,
		"application/xml"
	);
	const contact = contactDoc.documentElement;
	ensureChild(contact, "Name").textContent = options.name;
	appendBankAccount(contact, options.accounting);
	options.intervals.forEach((form) => appendPeriodicPayment(contact, form));
	const accountDoc = new DOMParser().parseFromString(
		`<?xml version="1.0" encoding="UTF-8"?><Account id="${id}" kto="${options.kto}" type="ledger_account" classes="${options.kind}" contactsRef="${id}"><Name></Name><Notes/><BudgetCategories/><Accounting openingBalance="0" closingBalance="0" debitSum="0" creditSum="0"/></Account>`,
		"application/xml"
	);
	ensureChild(accountDoc.documentElement, "Name").textContent = options.name;
	const xml = new XMLSerializer();
	return { id, contactXml: xml.serializeToString(contact), accountXml: xml.serializeToString(accountDoc) };
}

async function loadAccountElement(tenantId: string, yearId: string, accountId: string): Promise<Element> {
	const xml = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/accounts`);
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const account = Array.from(doc.getElementsByTagName("Account")).find((node) => node.getAttribute("id") === accountId);
	if (!account) {
		throw new Error("Konto nicht gefunden.");
	}
	return account;
}

function dateNeedles(date: Date, formatted: string): string {
	if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
		return formatted;
	}
	const iso = date.toISOString().slice(0, 10);
	const [year, month, day] = iso.split("-");
	return `${formatted} ${iso} ${day}.${month}.${year} ${month}/${day}/${year}`;
}

function activityText(accounting: IBankAccountingModel): string {
	const bookedLinks = accounting.booked.split(/\s+/).filter(Boolean);
	const bookedAmount = Number(accounting.bookedAmount);
	const hasBooked = accounting.bookedAmount !== "" && Number.isFinite(bookedAmount);
	const sameSign = hasBooked && Math.sign(accounting.Amount.value) === Math.sign(bookedAmount);
	const parts = bookedLinks.map((_, index) => `Verknüpfung ${index + 1} anzeigen`);
	if (!hasBooked || bookedAmount === accounting.Amount.value || (sameSign && Math.abs(accounting.Amount.value) >= Math.abs(bookedAmount))) {
		parts.push(bookedLinks.length > 0 ? "Mit Beleg verknüpfen" : "einem Beleg zuordnen");
	}
	if (bookedLinks.length === 0) {
		parts.push("Dokument erstellen");
	}
	parts.push("Bankverbindung hinterlegen", "Zahlungsintervall anlegen");
	return parts.join(" ");
}

function moneyNeedles(value: number | string, formatted: string): string {
	const numeric = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(numeric)) {
		return formatted;
	}
	const absolute = Math.abs(numeric).toFixed(2).replace(".", ",");
	return `${formatted} ${numeric < 0 ? "-" : ""}${absolute} ${absolute} ${numeric.toFixed(2)}`;
}

const BankAccountings: React.FC = observer(() => {
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();
	const { tenantId, yearId, bankId, lang } = useParams();
	const [openingLink, setOpeningLink] = useState("");
	const [onlineUpdateOpen, setOnlineUpdateOpen] = useState(false);
	const [savingCategoryId, setSavingCategoryId] = useState("");
	const { selectedIds, selected, toggle, setVisible } = useMultiRowSelection();
	const { rowProps } = useTableRowSelection();
	const { formatJsDate, formatMoney } = useTenantDisplay(tenantId);
	const { categories: budgetCategories } = useBudgetCategories(tenantId, yearId);

	// SEPA Geschäftsvorfäll-Codes im MT-940 Kontoauszug
	const GVList = [
		{ key: "008", type:"replace", text:"Dauerauftrag an" },
		{ key: "082", type:"prefix", text:"Bargeld Einzahlung auf Konto" },
		{ key: "083", type:"prefix", text:"Bargeld Auszahlung von Konto" },
		{ key: "104", type:"fallback", text:"Einzelbuchung Soll, SEPA B2B" },
		{ key: "105", type:"replace", text:"Lastschrift von" },
		{ key: "106", type:"replace", text:"Lastschrift via Karte" },
		{ key: "107", type:"replace", text:"Lastschrift (ELV) von" },
		{ key: "108", type:"fallback", text:"Rückbelastung Soll, SEPA B2B" },
		{ key: "109", type:"fallback", text:"Rückbelastung Soll, SEPA Core" },
		{ key: "116", type:"fallback", text:"Überweisung an" },
		{ key: "118", type:"fallback", text:"Überweisung (SOFORT) an" },
		{ key: "119", type:"fallback", text:"Einzelbuchung Spende (SEPA Purpose Code: CHAR)" },
		{ key: "152", type:"fallback", text:"Einzelbuchung Dauerauftrag" },
		{ key: "153", type:"fallback", text:"Einzelbuchung Haben, Lohn, Gehalts, Rentengutschrift" },
		{ key: "154", type:"fallback", text:"Einzelbuchung Haben, Vermögenswirksame Leistungen" },
		{ key: "156", type:"fallback", text:"Einzelbuchung Haben, Überweisung öffentlicher Kassen" },
		{ key: "159", type:"fallback", text:"Retoure Haben für unanbringliche SEPA Überweisung" },
		{ key: "160", type:"fallback", text:"Rücküberweisung (wegen Rückruf)" },
		{ key: "166", type:"fallback", text:"Gutschrift von" },
		{ key: "168", type:"fallback", text:"Gutschrift INSTANT von" },
		{ key: "169", type:"replace", text:"Einzelbuchung Spende(SEPA Purpose Code: CHAR)" },
		{ key: "171", type:"fallback", text:"Einzelbuchung Haben, SEPA Core" },
		{ key: "174", type:"fallback", text:"Einzelbuchung Haben, SEPA B2B" },
		{ key: "177", type:"fallback", text:"Online Einzelbuchung Soll" },
		{ key: "181", type:"fallback", text:"Wiedergutschrift Haben, SEPA Core" },
		{ key: "184", type:"fallback", text:"Wiedergutschrift Haben, SEPA B2B" },
		{ key: "188", type:"fallback", text:"Sammler Soll [Reserviert]" },
		{ key: "189", type:"fallback", text:"Sammler Haben" },
		{ key: "191", type:"fallback", text:"Sammler Soll" },
		{ key: "192", type:"fallback", text:"Sammler Haben Core" },
		{ key: "193", type:"fallback", text:"Soll, SEPA Reversal" },
		{ key: "194", type:"fallback", text:"Sammler Haben" },
		{ key: "195", type:"fallback", text:"Sammler Soll, SEPA Core" },
		{ key: "196", type:"fallback", text:"Sammler Haben, SEPA B2B" },
		{ key: "197", type:"fallback", text:"Sammler Soll, SEPA B2B" },
		{ key: "801", type:"fallback", text:"Scheckkarte" },
		{ key: "802", type:"fallback", text:"Scheckheft" },
		{ key: "803", type:"fallback", text:"Depotverwahrung" },
		{ key: "804", type:"fallback", text:"Dauerauftragsgebühren" },
		{ key: "805", type:"fallback", text:"Abschluß" },
		{ key: "806", type:"fallback", text:"Porto/Zustellgebühren" },
		{ key: "807", type:"fallback", text:"Preise/Spesen" },
		{ key: "808", type:"fallback", text:"Gebühren" },
		{ key: "809", type:"fallback", text:"Provisionen" },
		{ key: "810", type:"fallback", text:"Mahngebühren" },
		{ key: "811", type:"fallback", text:"Kreditkosten" },
		{ key: "812", type:"fallback", text:"Stundungszinsen" },
		{ key: "813", type:"fallback", text:"Disagio" },
		{ key: "814", type:"fallback", text:"Zinsen" },
		{ key: "815", type:"fallback", text:"Kapitalisierte Zinsen" },
		{ key: "816", type:"fallback", text:"Zinssatzänderung" },
		{ key: "817", type:"fallback", text:"Zinsberichtigung" },
		{ key: "818", type:"fallback", text:"Abbuchung" },
		{ key: "819", type:"fallback", text:"Bezüge" },
		{ key: "820", type:"fallback", text:"Übertrag" },
		{ key: "821", type:"fallback", text:"Telefon" },
		{ key: "822", type:"fallback", text:"Auszahlplan" },
		{ key: "823", type:"fallback", text:"Festgeld" },
		{ key: "824", type:"fallback", text:"Leihgeld" },
		{ key: "825", type:"fallback", text:"Universaldarlehn" },
		{ key: "826", type:"fallback", text:"Dynamisches Sparen" },
		{ key: "827", type:"fallback", text:"Überschußsparen" },
		{ key: "828", type:"fallback", text:"Sparbrief" },
		{ key: "829", type:"fallback", text:"Sparplan" },
		{ key: "830", type:"fallback", text:"Bonus" },
		{ key: "831", type:"fallback", text:"Alte Rechnung" },
		{ key: "832", type:"fallback", text:"Hypothek" },
		{ key: "833", type:"fallback", text:"Cash Concentrating-Buchung Hauptkonten" },
		{ key: "834", type:"fallback", text:"Cash Concentrating-Avisenformation für Nebenkosten" },
		{ key: "835", type:"prefix", text:"Sonstige" },
		{ key: "836", type:"fallback", text:"Reklamationsbuchung" },
		{ key: "899", type:"fallback", text:"Storno" },
		{ key: "999", type:"fallback", text:"Sonstiges" }
	];

	// GVList als Map umwandeln
	const GVMap = useMemo(() => {
		return GVList.reduce((acc, gv) => {
			acc[gv.key] = gv; // Verwende den key als Schlüssel in der Map
			return acc;
		}, {} as Record<string, typeof GVList[0]>); // Typisierung für den reduzierten Rückgabewert
	}, []);

	const [query, setQuery] = useState("");
	const [sortKey, setSortKey] = useState<SortKey>("number");
	const [sortDesc, setSortDesc] = useState(true);
	const [mapFor, setMapFor] = useState<IBankAccountingModel | null>(null);
	const [mapMode, setMapMode] = useState<MapMode>("existing");
	const [partyQuery, setPartyQuery] = useState("");
	const [partyPick, setPartyPick] = useState("");
	const [newPartyName, setNewPartyName] = useState("");
	const [newPartyKto, setNewPartyKto] = useState("");
	const [newPartyKind, setNewPartyKind] = useState<"debitor" | "creditor">("creditor");
	const [selectedIntervalIds, setSelectedIntervalIds] = useState<string[]>([]);
	const [mapIntervalType, setMapIntervalType] = useState("monthly");
	const [mapError, setMapError] = useState("");
	const [mapping, setMapping] = useState(false);
	const mapDialog = useRef<HTMLDialogElement>(null);
	const [intervalFor, setIntervalFor] = useState<{ accounting: IBankAccountingModel; account: IAccount } | null>(null);
	const [intervalForm, setIntervalForm] = useState<IntervalForm>({
		name: "",
		interval: "monthly",
		min: "",
		max: "",
		validFrom: "",
		matchType: "SEPA_PAYMENT-DETAILS_ASCII",
		matchText: "",
		description: "",
	});
	const [intervalError, setIntervalError] = useState("");
	const [savingInterval, setSavingInterval] = useState(false);
	const intervalDialog = useRef<HTMLDialogElement>(null);

	const chooseSort = (key: SortKey) => {
		if (sortKey === key) {
			setSortDesc((current) => !current);
			return;
		}
		setSortKey(key);
		setSortDesc(NUMERIC_SORT.includes(key));
	};

	const salesKeyOf = (accounting: IBankAccountingModel) => {
		const raw = String(accounting.SalesType?.key || "").trim();
		if (!raw) {
			return "";
		}
		if (/^\d+$/.test(raw)) {
			return raw.padStart(3, "0");
		}
		return raw;
	};

	const salesTypeTextOf = (accounting: IBankAccountingModel) => {
		const sales = accounting.SalesType as { text?: string | null; "#text"?: string | null } | null | undefined;
		return String(sales?.text || sales?.["#text"] || "").trim();
	};

	const salesLabel = (accounting: IBankAccountingModel) => {
		const salesTypeKey = salesKeyOf(accounting);
		const salesTypeText = salesTypeTextOf(accounting);
		const gv = salesTypeKey ? GVMap[salesTypeKey] : undefined;
		// Gespeicherter SalesType-Text (Hibiscus/SEPA, z. B. „SEPA Credit Transfer (Einzelbuchung-Soll)“) hat Vorrang
		if (salesTypeText) {
			if (gv?.type === "prefix") {
				return `${gv.text}: ${salesTypeText}`;
			}
			return salesTypeText;
		}
		return gv?.text || salesTypeKey;
	};

	const sequenceAccountings = useMemo(() => {
		const indexed = rootStore!.bankAccountingsStore.accountings.map((accounting, number) => ({ accounting, number }));
		const needle = query.trim().toLowerCase();
		const filtered = needle
			? indexed.filter(({ accounting, number }) => {
				const iban = (accounting.IBAN || "").replace(/\s/g, "");
				const booked = accounting.bookedAmount !== "" && Number.isFinite(Number(accounting.bookedAmount))
					? moneyNeedles(Number(accounting.bookedAmount), formatMoney(Number(accounting.bookedAmount), accounting.CurrencyUnit))
					: "";
				const haystack = [
					String(number + 1),
					dateNeedles(accounting.ValueDate, formatJsDate(accounting.ValueDate)),
					dateNeedles(accounting.BookingDate, formatJsDate(accounting.BookingDate)),
					moneyNeedles(accounting.Amount.value, formatMoney(accounting.Amount.value, accounting.CurrencyUnit)),
					booked,
					salesLabel(accounting),
					accounting.budgetCategory,
					accounting.Recipient,
					accounting.DivergentRecepient?.["#text"],
					accounting.PaymentDetail,
					accounting.Usage,
					accounting.Additional,
					iban,
					iban.replace(/(.{4})/g, "$1 "),
					customerReference(accounting),
					accounting.MandantRef,
					accounting.CreditorID,
				].join(" ").toLowerCase();
				return haystack.includes(needle);
			})
			: indexed;
		const direction = sortDesc ? -1 : 1;
		const textOf = (accounting: IBankAccountingModel) => {
			if (sortKey === "sales") {
				return salesLabel(accounting);
			}
			if (sortKey === "origin") {
				return originLabel(accounting.origin || "");
			}
			if (sortKey === "recipient") {
				return accounting.Recipient || "";
			}
			if (sortKey === "usage") {
				return usageText(accounting);
			}
			if (sortKey === "category") {
				return accounting.budgetCategory || "";
			}
			if (sortKey === "activity") {
				return activityText(accounting);
			}
			if (sortKey === "other") {
				return accounting.ExternalCosts ? `Externe Kosten: ${formatMoney(accounting.ExternalCosts, accounting.CurrencyUnit)}` : "";
			}
			if (sortKey === "iban") {
				return (accounting.IBAN || "").replace(/\s/g, "");
			}
			if (sortKey === "bic") {
				return accounting.BIC || "";
			}
			if (sortKey === "customer") {
				return customerReference(accounting);
			}
			if (sortKey === "mandate") {
				return accounting.MandantRef || "";
			}
			return accounting.CreditorID || "";
		};
		return [...filtered].sort((left, right) => {
			let diff = 0;
			if (sortKey === "number") {
				diff = left.number - right.number;
			} else if (sortKey === "date") {
				diff = left.accounting.ValueDate.getTime() - right.accounting.ValueDate.getTime()
					|| left.accounting.BookingDate.getTime() - right.accounting.BookingDate.getTime();
			} else if (sortKey === "amount") {
				diff = left.accounting.Amount.value - right.accounting.Amount.value;
			} else if (sortKey === "saldo") {
				diff = left.accounting.saldoAmount - right.accounting.saldoAmount;
			} else {
				const leftText = textOf(left.accounting).replace(/\s+/g, " ").trim();
				const rightText = textOf(right.accounting).replace(/\s+/g, " ").trim();
				if (!leftText && !rightText) {
					return left.number - right.number;
				}
				if (!leftText) {
					return 1;
				}
				if (!rightText) {
					return -1;
				}
				diff = leftText.localeCompare(rightText, "de", { sensitivity: "base", numeric: true });
			}
			return diff === 0 ? left.number - right.number : diff * direction;
		});
	}, [query, sortKey, sortDesc, rootStore, rootStore!.bankAccountingsStore.accountings, GVMap, formatJsDate, formatMoney]);

	// Memoized GV-Texte für die gesamte Liste
	const salesTypeNodes = useMemo(() => {
		return rootStore!.bankAccountingsStore.accountings.reduce((acc, accounting) => {
			acc[accounting.id] = mapSalesTypeWithGV(salesKeyOf(accounting), salesTypeTextOf(accounting));
			return acc;
		}, {} as Record<string, React.ReactNode>);
	}, [rootStore!.bankAccountingsStore.accountings, GVMap]);

	const accountsArray = Array.from(rootStore!.accountListStore.accounts.values());
	const movementsLoading = rootStore!.bankAccountingsStore.isLoading || rootStore!.accountListStore.isLoading;
	const [intervalMarks, setIntervalMarks] = useState<Record<string, IntervalMark>>({});
	useEffect(() => {
		if (!tenantId || !yearId || movementsLoading) {
			return;
		}
		let cancelled = false;
		loadIntervalFindings(tenantId, yearId)
			.then((value) => {
				if (!cancelled) {
					setIntervalMarks(value.marksByPayment);
				}
			})
			.catch(() => {
				if (!cancelled) {
					setIntervalMarks({});
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, movementsLoading, rootStore!.bankAccountingsStore.accountings.length]);
	/** Nur Debitor/Kreditor mit hinterlegter IBAN – Grundlage für Mapping- und Intervall-Buttons. */
	const partyByIban = useMemo(() => {
		return accountsArray.reduce((acc, account) => {
			if (!partyKindOf(account)) {
				return acc;
			}
			account.BankAccounts.forEach((bankAccount) => {
				const iban = normalizeIban(bankAccount.iban || "");
				if (iban) {
					acc[iban] = account;
				}
			});
			return acc;
		}, {} as Record<string, IAccount>);
	}, [accountsArray]);

	const preferredMapKind = mapFor
		? (mapFor.Amount.value >= 0 ? "debitor" : "creditor")
		: "creditor";

	const partyChoices = useMemo(() => {
		if (!mapFor) {
			return [] as PartyChoice[];
		}
		const preferred = preferredMapKind;
		const needle = partyQuery.trim();
		const recipient = mapFor.Recipient || "";
		return accountsArray
			.flatMap((account) => {
				const kind = partyKindOf(account);
				if (!kind) {
					return [];
				}
				const name = accountLabel(account) || account.id;
				const recipientScore = fuzzyScore(recipient, name);
				const searchScore = needle
					? Math.max(fuzzyScore(needle, name), fuzzyScore(needle, String(account.kto)), normalizeName(name).includes(normalizeName(needle)) ? 50 : 0)
					: 0;
				if (needle && searchScore < 8 && !String(account.kto).includes(needle)) {
					return [];
				}
				const score = recipientScore + (needle ? searchScore : 0) + (kind === preferred ? 12 : 0);
				return [{ id: account.id, name, kind, score, kto: account.kto } as PartyChoice];
			})
			.sort((left, right) => {
				const leftPreferred = left.kind === preferred ? 1 : 0;
				const rightPreferred = right.kind === preferred ? 1 : 0;
				return rightPreferred - leftPreferred || right.score - left.score || left.name.localeCompare(right.name);
			});
	}, [mapFor, partyQuery, accountsArray, preferredMapKind]);

	const sameIbanMovements = useMemo(() => {
		if (!mapFor) {
			return [] as IBankAccountingModel[];
		}
		const iban = normalizeIban(mapFor.IBAN || "");
		if (!iban) {
			return [];
		}
		return rootStore!.bankAccountingsStore.accountings.filter((row) => normalizeIban(row.IBAN || "") === iban);
	}, [mapFor, rootStore]);

	const openMapDialog = (accounting: IBankAccountingModel) => {
		const preferred = accounting.Amount.value >= 0 ? "debitor" : "creditor";
		const recipient = (accounting.Recipient || "").trim();
		let best: PartyChoice | null = null;
		for (const account of accountsArray) {
			const kind = partyKindOf(account);
			if (!kind) {
				continue;
			}
			const name = accountLabel(account) || account.id;
			const score = fuzzyScore(recipient, name) + (kind === preferred ? 12 : 0);
			if (!best || score > best.score) {
				best = { id: account.id, name, kind, score, kto: account.kto };
			}
		}
		const hasSuggestion = Boolean(best && best.score >= 20);
		setMapFor(accounting);
		setMapMode(hasSuggestion ? "existing" : "new");
		setPartyQuery(recipient);
		setPartyPick(hasSuggestion && best ? best.id : "");
		setNewPartyName(recipient || "Neuer Kontoinhaber");
		setNewPartyKind(preferred);
		setNewPartyKto(nextPartyKto(accountsArray, preferred));
		setSelectedIntervalIds(
			rootStore!.bankAccountingsStore.accountings
				.filter((row) => normalizeIban(row.IBAN || "") === normalizeIban(accounting.IBAN || ""))
				.map((row) => row.id)
		);
		setMapIntervalType("monthly");
		setMapError("");
		mapDialog.current?.showModal();
	};

	const toggleIntervalId = (id: string) => {
		setSelectedIntervalIds((current) => (
			current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
		));
	};

	const saveMap = async () => {
		if (!mapFor || !tenantId || !yearId) {
			return;
		}
		const iban = normalizeIban(mapFor.IBAN || "");
		if (!iban) {
			setMapError("Die Bewegung hat keine IBAN.");
			return;
		}
		const intervals = sameIbanMovements
			.filter((row) => selectedIntervalIds.includes(row.id))
			.map((row) => intervalFromMovement(row, mapIntervalType));

		setMapping(true);
		setMapError("");
		try {
			if (mapMode === "new") {
				const kto = newPartyKto.trim();
				const name = newPartyName.trim();
				if (!kto || !name) {
					setMapError("Name und Kontonummer sind erforderlich.");
					return;
				}
				const documents = createPartyDocuments({
					kto,
					kind: newPartyKind,
					name,
					year: yearId,
					accounting: mapFor,
					intervals,
				});
				if (accountsArray.some((account) => String(account.kto) === kto || account.id === documents.id)) {
					setMapError("Kontonummer oder Id ist bereits vergeben.");
					return;
				}
				await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(documents.id)}`, documents.contactXml);
				await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(documents.id)}`, documents.accountXml);
			} else {
				if (!partyPick) {
					setMapError("Zuerst einen Debitor / Kreditor wählen.");
					return;
				}
				const account = await loadAccountElement(tenantId, yearId, partyPick);
				const banks = Array.from(account.getElementsByTagName("BankAccount"));
				const already = banks.some((node) => normalizeIban(node.getAttribute("iban") || "") === iban);
				if (already) {
					setMapError("Diese IBAN ist an diesem Konto bereits hinterlegt.");
					return;
				}
				appendBankAccount(account, mapFor);
				intervals.forEach((form) => appendPeriodicPayment(account, form));
				await api.putRawXml(
					`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(partyPick)}`,
					new XMLSerializer().serializeToString(account)
				);
			}
			rootStore!.accountListStore.clearData();
			clearYearSignals(tenantId, yearId);
			await rootStore!.accountListStore.load(tenantId, Number(yearId));
			mapDialog.current?.close();
		} catch (error) {
			setMapError(error instanceof Error ? error.message : String(error));
		} finally {
			setMapping(false);
		}
	};

	const openIntervalDialog = (accounting: IBankAccountingModel, account: IAccount) => {
		setIntervalFor({ accounting, account });
		setIntervalForm(intervalFromMovement(accounting, "monthly"));
		setIntervalError("");
		intervalDialog.current?.showModal();
	};

	const saveInterval = async () => {
		if (!intervalFor || !tenantId || !yearId) {
			return;
		}
		if (!intervalForm.name.trim() || !intervalForm.interval) {
			setIntervalError("Bezeichnung und Intervall sind erforderlich.");
			return;
		}
		setSavingInterval(true);
		setIntervalError("");
		try {
			const account = await loadAccountElement(tenantId, yearId, intervalFor.account.id);
			appendPeriodicPayment(account, {
				...intervalForm,
				name: intervalForm.name.trim(),
			});
			await api.putRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(intervalFor.account.id)}`,
				new XMLSerializer().serializeToString(account)
			);
			rootStore!.accountListStore.clearData();
			clearYearSignals(tenantId, yearId);
			await rootStore!.accountListStore.load(tenantId, Number(yearId));
			intervalDialog.current?.close();
		} catch (error) {
			setIntervalError(error instanceof Error ? error.message : String(error));
		} finally {
			setSavingInterval(false);
		}
	};

	/** Umsatzart: gespeicherter SalesType-Text (SEPA/Hibiscus) bevorzugen; GV nur als Prefix/Fallback. */
	function mapSalesTypeWithGV(salesTypeKey: string, salesTypeText: string): React.ReactNode {
		const gv = salesTypeKey ? GVMap[salesTypeKey] : undefined;
		const text = salesTypeText.trim();
		let content: React.ReactNode = null;
		if (text) {
			content = gv?.type === "prefix" ? <>{gv.text}: {text}</> : text;
		} else if (gv) {
			content = gv.text;
		} else if (salesTypeKey) {
			content = salesTypeKey;
		}
		return content ? <span className="muted-text">{content}</span> : null;
	}

	if (rootStore!.bankAccountingsStore.error) {
		return <div>{rootStore!.bankAccountingsStore.error}</div>;
	}

	const courseMovements = !movementsLoading
		? rootStore!.bankAccountingsStore.accountings.map((accounting) => ({
			valueDate: Number.isNaN(accounting.ValueDate.getTime()) ? "" : accounting.ValueDate.toISOString().slice(0, 10),
			amount: accounting.Amount.value,
			costs: Number(accounting.ExternalCosts) || 0,
			id: accounting.id,
			paymentDetail: accounting.PaymentDetail || "",
			saldoAmount: accounting.saldoAmount,
		}))
		: [];
	const saldoInit = resolveSaldoInit(rootStore!.bankAccountingsStore.saldoInitAmount, courseMovements);
	const coursePoints = !movementsLoading
		? courseFromMovements(Number(yearId), saldoInit, courseMovements)
		: [];
	const firstMovement = !movementsLoading ? rootStore!.bankAccountingsStore.accountings[0] : undefined;
	const stores = !movementsLoading ? [{
		bankAccountId: bankId || "",
		bankName: bankId || "",
		saldoInitAmount: saldoInit,
		unit: firstMovement?.CurrencyUnit || "EUR",
		isLoading: false,
		tenantId,
		yearId,
		balances: coursePoints.map((point) => ({
			day: point.day,
			saldo: point.saldo,
			date: new Date(`${point.date}T00:00:00Z`),
			Transactions: point.transactions,
		})),
	}] : [];
	const visibleAccountings = movementsLoading ? [] : sequenceAccountings;

	const sortHeader = (key: SortKey, label: string) => (
		<button type="button" className="mail-sort" aria-pressed={sortKey === key} onClick={() => chooseSort(key)}>
			{label}{sortKey === key ? (sortDesc ? " ▼" : " ▲") : ""}
		</button>
	);

	const bank = bankId ? rootStore?.bankListStore.banks.get(bankId) : undefined;
	const hasOnlineBanking = bank?.hasOnlineBanking === true;
	const bankLabel = bank
		? (bank.BankAccountDetail.AccountNick || bank.BankAccountDetail.AccountName || bank.kto)
		: (bankId || "");

	return (
		<Fragment>
			{tenantId && yearId && bankId ? (
				<ResourceSearch
					tenantId={tenantId}
					yearId={yearId}
					scope="banking"
					bankId={bankId}
					title={`Bank-Volltextsuche (Konto ${bankId})`}
				/>
			) : null}
			{tenantId && yearId && bankId && hasOnlineBanking ? (
				<ul className="bank-nav">
					<li>
						<button type="button" className="action-button" onClick={() => setOnlineUpdateOpen(true)}>
							per Onlinebanking aktualisieren…
						</button>
					</li>
				</ul>
			) : null}
			{movementsLoading
				? <p className="bank-course-wait">Kontoverlauf wird geladen</p>
				: stores.length > 0
					? <BankBalanceGraph stores={stores}/>
					: null}

			<h2>Kontoauszug / Liste aller Bankbewegungen</h2>
			<div className="bank-filter">
				<label>
					Suche in #, Datum, Betrag, Begünstigtem, Verwendungszweck, IBAN, Kundenreferenz, Mandatsreferenz oder Gläubiger-ID
					<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} disabled={movementsLoading} />
				</label>
				<button type="button" onClick={() => setQuery("")} disabled={movementsLoading}>Suche löschen</button>
				<span>{movementsLoading ? "…" : `${visibleAccountings.length} von ${rootStore!.bankAccountingsStore.accountings.length}`}</span>
			</div>
			{!movementsLoading && rootStore!.bankAccountingsStore.accountings.length === 0 ? <p>Keine Kontobewegungen.</p> : null}
			{!movementsLoading && rootStore!.bankAccountingsStore.accountings.length > 0 && visibleAccountings.length === 0 ? <p>Keine Kontobewegungen für diese Suche.</p> : null}
			<table className="bank-movements">
				<thead>
					<tr>
						<th className="col-select">
							<input
								type="checkbox"
								aria-label="Alle sichtbaren Zeilen"
								checked={visibleAccountings.length > 0 && visibleAccountings.every(({ accounting }) => selected(accounting.id))}
								onChange={(event) => setVisible(visibleAccountings.map(({ accounting }) => accounting.id), event.target.checked)}
							/>
						</th>
						<th>{sortHeader("number", "#")}</th>
						<th>{sortHeader("date", "Datum")}</th>
						<th>{sortHeader("amount", "Betrag")}</th>
						<th>{sortHeader("recipient", "Begünstigter / Auftraggeber")}</th>
						<th>{sortHeader("usage", "Verwendungszweck")}</th>
						<th>{sortHeader("saldo", "Saldo")}</th>
						<th>{sortHeader("sales", "Umsatzart")}</th>
						<th>{sortHeader("origin", "Herkunft")}</th>
						<th className="col-category">Zuordnungen</th>
						<th>{sortHeader("category", "Kategorie")}</th>
						<th className="col-activity">{sortHeader("activity", "Aktivität")}</th>
						<th>{sortHeader("iban", "IBAN")}</th>
						<th>{sortHeader("bic", "BIC")}</th>
						<th>{sortHeader("customer", "Kundenreferenz")}</th>
						<th>{sortHeader("mandate", "Mandatsreferenz")}</th>
						<th>{sortHeader("creditor", "Gläubiger ID")}</th>
						<th>{sortHeader("other", "Sonstiges")}</th>
					</tr>
				</thead>
				<tbody>
					{visibleAccountings.map(({ accounting, number: originalIndex }, index) => {
						const previous = originalIndex > 0 ? rootStore!.bankAccountingsStore.accountings[originalIndex - 1] : undefined;
						const previousSaldo = !previous
							? 0.0 // initialSaldo, TODO: muss aus dem Kontoblatt entnommen werden
							: previous.saldoAmount;

						let saldoStatus = "Invalid"; // Standardmäßig als Invalid gesetzt

						if (isNaN(Number(accounting.Amount.value))) {
							saldoStatus = "Invalid";
						} else if (isNaN(Number(accounting.saldoAmount))) {
							saldoStatus = "NoTrust";
						} else if (previous && isNaN(Number(previous.saldoAmount))) {
							saldoStatus = "NoTrust";
						} else if (
							(
								previousSaldo +
								accounting.Amount.value
							).toFixed(2) === accounting.saldoAmount.toFixed(2)
						) {
							saldoStatus = "Trusted";
						} else {
							saldoStatus = "Invalid";
						}

						const movementIban = normalizeIban(accounting.IBAN || "");
						const mappedParty = movementIban ? partyByIban[movementIban] : undefined;
						const account = mappedParty;
						const accountSection = "accounts";
						const bookedAmount = Number(accounting.bookedAmount);
						const hasBooked = accounting.bookedAmount !== "" && Number.isFinite(bookedAmount);
						const bankAmount = accounting.Amount.value;
						const sameSign = hasBooked && Math.sign(bankAmount) === Math.sign(bookedAmount);
						const bookedLinks = accounting.booked.split(/\s+/).filter(Boolean);
						const bookingComplete = hasBooked && bookedAmount === bankAmount;
						const bookingOver = hasBooked && (!sameSign || Math.abs(bookedAmount) > Math.abs(bankAmount));
						const categoryBg = bookingComplete
							? "#33cc33"
							: bookingOver
								? "#ee6611"
								: "#ee9a49";
						const canAssignMore = !hasBooked || bookingComplete || (sameSign && Math.abs(bankAmount) >= Math.abs(bookedAmount));
						// Ohne Debitor-/Kreditor-IBAN-Mapping nur Zuordnung anbieten; Intervall erst danach.
						const canMapIban = Boolean(movementIban) && !mappedParty;
						const openBooked = async (processId: string) => {
							if (!tenantId || !yearId || !lang || openingLink) {
								return;
							}
							setOpeningLink(processId);
							const month = String(accounting.ValueDate.getMonth() + 1).padStart(2, "0");
							const binder = await findProcessBinder(tenantId, yearId, processId, month);
							setOpeningLink("");
							if (!binder) {
								rootStore?.uiStore.setLastMessage(`Der Vorgang ${processId} wurde in keinem Ordner gefunden.`);
								return;
							}
							navigate(`/${lang}/${tenantId}/${yearId}/binders/${encodeURIComponent(binder)}/processes/${encodeURIComponent(processId)}`);
						};
						const assignHref = `/${lang}/${tenantId}/${yearId}/banks/${bankId}/assign/${accounting.id}`;
						const createHref = `/${lang}/${tenantId}/${yearId}/binders/enter?ref=${encodeURIComponent(bankingAccountingPdfSrc(tenantId!, yearId!, bankId!, accounting.id))}`;

						const interval = intervalMarks[accounting.id];
						const intervalClass = interval?.mark === "match" ? "interval-match" : interval?.mark === "breach" ? "interval-breach" : "";
						const showIntervalButton = Boolean(mappedParty) && interval?.mark !== "match";
						return (
							<tr
								key={accounting.id}
								{...rowProps(
									accounting.id,
									`${index % 2 === 0 ? "even" : "odd"} ${saldoStatus} ${intervalClass}${selected(accounting.id) ? " row-selected" : ""}`,
								)}
								title={interval?.reason?.de}
							>
								<td className="col-select">
									<input type="checkbox" aria-label={`Bewegung ${originalIndex + 1} auswählen`} checked={selected(accounting.id)} onChange={() => toggle(accounting.id)} />
								</td>
								<td title={interval?.reason?.de}>
									{bookedLinks.length > 0 ? (
										<a
											className="table-process-link"
											href={`/${lang}/${tenantId}/${yearId}/banks/${bankId}`}
											title={bookedLinks.map((id) => `Vorgang ${id}`).join(", ")}
											onClick={(event) => {
												event.preventDefault();
												void openBooked(bookedLinks[0]);
											}}
										>
											{openingLink === bookedLinks[0] ? "…" : originalIndex + 1}
										</a>
									) : (
										originalIndex + 1
									)}
									{" "}
									<span className="map-status-group">
										{bookedLinks.slice(0, 3).map((id, linkIndex) => (
											<a
												key={id}
												className="map-status-ok"
												href={`/${lang}/${tenantId}/${yearId}/banks/${bankId}`}
												title={`Verknüpfung ${linkIndex + 1}: Vorgang ${id}`}
												aria-label={`Verknüpfung ${linkIndex + 1} anzeigen`}
												aria-disabled={openingLink === id || undefined}
												onClick={(event) => {
													event.preventDefault();
													if (openingLink === id) {
														return;
													}
													void openBooked(id);
												}}
											>
												{openingLink === id ? "…" : "✓"}
											</a>
										))}
										{!bookingComplete && canAssignMore ? (
											<a className="map-status-open" href={assignHref} title="Mit Beleg verknüpfen" aria-label="Mit Beleg verknüpfen">+</a>
										) : null}
									</span>
								</td>
								<td>
									{formatJsDate(accounting.ValueDate)}
									<div style={{ color: "#aaa" }}>
										{formatJsDate(accounting.BookingDate)}
									</div>
								</td>
								<td className="Money">
									{formatMoney(accounting.Amount.value, accounting.CurrencyUnit)}
									{hasBooked && (
										<div style={{ color: bookingComplete ? "#6c6" : bookingOver ? "#d20" : "#f90" }}>
											({formatMoney(bookedAmount, accounting.CurrencyUnit)})
										</div>
									)}
								</td>
								<td>
									<div>{accounting.Recipient}</div>
									{accounting.DivergentRecepient?.["#text"] ? (
										<div className="DivergentRecepient">
											Abweichender Kontoinhaber: {accounting.DivergentRecepient["#text"]}
										</div>
									) : null}
									{account ? (
										<div>
											<a
												className="muted-text"
												href={`/${lang}/${tenantId}/${yearId}/${accountSection}/${account.id}`}
											>
												{partyLinkLabel(account)}
											</a>
										</div>
									) : null}
								</td>
								<td>
									{accounting.PaymentDetail && <div className="PaymentDetail">{accounting.PaymentDetail}</div>}
									{accounting.Usage && <div className="Usage" style={{ fontStyle: "italic" }}>{accounting.Usage}</div>}
									{accounting.Additional && <div className="Additional">{accounting.Additional}</div>}
								</td>
								<td className="Money saldo-shade">
									{formatMoney(accounting.saldoAmount, accounting.CurrencyUnit)}
								</td>
								<td className="muted-text" style={{ whiteSpace: "nowrap" }}>
									{mapSalesTypeWithGV(salesKeyOf(accounting), salesTypeTextOf(accounting))
										|| salesTypeNodes[accounting.id]
										|| salesLabel(accounting)}
								</td>
								<td>{originLabel(accounting.origin || "")}</td>
								<td className="col-category" style={{ backgroundColor: categoryBg }}>
									<div className="row-actions">
										{bookedLinks.map((id, linkIndex) => (
											<a
												key={id}
												href={`/${lang}/${tenantId}/${yearId}/banks/${bankId}`}
												aria-disabled={openingLink === id || undefined}
												onClick={(event) => {
													event.preventDefault();
													if (openingLink === id) {
														return;
													}
													void openBooked(id);
												}}
											>
												{openingLink === id ? "Verknüpfung wird gesucht …" : `Verknüpfung ${linkIndex + 1} anzeigen`}
											</a>
										))}
										{bookedLinks.length > 0 && canAssignMore && !bookingComplete ? (
											<button type="button" onClick={() => navigate(assignHref)}>Mit Beleg verknüpfen</button>
										) : null}
										{bookedLinks.length === 0 ? (
											<>
												<button type="button" onClick={() => navigate(createHref)}>Dokument erstellen</button>
												{canAssignMore ? (
													<button type="button" onClick={() => navigate(assignHref)}>einen Beleg zuordnen</button>
												) : null}
											</>
										) : null}
									</div>
								</td>
								<td>
									<select
										value={accounting.budgetCategory || ""}
										disabled={savingCategoryId === accounting.id || !tenantId || !yearId || !bankId}
										onChange={(event) => {
											const previous = accounting.budgetCategory || "";
											const next = event.target.value;
											setSavingCategoryId(accounting.id);
											rootStore!.bankAccountingsStore.setBudgetCategory(accounting.id, next || null);
											void api.putAccountingBudgetCategory(
												tenantId!,
												Number(yearId),
												bankId!,
												accounting.id,
												next,
											).then(() => {
												clearYearSignals(tenantId, yearId);
											}).catch((error: Error) => {
												rootStore!.bankAccountingsStore.setBudgetCategory(accounting.id, previous || null);
												rootStore!.uiStore.setLastMessage(error.message || "Kategorie konnte nicht gespeichert werden");
											}).finally(() => {
												setSavingCategoryId("");
											});
										}}
									>
										<option value="">—</option>
										{accounting.budgetCategory
											&& !budgetCategories.some((category) => category.id === accounting.budgetCategory) ? (
											<option value={accounting.budgetCategory}>{accounting.budgetCategory}</option>
										) : null}
										{budgetCategories.map((category) => (
											<option key={category.id} value={category.id}>
												{category.name}
											</option>
										))}
									</select>
								</td>
								<td className="col-activity">
									<div className="row-actions">
										{canMapIban ? (
											<button type="button" onClick={() => openMapDialog(accounting)}>Bankverbindung hinterlegen…</button>
										) : null}
										{showIntervalButton && mappedParty ? (
											<button type="button" onClick={() => openIntervalDialog(accounting, mappedParty)}>Zahlungsintervall anlegen…</button>
										) : null}
									</div>
								</td>
								<td>{accounting.IBAN ? accounting.IBAN.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim() : ""}</td>
								<td>{accounting.BIC}</td>
								<td>{accounting.EndToEndRef}{accounting.CustomerRef && accounting.CustomerRef !== "NONREF" ? accounting.CustomerRef : ""}</td>
								<td>{accounting.MandantRef}</td>
								<td>{accounting.CreditorID}</td>
									<td>{accounting.ExternalCosts ? <div>Externe Kosten: {formatMoney(accounting.ExternalCosts, accounting.CurrencyUnit)}</div> : ""}</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			<WorkerBatchBar count={selectedIds.length} actions={[]} />
			<TableLegend>
				<p>Hellgrün markiert eine Position, die einem Zahlungsintervall von Debitor oder Kreditor entspricht. Rot markiert einen Verstoß gegen ein Zahlungsintervall.</p>
				<p>Zuordnungen: grün (#33cc33) = Verknüpfungssumme entspricht dem Bankbetrag, orange (#ee9a49) = noch nicht erreicht, orange-rot (#ee6611) = Summe größer als der Bankbetrag.</p>
				<p>Neben der Laufnummer: bis zu drei grüne Haken je Verknüpfung (öffnen den Vorgang), rotes Plus zusätzlich solange noch Betrag offen ist.</p>
				<p>Angeklickte Zeile und angehakte Zeilen werden blau umrandet hervorgehoben.</p>
			</TableLegend>
			{onlineUpdateOpen && tenantId && yearId && bankId ? (
				<OnlineBankingUpdateDialog
					open={onlineUpdateOpen}
					tenantId={tenantId}
					yearId={yearId}
					bankAccount={bankId}
					bankLabel={bankLabel}
					kind={bank?.kind || "Bank"}
					onClose={() => setOnlineUpdateOpen(false)}
					onFinished={(ok) => {
						if (!ok || !rootStore || !tenantId || !yearId || !bankId) {
							return;
						}
						void rootStore.bankAccountingsStore.load(tenantId, Number(yearId), bankId);
						void rootStore.bankListStore.load(tenantId, Number(yearId));
					}}
				/>
			) : null}
			<dialog ref={mapDialog} className="move-dialog" onClose={() => setMapFor(null)}>
				<form onSubmit={(event) => { event.preventDefault(); void saveMap(); }}>
					<h2>Bankverbindung hinterlegen…</h2>
					{mapFor ? (
						<div className="bank-map-preview">
							<p><strong>Begünstigter / Auftraggeber:</strong> {mapFor.Recipient || "—"}</p>
							<p><strong>IBAN:</strong> {normalizeIban(mapFor.IBAN || "") || "—"}</p>
							<p><strong>BIC:</strong> {mapFor.BIC || "—"}</p>
							<p><strong>Verwendungszweck:</strong> {usageForBank(mapFor) || "—"}</p>
							<p><strong>Mandatsreferenz:</strong> {mapFor.MandantRef || "—"}</p>
							<p><strong>Gläubiger-ID:</strong> {mapFor.CreditorID || "—"}</p>
						</div>
					) : null}
					{mapError ? <p>{mapError}</p> : null}
					<div className="bank-map-mode">
						<label className="choice">
							<input
								type="radio"
								name="map-mode"
								checked={mapMode === "existing"}
								onChange={() => {
									setMapMode("existing");
									setPartyQuery((mapFor?.Recipient || "").trim());
								}}
							/>
							Bestehenden Debitor / Kreditor wählen
						</label>
						<label className="choice">
							<input
								type="radio"
								name="map-mode"
								checked={mapMode === "new"}
								onChange={() => {
									setMapMode("new");
									setNewPartyName((mapFor?.Recipient || "").trim() || "Neuer Kontoinhaber");
									setNewPartyKind(preferredMapKind);
									setNewPartyKto(nextPartyKto(accountsArray, preferredMapKind));
								}}
							/>
							Neuen Debitor / Kreditor anlegen
						</label>
					</div>
					{mapMode === "existing" ? (
						<label className="bank-party-combobox">
							Bestehenden Debitor / Kreditor wählen
							<input
								type="search"
								value={partyQuery}
								onChange={(event) => setPartyQuery(event.target.value)}
								placeholder="Suchen…"
							/>
							<select
								value={partyPick}
								size={Math.min(10, Math.max(4, partyChoices.length + 1))}
								onChange={(event) => setPartyPick(event.target.value)}
							>
								<option value="">Bitte wählen…</option>
								{partyChoices.filter((party) => party.kind === preferredMapKind).map((party) => (
									<option key={party.id} value={party.id}>
										{party.name} ({party.kto}){party.score >= 20 ? " · Vorschlag" : ""}
									</option>
								))}
								{partyChoices.filter((party) => party.kind !== preferredMapKind).map((party) => (
									<option key={`other-${party.id}`} value={party.id}>
										{party.name} ({party.kto}) · {party.kind === "debitor" ? "Debitor" : "Kreditor"}{party.score >= 20 ? " · Vorschlag" : ""}
									</option>
								))}
							</select>
							{partyChoices.length === 0 ? <span>Keine Debitoren/Kreditoren für diese Suche.</span> : null}
						</label>
					) : (
						<>
							<label>
								Name (Begünstigter / Auftraggeber)
								<input type="text" value={newPartyName} readOnly />
							</label>
							<label>
								Kontonummer
								<input type="text" value={newPartyKto} onChange={(event) => setNewPartyKto(event.target.value)} />
							</label>
							<label>
								Art
								<select
									value={newPartyKind}
									onChange={(event) => {
										const kind = event.target.value as "debitor" | "creditor";
										setNewPartyKind(kind);
										setNewPartyKto(nextPartyKto(accountsArray, kind));
									}}
								>
									<option value="creditor">Kreditor</option>
									<option value="debitor">Debitor</option>
								</select>
							</label>
						</>
					)}
					{sameIbanMovements.length > 0 ? (
						<div className="bank-map-movements">
							<h3>Zahlungsintervalle aus Kontobewegungen</h3>
							<label>
								Intervall für Auswahl
								<select value={mapIntervalType} onChange={(event) => setMapIntervalType(event.target.value)}>
									{INTERVAL_OPTIONS.map((option) => (
										<option key={option.value} value={option.value}>{option.label}</option>
									))}
								</select>
							</label>
							<ul className="party-results">
								{sameIbanMovements.map((row) => (
									<li key={row.id}>
										<label>
											<input
												type="checkbox"
												checked={selectedIntervalIds.includes(row.id)}
												onChange={() => toggleIntervalId(row.id)}
											/>
											{formatJsDate(row.ValueDate)} · {formatMoney(row.Amount.value, row.CurrencyUnit)} · {usageForBank(row) || row.Recipient || "—"}
										</label>
									</li>
								))}
							</ul>
							<p style={{ color: "#666" }}>Markierte Bewegungen werden als Zahlungsintervalle am Debitor/Kreditor übernommen.</p>
						</div>
					) : null}
					<div className="move-dialog-actions">
						<button type="submit" disabled={mapping}>Hinterlegen</button>
						<button type="button" onClick={() => mapDialog.current?.close()}>Abbrechen</button>
					</div>
				</form>
			</dialog>
			<dialog ref={intervalDialog} className="move-dialog" onClose={() => setIntervalFor(null)}>
				<form onSubmit={(event) => { event.preventDefault(); void saveInterval(); }}>
					<h2>Zahlungsintervall anlegen…</h2>
					{intervalFor ? (
						<p>
							{intervalFor.account.Name} ({intervalFor.account.kto}) · IBAN {normalizeIban(intervalFor.accounting.IBAN || "")}
						</p>
					) : null}
					{intervalError ? <p>{intervalError}</p> : null}
					<label>
						Bezeichnung
						<input type="text" value={intervalForm.name} onChange={(event) => setIntervalForm((current) => ({ ...current, name: event.target.value }))} />
					</label>
					<label>
						Intervall
						<select value={intervalForm.interval} onChange={(event) => setIntervalForm((current) => ({ ...current, interval: event.target.value }))}>
							{INTERVAL_OPTIONS.map((option) => (
								<option key={option.value} value={option.value}>{option.label}</option>
							))}
						</select>
					</label>
					<label>
						Mindestbetrag
						<input type="text" value={intervalForm.min} onChange={(event) => setIntervalForm((current) => ({ ...current, min: event.target.value }))} />
					</label>
					<label>
						Höchstbetrag
						<input type="text" value={intervalForm.max} onChange={(event) => setIntervalForm((current) => ({ ...current, max: event.target.value }))} />
					</label>
					<label>
						Gültig ab
						<input type="date" value={intervalForm.validFrom} onChange={(event) => setIntervalForm((current) => ({ ...current, validFrom: event.target.value }))} />
					</label>
					<label>
						Matching
						<select value={intervalForm.matchType} onChange={(event) => setIntervalForm((current) => ({
							...current,
							matchType: event.target.value === "SEPA_PAYMENT-DETAILS_REGEX" ? "SEPA_PAYMENT-DETAILS_REGEX" : "SEPA_PAYMENT-DETAILS_ASCII",
						}))}>
							<option value="SEPA_PAYMENT-DETAILS_ASCII">Textsuche im Verwendungszweck</option>
							<option value="SEPA_PAYMENT-DETAILS_REGEX">RegEx im Verwendungszweck</option>
						</select>
					</label>
					<label>
						Suchtext / RegEx
						<textarea
							rows={3}
							value={intervalForm.matchText}
							onChange={(event) => setIntervalForm((current) => ({ ...current, matchText: event.target.value }))}
						/>
					</label>
					<label>
						Beleg Inhalt (Vorlage)
						<input type="text" value={intervalForm.description} onChange={(event) => setIntervalForm((current) => ({ ...current, description: event.target.value }))} />
					</label>
					<div className="move-dialog-actions">
						<button type="submit" disabled={savingInterval}>Anlegen</button>
						<button type="button" onClick={() => intervalDialog.current?.close()}>Abbrechen</button>
					</div>
				</form>
			</dialog>
		</Fragment>
	);
});

export default BankAccountings;

