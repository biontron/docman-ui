import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { observer } from "mobx-react";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import api from "../../lib/api";
import { loadFormSchema, FormSchema } from "../../forms/loadFormSchema";
import SchemaEditor, { missingRequired } from "../../Components/Schema/SchemaEditor";
import { choicesFromAccounts } from "../../lib/accountChoices";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { skr04ForName } from "../../lib/skr04";
import { clearYearSignals } from "../../lib/yearSignals";

function childNamed(parent: Element | undefined, name: string): Element | undefined {
	return Array.from(parent?.children || []).find((node) => node.localName === name);
}

function prepareContact(contact: Element) {
	const company = childNamed(contact, "Company");
	const person = childNamed(contact, "Person");
	if (company && person) {
		const companyNamed = (company.textContent || "").trim() !== "";
		const personNamed = (person.textContent || "").trim() !== "";
		if (personNamed && !companyNamed) {
			company.remove();
		} else if (!companyNamed && !personNamed) {
			company.remove();
			person.remove();
		} else {
			person.remove();
		}
	}
	const keptPerson = childNamed(contact, "Person");
	const legacy = childNamed(contact, "Contact");
	const list = childNamed(contact, "contacts");
	const hasItems = Array.from(list?.children || []).some((node) => node.localName === "contact");
	if (hasItems || !legacy) {
		return;
	}
	const doc = contact.ownerDocument;
	const target = list || doc.createElement("contacts");
	if (!list) {
		const anchor = childNamed(contact, "Notes") || childNamed(contact, "BankAccounts");
		if (anchor) {
			contact.insertBefore(target, anchor);
		} else {
			contact.appendChild(target);
		}
	}
	const addText = (type: string, value: string) => {
		const item = doc.createElement("contact");
		item.setAttribute("type", type);
		item.textContent = value;
		target.appendChild(item);
	};
	(childNamed(legacy, "Email")?.textContent || "").split(";").map((part) => part.trim()).filter(Boolean).forEach((value) => addText("email", value));
	const website = (childNamed(legacy, "Website")?.textContent || "").trim();
	if (website) {
		addText("website", website);
	}
	const phone = (childNamed(legacy, "Telefon")?.textContent || "").trim();
	if (phone) {
		addText("phone", phone);
	}
	const address = childNamed(legacy, "Adresse");
	if ((address?.textContent || "").trim()) {
		const item = doc.createElement("contact");
		item.setAttribute("type", "address");
		["Strasse", "PLZ", "Ort", "Land"].forEach((name) => {
			const node = doc.createElement(name);
			node.textContent = childNamed(address, name)?.textContent || "";
			item.appendChild(node);
		});
		target.appendChild(item);
	}
	const identity = [childNamed(keptPerson, "Vorname")?.textContent, childNamed(keptPerson, "Nachname")?.textContent].map((part) => (part || "").trim()).filter(Boolean).join(" ");
	const spoken = [childNamed(legacy, "Vorname")?.textContent, childNamed(legacy, "Nachname")?.textContent].map((part) => (part || "").trim()).filter(Boolean).join(" ");
	if (spoken && spoken !== identity) {
		const item = doc.createElement("contact");
		item.setAttribute("type", "person");
		const vor = doc.createElement("Vorname");
		vor.textContent = (childNamed(legacy, "Vorname")?.textContent || "").trim();
		const nach = doc.createElement("Nachname");
		nach.textContent = (childNamed(legacy, "Nachname")?.textContent || "").trim();
		item.append(vor, nach);
		target.appendChild(item);
	}
	legacy.remove();
}

function newContactXml(year: string): string {
	return `<?xml version="1.0" encoding="UTF-8"?>
<Contact id="" valid-from="${year}-01-01">
  <Name></Name>
  <CustomerID></CustomerID>
  <Service></Service>
  <contacts></contacts>
  <Notes></Notes>
  <BankAccounts></BankAccounts>
  <ProcessTemplates></ProcessTemplates>
  <PeriodicPayments></PeriodicPayments>
</Contact>`;
}

type BookingRow = {
	id: string;
	kto: string;
	name: string;
	classes: string;
	banksRef: string;
	opening: string;
	closing: string;
	debit: string;
	credit: string;
};

