import React, { useContext, useEffect, useRef, useState } from "react";
import { useParams, useLocation, useNavigate } from "react-router-dom";
import { observer } from "mobx-react";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import api from "../../lib/api";
import { loadFormSchema, FormSchema } from "../../forms/loadFormSchema";
import SchemaEditor, { missingRequired } from "../../Components/Schema/SchemaEditor";
import { choicesFromAccounts } from "../../lib/accountChoices";
import { useLangtext } from "../../lib/common";
import { clearYearSignals } from "../../lib/yearSignals";
import { useBudgetCategories } from "../../lib/budgetCategories";
import { skr04ForName } from "../../lib/skr04";

function speakingId(name: string, fallback: string): string {
	const folded = name
		.replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
		.replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue");
	const slug = folded.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_");
	return slug || fallback;
}

function newAccountXml(type: string, classes: string): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<Account id="" kto="" type="${type}" classes="${classes}" contactsRef="" banksRef="">
  <Name></Name>
  <Notes></Notes>
  <BudgetCategories/>
  <Accounting openingBalance="0" closingBalance="0" debitSum="0" creditSum="0"/>
</Account>`;
}

function ensureBudgetCategories(account: Element): Element {
	let group = Array.from(account.children).find((node) => node.localName === "BudgetCategories") as Element | undefined;
	if (!group) {
		group = account.ownerDocument!.createElement("BudgetCategories");
		account.appendChild(group);
	}
	return group;
}

function readBudgetCategoryId(account: Element): string {
	const group = Array.from(account.getElementsByTagName("BudgetCategories"))[0];
	const first = group ? Array.from(group.getElementsByTagName("BudgetCategory"))[0] : undefined;
	return first?.getAttribute("id") || "";
}

function writeBudgetCategoryId(account: Element, categoryId: string, yearId: string) {
	const group = ensureBudgetCategories(account);
	while (group.firstChild) {
		group.removeChild(group.firstChild);
	}
	if (!categoryId.trim()) {
		return;
	}
	const node = account.ownerDocument!.createElement("BudgetCategory");
	node.setAttribute("id", categoryId.trim());
	const period = account.ownerDocument!.createElement("Period");
	period.setAttribute("valid-from", `${yearId}-01-01`);
	node.appendChild(period);
	const rules = account.ownerDocument!.createElement("PaymentRules");
	node.appendChild(rules);
	group.appendChild(node);
}

function ensureElement(parent: Element, name: string): Element {
	const existing = Array.from(parent.children).find((child) => child.localName === name);
	if (existing) {
		return existing;
	}
	const created = parent.ownerDocument!.createElement(name);
	parent.appendChild(created);
	return created;
}

function childText(parent: Element, name: string): string {
	return Array.from(parent.children).find((child) => child.localName === name)?.textContent?.trim() || "";
}

/** Legacy PaymentOptions und flache Interval/Min/Max-Kinder auf Period + PaymentRules bringen. */
function normalizePeriodicPayments(account: Element) {
	const wrapper = Array.from(account.children).find((child) => child.localName === "PeriodicPayments");
	const payments = wrapper
		? Array.from(wrapper.children).filter((child) => child.localName === "PeriodicPayment")
		: Array.from(account.children).filter((child) => child.localName === "PeriodicPayment");
	payments.forEach((payment) => {
		const period = ensureElement(payment, "Period");
		const intervalChild = childText(payment, "Interval");
		if (!period.getAttribute("interval") && intervalChild) {
			period.setAttribute("interval", intervalChild);
		}
		if (!period.getAttribute("min")) {
			period.setAttribute("min", "1");
		}
		if (!period.getAttribute("max")) {
			period.setAttribute("max", "1");
		}
		const minChild = childText(payment, "Min");
		const maxChild = childText(payment, "Max");
		if (!period.getAttribute("amount-min") && minChild) {
			period.setAttribute("amount-min", minChild);
		}
		if (!period.getAttribute("amount-max") && maxChild) {
			period.setAttribute("amount-max", maxChild);
		}
		const fromChild = childText(payment, "ValidFrom");
		const tillChild = childText(payment, "ValidTill");
		if (!period.getAttribute("valid-from") && fromChild) {
			period.setAttribute("valid-from", fromChild);
		}
		if (!period.getAttribute("valid-till") && tillChild) {
			period.setAttribute("valid-till", tillChild);
		}
		ensureElement(ensureElement(payment, "DocumentTemplate"), "Description");
		const rules = ensureElement(payment, "PaymentRules");
		const existingRules = Array.from(rules.children).filter((child) => child.localName === "PaymentRule");
		if (existingRules.length === 0) {
			const options = Array.from(payment.getElementsByTagName("PaymentOption"));
			options.forEach((option) => {
				const detail = Array.from(option.children).find((child) => child.localName === "PaymentDetail");
				const kind = (detail?.getAttribute("type") || "").toUpperCase();
				const value = (detail?.textContent || "").replace(/\s+/g, " ").trim();
				if (value) {
					const rule = payment.ownerDocument!.createElement("PaymentRule");
					rule.setAttribute("type", kind === "REGEX" ? "SEPA_PAYMENT-DETAILS_REGEX" : "SEPA_PAYMENT-DETAILS_ASCII");
					rule.textContent = value;
					rules.appendChild(rule);
				}
				const iban = Array.from(option.children).find((child) => child.localName === "IBAN")?.textContent?.trim() || "";
				if (iban) {
					const rule = payment.ownerDocument!.createElement("PaymentRule");
					rule.setAttribute("type", "SEPA_CREDIT-TRANSFER_IBAN");
					rule.textContent = iban;
					rules.appendChild(rule);
				}
				const kto = option.getAttribute("kto") || "";
				if (kto) {
					const rule = payment.ownerDocument!.createElement("PaymentRule");
					rule.setAttribute("type", "PAYER_BANK-ACCOUNT_CONCERNED");
					rule.textContent = kto;
					rules.appendChild(rule);
				}
			});
		}
		ensureElement(payment, "Notes");
	});
}

const AccountDetail: React.FC = observer(() => {
	const langtext = useLangtext();
	const navigate = useNavigate();
	const location = useLocation();
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, accountId, lang } = useParams();
	const section = location.pathname.includes("/accounts/receivable/")
		? "receivable"
		: location.pathname.includes("/accounts/ledger/")
			? "ledger"
			: location.pathname.includes("/accounts/money/")
				? "money"
				: location.pathname.includes("/accounts/payable/")
					? "payable"
					: "";
	const isNew = accountId === "neu";
	const showBudget = true;
	const [schema, setSchema] = useState<FormSchema | null>(null);
	const [doc, setDoc] = useState<Document | null>(null);
	const [version, setVersion] = useState(0);
	const [message, setMessage] = useState("");
	const suggestedKto = useRef("");
	const { categories, loading: categoriesLoading } = useBudgetCategories(tenantId, yearId);
	const [contactLabel, setContactLabel] = useState("");
	const [ownFirm, setOwnFirm] = useState(false);
	const yearAccounts = rootStore!.accountListStore;
	const skr04Numbers = yearAccounts.tenantId === tenantId
		&& yearAccounts.yearId === Number(yearId)
		&& yearAccounts.chart === "SKR04"
		&& yearAccounts.personNumbers === "A-Z";

	useEffect(() => {
		if (!tenantId || !yearId || !accountId) {
			return;
		}
		let cancelled = false;
		const type = section === "ledger" ? "nominal_account" : section === "money" ? "bank_account" : "ledger_account";
		const classes = section === "receivable" ? "debitor" : section === "ledger" ? "expenses" : section === "money" ? "bank" : "creditor";
		const load = isNew
			? Promise.resolve(newAccountXml(type, classes))
			: api.getText(`/xml/tenants/${tenantId}/years/${yearId}/accounts`).then((list) => {
				const parsed = new DOMParser().parseFromString(list, "application/xml");
				const wanted = accountId.toLowerCase();
				const found = Array.from(parsed.getElementsByTagName("Account")).find((node) =>
					(node.getAttribute("id") || "").toLowerCase() === wanted || node.getAttribute("kto") === accountId
				);
				if (!found) {
					throw new Error("Konto nicht gefunden");
				}
				return new XMLSerializer().serializeToString(found);
			});
		Promise.all([
			loadFormSchema("Account"),
			load,
		]).then(([form, xml]) => {
			if (cancelled) {
				return;
			}
			setSchema(form);
			const parsed = new DOMParser().parseFromString(xml, "application/xml");
			if (parsed.documentElement) {
				normalizePeriodicPayments(parsed.documentElement);
			}
			setOwnFirm((parsed.documentElement?.getAttribute("kto") || "") === "1");
			setDoc(parsed);
		}).catch((error: Error) => setMessage(error.message));
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, accountId, isNew, section]);

	const account = doc?.documentElement || null;

	useEffect(() => {
		const classes = account?.getAttribute("classes") || "";
		const contactId = account?.getAttribute("contactsRef") || (/\b(creditor|debitor|self)\b/.test(classes) ? account?.getAttribute("id") : "");
		if (!tenantId || !yearId || !contactId || isNew) {
			setContactLabel("");
			return;
		}
		let cancelled = false;
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(contactId)}`)
			.then((xml) => {
				if (cancelled) {
					return;
				}
				const parsed = new DOMParser().parseFromString(xml, "application/xml");
				const contact = parsed.getElementsByTagName("Contact")[0];
				const name = Array.from(contact?.children || []).find((node) => node.localName === "Name")?.textContent || contactId;
				const company = contact?.getElementsByTagName("Company")?.[0]?.getElementsByTagName("Name")?.[0]?.textContent || "";
				const email = Array.from(contact?.getElementsByTagName("contact") || []).find((node) => node.getAttribute("type") === "email")?.textContent
					|| Array.from(contact?.children || []).find((node) => node.localName === "Contact")?.getElementsByTagName("Email")[0]?.textContent
					|| "";
				setContactLabel([name, company, email].filter(Boolean).join(" · "));
			})
			.catch(() => {
				if (!cancelled) {
					setContactLabel("");
				}
			});
		return () => {
			cancelled = true;
		};
	}, [account, tenantId, yearId, isNew, version]);

	const accountName = Array.from(account?.getElementsByTagName("Name") || [])[0]?.textContent?.trim() || "";
	const accountClasses = account?.getAttribute("classes") || "";
	const personAccount = /\b(creditor|debitor)\b/.test(accountClasses);
	const takenKtos = Array.from(rootStore!.accountListStore.accounts.values())
		.filter((row) => row.id !== (account?.getAttribute("id") || ""))
		.map((row) => row.kto);
	const skr04 = account && personAccount && skr04Numbers ? skr04ForName(accountName, takenKtos) : null;

	useEffect(() => {
		if (!isNew || !account || !skr04?.next) {
			return;
		}
		const current = account.getAttribute("kto") || "";
		const next = String(skr04.next);
		if (current && current !== suggestedKto.current) {
			return;
		}
		if (current === next) {
			suggestedKto.current = next;
			return;
		}
		account.setAttribute("kto", next);
		suggestedKto.current = next;
		setVersion((value) => value + 1);
	}, [isNew, account, skr04?.next]);

	const selectedCategoryId = account ? readBudgetCategoryId(account) : "";

	if (!doc || !schema || !tenantId || !yearId || !account) {
		return <div>{message || langtext("general.loading")}</div>;
	}
	const choices = choicesFromAccounts(Array.from(rootStore!.accountListStore.accounts.values()), []);
	const save = async () => {
		const missing = missingRequired(schema, account);
		if (missing.length > 0) {
			setMessage(missing.join(", "));
			return;
		}
		if (isNew) {
			const kto = account.getAttribute("kto")?.trim() || "";
			if (!kto) {
				setMessage("Kontonummer");
				return;
			}
			account.setAttribute("kto", kto);
			const currentId = account.getAttribute("id")?.trim() || "";
			const name = account.getElementsByTagName("Name")[0]?.textContent?.trim() || "";
			if (!currentId || currentId === kto) {
				account.setAttribute("id", speakingId(name, `Kto_${kto}`));
			}
		}
		if (ownFirm) {
			account.setAttribute("kto", "1");
			const tokens = (account.getAttribute("classes") || "").split(/\s+/).filter(Boolean);
			if (!tokens.includes("self")) {
				account.setAttribute("classes", ["self", ...tokens].join(" "));
			}
		}
		const ktoNow = (account.getAttribute("kto") || "").trim();
		const classTokens = (account.getAttribute("classes") || "").split(/\s+/).filter(Boolean);
		if (ktoNow === "1" && !classTokens.includes("self")) {
			setMessage("Kontonummer 1 gehört zur eigenen Firma und braucht die Klasse self.");
			return;
		}
		if (classTokens.length === 1 && classTokens[0] === "self" && ktoNow !== "1") {
			setMessage("Die eigene Firma ist auf Kontonummer 1 festgelegt.");
			return;
		}
		const classesNow = account.getAttribute("classes") || "";
		const idNow = account.getAttribute("id") || "";
		if (/\b(creditor|debitor|self)\b/.test(classesNow) && !(account.getAttribute("contactsRef") || "").trim() && idNow) {
			account.setAttribute("contactsRef", idNow);
		}
		if (/\bbank\b/.test(classesNow) && !(account.getAttribute("banksRef") || "").trim()) {
			account.setAttribute("banksRef", account.getAttribute("kto") || "");
		}
		const id = account.getAttribute("id") || accountId;
		const xml = new XMLSerializer().serializeToString(account);
		try {
			await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/accounts/${id}`, xml);
			setMessage(langtext("general.edit_store"));
			rootStore!.accountListStore.clearData();
			clearYearSignals(tenantId, yearId);
			if (isNew) {
				navigate(`/${lang}/${tenantId}/${yearId}/accounts/${id}`);
			}
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	return (
		<div>
			<h1>{account.getElementsByTagName("Name")[0]?.textContent}</h1>
			<p>{message}</p>
			<div className="schema-field">
				<span>Buchungsart</span>
				<select value={account.getAttribute("type") || ""} disabled={ownFirm} onChange={(event) => {
					const type = event.target.value;
					account.setAttribute("type", type);
					const current = (account.getAttribute("classes") || "").split(/\s+/)[0] || "";
					const nominal = ["expenses", "revenues", "assets", "liabilities"];
					const person = ["creditor", "debitor", "self"];
					if (type === "nominal_account" && !nominal.includes(current)) {
						account.setAttribute("classes", "expenses");
					} else if (type === "ledger_account" && !person.includes(current)) {
						account.setAttribute("classes", "creditor");
					} else if (type === "bank_account" && current !== "bank") {
						account.setAttribute("classes", "bank");
					}
					setVersion(version + 1);
				}}>
					<option value="ledger_account">Personenkonto</option>
					<option value="nominal_account">Sachkonto</option>
					<option value="bank_account">Bankkonto</option>
					<option value="info">Infokonto</option>
				</select>
			</div>
			<div className="schema-field">
				<span>Bilanzart</span>
				<select value={(account.getAttribute("classes") || "").split(/\s+/)[0] || ""} disabled={ownFirm} onChange={(event) => {
					const value = event.target.value;
					account.setAttribute("classes", value);
					const nominal = ["expenses", "revenues", "assets", "liabilities"].includes(value);
					account.setAttribute("type", value === "bank" ? "bank_account" : nominal ? "nominal_account" : value === "info" ? "info" : "ledger_account");
					setVersion(version + 1);
				}}>
					<option value="creditor">Kreditor</option>
					<option value="debitor">Debitor</option>
					<option value="expenses">Aufwendungen</option>
					<option value="revenues">Erträge</option>
					<option value="assets">Vermögenswerte</option>
					{(account.getAttribute("classes") || "").split(/\s+/).includes("essets") ? <option value="essets">Vermögenswerte</option> : null}
					<option value="liabilities">Schulden</option>
					<option value="bank">Bank</option>
					<option value="self">Die eigene Firma</option>
				</select>
			</div>
			<div className="schema-field">
				<span>Kontonummer</span>
				<input
					value={account.getAttribute("kto") || ""}
					readOnly={ownFirm}
					onChange={(event) => {
						account.setAttribute("kto", event.target.value);
						setVersion(version + 1);
					}}
				/>
			</div>
			{skr04 ? (
				<p>
					SKR04, Anfangsbuchstabe {skr04.letter}: Nummern {skr04.from}–{skr04.to}.
					{skr04.next ? ` Nächste freie Nummer ${skr04.next}.` : " Dieser Block ist belegt."}
					{(() => {
						const kto = Number(account.getAttribute("kto"));
						return kto && (kto < skr04.from || kto > skr04.to) ? " Die eingetragene Nummer liegt außerhalb dieses Blocks." : "";
					})()}
					{skr04.next ? (
						<button type="button" onClick={() => {
							account.setAttribute("kto", String(skr04.next));
							suggestedKto.current = String(skr04.next);
							setVersion(version + 1);
						}}>Nummer übernehmen</button>
					) : null}
				</p>
			) : null}
			{showBudget ? (
				<div className="schema-field">
					<span>Budget-Kategorie</span>
					<select
						value={selectedCategoryId}
						disabled={categoriesLoading}
						onChange={(event) => {
							writeBudgetCategoryId(account, event.target.value, yearId);
							setVersion(version + 1);
						}}
					>
						<option value="">—</option>
						{categories.map((category) => (
							<option key={category.id} value={category.id}>{category.name}</option>
						))}
					</select>
				</div>
			) : null}
			<SchemaEditor
				schema={{ ...schema, groups: schema.groups.filter((group) => ["id", "name", "notes"].includes(group.itemName)) }}
				context={account}
				choices={choices}
				layout="topics"
				onChange={() => setVersion(version + 1)}
			/>
			{(() => {
				const classes = account.getAttribute("classes") || "";
				const contactId = account.getAttribute("contactsRef") || (/\b(creditor|debitor|self)\b/.test(classes) ? account.getAttribute("id") : "");
				const bankId = account.getAttribute("banksRef") || (/\bbank\b/.test(classes) ? account.getAttribute("kto") : "");
				return (
					<>
						{contactId ? <p>Kontakt <a href={`/${lang}/${tenantId}/${yearId}/contacts/${contactId}`}>{contactLabel || contactId}</a></p> : null}
						{bankId ? <p>Bankverbindung <a href={`/${lang}/${tenantId}/${yearId}/banks/${bankId}/connection`}>{bankId}</a></p> : null}
					</>
				);
			})()}
			<button type="button" onClick={save}>{langtext("general.edit_store")}</button>
		</div>
	);
});

export default AccountDetail;