type PastRow = {
	year: string;
	id: string;
	kto: string;
	name: string;
	classes: string;
	debit: string;
	credit: string;
	booked: boolean;
};

function accountRow(account: Element): BookingRow & { year: string; booked: boolean } {
	const accounting = Array.from(account.children).find((node) => node.localName === "Accounting");
	const name = Array.from(account.children).find((node) => node.localName === "Name")?.textContent || "";
	const debit = accounting?.getAttribute("debitSum") || "0";
	const credit = accounting?.getAttribute("creditSum") || "0";
	const classes = account.getAttribute("classes") || "";
	return {
		year: account.getAttribute("year") || "",
		id: account.getAttribute("id") || "",
		kto: account.getAttribute("kto") || "",
		name,
		classes,
		banksRef: account.getAttribute("banksRef") || (/\bbank\b/.test(classes) ? account.getAttribute("kto") || "" : ""),
		opening: accounting?.getAttribute("openingBalance") || "0",
		closing: accounting?.getAttribute("closingBalance") || "0",
		debit,
		credit,
		booked: Number(debit) !== 0 || Number(credit) !== 0,
	};
}

function rowsFrom(doc: Document): BookingRow[] {
	const accounts = Array.from(doc.documentElement?.children || []).find((node) => node.localName === "Accounts");
	return Array.from(accounts?.children || [])
		.filter((node) => node.localName === "Account")
		.map((account) => accountRow(account));
}

function pastFrom(doc: Document): PastRow[] {
	const box = Array.from(doc.documentElement?.children || []).find((node) => node.localName === "PastAccounts");
	return Array.from(box?.children || [])
		.filter((node) => node.localName === "Account")
		.map((account) => {
			const row = accountRow(account);
			return {
				year: row.year,
				id: row.id,
				kto: row.kto,
				name: row.name,
				classes: row.classes,
				debit: row.debit,
				credit: row.credit,
				booked: row.booked,
			};
		})
		.sort((a, b) => {
			if (a.booked !== b.booked) {
				return a.booked ? -1 : 1;
			}
			return Number(b.year) - Number(a.year);
		});
}

function partyClass(value: string): "creditor" | "debitor" {
	return /\bdebitor\b/.test(value) ? "debitor" : "creditor";
}

const ContactDetail: React.FC = observer(() => {
	const langtext = useLangtext();
	const { formatMoney } = useTenantDisplay();
	const navigate = useNavigate();
	const rootStore = useContext(RootStoreContext);
	const { lang, tenantId, yearId, contactId } = useParams();
	const isNew = contactId === "neu";
	const [schema, setSchema] = useState<FormSchema | null>(null);
	const [doc, setDoc] = useState<Document | null>(null);
	const [rows, setRows] = useState<BookingRow[]>([]);
	const [past, setPast] = useState<PastRow[]>([]);
	const [version, setVersion] = useState(0);
	const [message, setMessage] = useState("");
	const [adoptKind, setAdoptKind] = useState<"creditor" | "debitor">("creditor");
	const [adoptKto, setAdoptKto] = useState("");
	const [adopting, setAdopting] = useState(false);
	const [reloadTick, setReloadTick] = useState(0);

	useEffect(() => {
		if (!tenantId || !yearId || !contactId) {
			return;
		}
		let cancelled = false;
		const form = loadFormSchema("Contact");
		const body = isNew
			? Promise.resolve(newContactXml(yearId))
			: api.getText(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(contactId)}`);
		Promise.all([form, body]).then(([loaded, xml]) => {
			if (cancelled) {
				return;
			}
			const parsed = new DOMParser().parseFromString(xml, "application/xml");
			if (parsed.documentElement?.localName === "error") {
				setMessage(parsed.documentElement.textContent || "Kein Kontakt vorhanden");
				return;
			}
			const node = isNew
				? parsed.documentElement
				: Array.from(parsed.documentElement?.children || []).find((item) => item.localName === "Contact");
			if (node) {
				prepareContact(node);
			}
			const nextRows = isNew ? [] : rowsFrom(parsed);
			const nextPast = isNew ? [] : pastFrom(parsed);
			setSchema(loaded);
			setDoc(parsed);
			setRows(nextRows);
			setPast(nextPast);
			if (nextRows.length === 0) {
				const hint = nextPast[0];
				setAdoptKind(hint ? partyClass(hint.classes) : "creditor");
				setAdoptKto(hint?.kto || "");
			}
		}).catch((error: Error) => setMessage(error.message));
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, contactId, isNew, reloadTick]);

	const contact = isNew
		? doc?.documentElement || null
		: Array.from(doc?.documentElement?.children || []).find((node) => node.localName === "Contact") || null;
	const ownFirm = rows.some((row) => row.kto === "1") || past.some((row) => row.kto === "1");
	const contactName = Array.from(contact?.children || []).find((node) => node.localName === "Name")?.textContent?.trim() || "";
	const yearAccounts = rootStore!.accountListStore;
	const skr04Numbers = yearAccounts.tenantId === tenantId
		&& yearAccounts.yearId === Number(yearId)
		&& yearAccounts.chart === "SKR04"
		&& yearAccounts.personNumbers === "A-Z";
	const takenKtos = Array.from(yearAccounts.accounts.values()).map((row) => row.kto);
	const skr04 = skr04Numbers ? skr04ForName(contactName, takenKtos) : null;
	const suggestions = useMemo(() => {
		const seen = new Set<string>();
		const fromPast = past.filter((row) => {
			if (!row.kto || seen.has(row.kto)) {
				return false;
			}
			seen.add(row.kto);
			return true;
		});
		const free = skr04?.next ? String(skr04.next) : "";
		return { fromPast, free };
	}, [past, skr04?.next]);

	useEffect(() => {
		if (rows.length > 0 || adoptKto || !suggestions.free) {
			return;
		}
		setAdoptKto(suggestions.free);
	}, [rows.length, adoptKto, suggestions.free]);

	const save = async () => {
		if (!contact || !schema || !tenantId || !yearId) {
			return;
		}
		const missing = missingRequired(schema, contact);
		if (missing.length > 0) {
			setMessage(missing.join(", "));
			return;
		}
		if (ownFirm) {
			contact.removeAttribute("valid-till");
		}
		const pathId = isNew ? "neu" : (contact.getAttribute("id") || contactId || "");
		try {
			const answer = await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(pathId)}`, new XMLSerializer().serializeToString(contact));
			const saved = new DOMParser().parseFromString(answer, "application/xml").documentElement;
			const id = saved?.getAttribute("id") || contact.getAttribute("id") || pathId;
			if (id && id !== "neu") {
				contact.setAttribute("id", id);
			}
			setMessage("Erfolgreich gespeichert.");
			if (isNew && id && id !== "neu") {
				navigate(`/${lang}/${tenantId}/${yearId}/contacts/${encodeURIComponent(id)}`);
			}
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const retire = async () => {
		if (!tenantId || !yearId || !contactId || isNew) {
			return;
		}
		if (!window.confirm("Kontakt entfernen? Der Eintrag bleibt im Kontaktbuch und entfällt in der Voreinstellung späterer Jahre.")) {
			return;
		}
		try {
			await api.deleteRaw(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(contactId)}`);
			navigate(`/${lang}/${tenantId}/${yearId}/contacts`);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const adopt = async () => {
		if (!contact || !tenantId || !yearId || !contactId || isNew || ownFirm) {
			return;
		}
		const id = (contact.getAttribute("id") || contactId).trim();
		const kto = adoptKto.trim();
		const name = contactName || id;
		if (!id) {
			setMessage("Kontakt-Id fehlt.");
			return;
		}
		if (!kto || !/^[0-9]+$/.test(kto)) {
			setMessage("Kontonummer fehlt.");
			return;
		}
		if (takenKtos.some((value) => String(value) === kto)) {
			setMessage(`Kontonummer ${kto} ist vergeben.`);
			return;
		}
		if (Array.from(yearAccounts.accounts.values()).some((row) => row.id === id)) {
			setMessage(`Konto-Id ${id} ist vergeben.`);
			return;
		}
		const safe = name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
		const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Account id="${id}" kto="${kto}" type="ledger_account" classes="${adoptKind}" contactsRef="${id}">
  <Name>${safe}</Name>
  <Notes/>
  <BudgetCategories/>
  <Accounting openingBalance="0" closingBalance="0" debitSum="0" creditSum="0"/>
</Account>`;
		setAdopting(true);
		setMessage("");
		try {
			await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(id)}`, xml);
			clearYearSignals(tenantId, yearId);
			yearAccounts.clearData();
			setMessage(`Buchungskonto ${kto} angelegt.`);
			setReloadTick((value) => value + 1);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		} finally {
			setAdopting(false);
		}
	};

	if (!doc || !schema || !contact || !lang || !tenantId || !yearId) {
		return <div>{message || langtext("general.loading")}</div>;
	}

	const base = `/${lang}/${tenantId}/${yearId}`;
	const editorSchema = ownFirm
		? {
			...schema,
			groups: schema.groups.map((group) => ({
				...group,
				fields: group.fields.map((field) => field.xpath === "@valid-till" ? { ...field, readonly: true } : field),
			})),
		}
		: schema;
	const choices = choicesFromAccounts(Array.from(rootStore?.accountListStore.accounts.values() || []), []);

	return (
		<div>
			<h1>{Array.from(contact.children).find((node) => node.localName === "Name")?.textContent || contact.getAttribute("id")}</h1>
			{ownFirm ? <p>Die eigene Firma bleibt im Kontaktbuch. Das Buchungskonto ist Konto 1.</p> : null}
			<SchemaEditor schema={editorSchema} context={contact} choices={choices} layout="topics" onChange={() => setVersion(version + 1)} />
			<p className="form-actions">
				<button type="button" onClick={save}>Speichern</button>
				{isNew || ownFirm ? null : <button type="button" onClick={retire}>Kontakt entfernen...</button>}
				{message ? <span className="form-action-message">{message}</span> : null}
			</p>
			{isNew ? null : (
				<section>
					<h2>Buchungskonten</h2>
					<table>
						<thead>
							<tr>
								<th>Konto</th>
								<th>Nummer</th>
								<th>Klasse</th>
								<th>Saldo</th>
								<th></th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr key={row.id}>
									<td>{row.name || row.id}</td>
									<td>{row.kto}</td>
									<td>{row.classes}</td>
									<td>{formatMoney(row.closing || row.opening)}</td>
									<td>
										<a href={`${base}/accounts/${encodeURIComponent(row.id)}`}>Konto</a>
										{" "}
										<a href={`${base}/binders`}>Vorgänge</a>
										{" "}
										<a href={row.banksRef ? `${base}/banks/${encodeURIComponent(row.banksRef)}` : `${base}/banks`}>Bankbewegungen</a>
									</td>
								</tr>
							))}
						</tbody>
					</table>
					{rows.length === 0 ? (
						<div className="contact-adopt">
							<p>Kein Buchungskonto verweist auf diesen Kontakt.</p>
							{ownFirm ? null : (
								<>
									<p>
										<label>
											Art{" "}
											<select value={adoptKind} onChange={(event) => setAdoptKind(partyClass(event.target.value))}>
												<option value="creditor">Kreditor</option>
												<option value="debitor">Debitor</option>
											</select>
										</label>
										{" "}
										<label>
											Kontonummer{" "}
											<input value={adoptKto} onChange={(event) => setAdoptKto(event.target.value)} />
										</label>
										{" "}
										<button type="button" disabled={adopting} onClick={adopt}>Als Buchungskonto übernehmen</button>
									</p>
									{suggestions.fromPast.length > 0 ? (
										<p>
											Frühere Nummern:{" "}
											{suggestions.fromPast.map((row) => (
												<button
													key={`${row.year}-${row.kto}`}
													type="button"
													onClick={() => {
														setAdoptKto(row.kto);
														setAdoptKind(partyClass(row.classes));
													}}
												>
													{row.year} · {row.kto}{row.booked ? " (Buchungen)" : ""}
												</button>
											))}
										</p>
									) : null}
									{suggestions.free ? (
										<p>
											<button type="button" onClick={() => setAdoptKto(suggestions.free)}>
												Vorschlag SKR04 {suggestions.free}
											</button>
										</p>
									) : null}
								</>
							)}
						</div>
					) : null}
				</section>
			)}
		</div>
	);
});

export default ContactDetail;
