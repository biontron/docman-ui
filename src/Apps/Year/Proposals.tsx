import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams, useSearchParams } from "react-router-dom";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { loadFormSchema, FormSchema } from "../../forms/loadFormSchema";
import SchemaEditor, { SchemaChoices } from "../../Components/Schema/SchemaEditor";
import { choicesFromAccounts } from "../../lib/accountChoices";
import { repeatElements } from "../../lib/xmlPath";
import { clearYearSignals } from "../../lib/yearSignals";
import api from "../../lib/api";
import {
	acceptProposal,
	answerError,
	clearProposals,
	loadProposals,
	Proposal,
	ProposalKind,
	proposalKindLabel,
	proposalKinds,
	ProposalList,
	rejectProposal,
} from "../../lib/proposals";
import { findPartyHits, partyCatalog, PartyHit } from "../../lib/partyMatch";

const itemOf: Record<ProposalKind, string> = {
	"party-new": "",
	"bank-add": "BankAccount",
	"interval-new": "PeriodicPayment",
	"interval-adjust": "PeriodicPayment",
	hint: "Hint",
};

const partyOrder = ["stamm", "kto", "leistung", "contact", "BankAccount", "PeriodicPayment", "ProcessTemplate"];

/** Der Vorschlag steckt in einem Konto-Element, damit das Formular der Kontenpflege ihn bearbeiten kann. */
function editable(proposal: Proposal): Document | null {
	if (!proposal.payload) {
		return null;
	}
	const payload = new XMLSerializer().serializeToString(proposal.payload);
	if (proposal.kind === "party-new") {
		return new DOMParser().parseFromString(payload, "application/xml");
	}
	const item = itemOf[proposal.kind];
	const wrapper = item === "Hint" ? "FieldHints" : `${item}s`;
	return new DOMParser().parseFromString(`<Account><${wrapper}>${payload}</${wrapper}></Account>`, "application/xml");
}

function payloadOf(proposal: Proposal, doc: Document): Element | null {
	if (proposal.kind === "party-new") {
		return doc.documentElement;
	}
	return repeatElements(doc.documentElement, itemOf[proposal.kind])[0] || null;
}

function money(value: string | number): string {
	const number = Number(value);
	return Number.isFinite(number) ? number.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(value);
}

const ProposalCard: React.FC<{
	proposal: Proposal;
	schema: FormSchema;
	contactSchema: FormSchema;
	choices: SchemaChoices;
	parties: PartyHit[];
	lang: string;
	tenantId: string;
	yearId: string;
	onDone: (id: string, text: string) => void;
}> = ({ proposal, schema, contactSchema, choices, parties, lang, tenantId, yearId, onDone }) => {
	const [doc, setDoc] = useState<Document | null>(() => (proposal.kind === "party-new" ? editable(proposal) : null));
	const [, setVersion] = useState(0);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const [showEvidence, setShowEvidence] = useState(false);
	const nameHint = useRef(proposal.name);
	const idLocked = useRef(false);
	const evidenceTable = proposal.evidence.length > 0 ? (
		<table className="proposal-evidence">
			<thead>
				<tr>
					<th>Datum</th>
					<th>Betrag</th>
					<th>Empfänger</th>
					<th>IBAN / Gläubiger-ID</th>
					<th>Verwendungszweck</th>
				</tr>
			</thead>
			<tbody>
				{proposal.evidence.map((row) => (
					<tr key={`${row.id}-${row.process}`}>
						<td>{row.bank ? <a href={`/${lang}/${tenantId}/${yearId}/banks/${row.bank}`}>{row.date}</a> : row.date}</td>
						<td className="amount">{row.direction === "out" ? "−" : ""}{money(row.amount)}</td>
						<td>{row.recipient}</td>
						<td>{[row.iban, row.creditor].filter(Boolean).join(" / ")}</td>
						<td>{row.purpose}</td>
					</tr>
				))}
			</tbody>
		</table>
	) : null;

	const groups = useMemo(() => {
		if (proposal.kind === "party-new") {
			const pool = [...contactSchema.groups, ...schema.groups];
			return partyOrder.flatMap((name) => {
				const group = pool.find((item) => item.itemName === name);
				if (!group) {
					return [];
				}
				if (group.itemName !== "stamm") {
					return [group];
				}
				/* Kopfzeile: Bezeichner, Art, Firma/Person, Alias — hier nur Rest. */
				const hide = new Set(["", "@id", "Name", "Company/Name", "Person/Vorname", "Person/Nachname", "Alias"]);
				const rest = group.fields.filter((field) => !hide.has(field.xpath) && field.fieldType !== "party");
				return rest.length ? [{ ...group, fields: rest }] : [];
			});
		}
		return schema.groups.filter((group) => group.itemName === itemOf[proposal.kind]);
	}, [schema, contactSchema, proposal.kind]);

	const onPartyFormChange = () => {
		const node = doc?.documentElement;
		if (node && proposal.kind === "party-new") {
			const name = Array.from(node.children).find((child) => child.localName === "Name")?.textContent?.trim() || "";
			nameHint.current = name;
		}
		setVersion((value) => value + 1);
	};

	const accept = async () => {
		const current = doc || editable(proposal);
		const payload = current ? payloadOf(proposal, current) : null;
		if (!payload) {
			setMessage("Der Vorschlag ist leer.");
			return;
		}
		setBusy(true);
		setMessage("");
		try {
			const answer = await acceptProposal(tenantId, yearId, proposal, payload);
			const error = answerError(answer);
			if (error) {
				setMessage(error);
			} else {
				clearYearSignals(tenantId, yearId);
				onDone(proposal.id, `Übernommen: ${proposal.title}`);
			}
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	};

	const reject = async () => {
		setBusy(true);
		setMessage("");
		try {
			const answer = await rejectProposal(tenantId, yearId, proposal);
			const error = answerError(answer);
			if (error) {
				setMessage(error);
			} else {
				onDone(proposal.id, `Verworfen: ${proposal.title}`);
			}
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	};

	const account = doc?.documentElement || null;
	const partyName = account
		? Array.from(account.children).find((child) => child.localName === "Name")?.textContent?.trim() || ""
		: "";
	const partyId = account?.getAttribute("id") || "";
	const partyHits = proposal.kind === "party-new" ? findPartyHits(partyName, partyId, parties) : [];
	const adoptParty = (hit: PartyHit) => {
		if (!account) {
			return;
		}
		idLocked.current = true;
		nameHint.current = hit.name;
		account.setAttribute("id", hit.id);
		account.setAttribute("contactsRef", hit.id);
		if (hit.kind === "Debitor" || hit.kind === "Kreditor") {
			account.setAttribute("classes", hit.kind === "Debitor" ? "debitor" : "creditor");
		}
		if (hit.kto) {
			account.setAttribute("kto", hit.kto);
		}
		const node = Array.from(account.children).find((child) => child.localName === "Name");
		if (node) {
			node.textContent = hit.name;
		} else {
			const created = account.ownerDocument.createElement("Name");
			created.textContent = hit.name;
			account.appendChild(created);
		}
		const aliasNode = Array.from(account.children).find((child) => child.localName === "Alias");
		if (hit.alias) {
			if (aliasNode) {
				aliasNode.textContent = hit.alias;
			} else {
				const created = account.ownerDocument.createElement("Alias");
				created.textContent = hit.alias;
				account.appendChild(created);
			}
		}
		setVersion((value) => value + 1);
	};
	const accountLink = proposal.kind === "party-new" ? "" : `/${lang}/${tenantId}/${yearId}/accounts/${choices.debitor.some((option) => option.value === proposal.kto) ? "receivable" : "payable"}/${proposal.kto}`;

	return (
		<li className="proposal">
			<div className="proposal-head">
				<strong>{proposal.title}</strong>
				{accountLink ? <> · <a href={accountLink}>Konto {proposal.kto}</a></> : null}
				<span className="proposal-meta"> · {proposal.count} Belege · {money(proposal.amount)} EUR</span>
			</div>
			<p>{proposal.reason}</p>
			{proposal.kind === "party-new" && evidenceTable ? (
				<details className="proposal-evidence-accordion">
					<summary>Belege ({proposal.evidence.length})</summary>
					{evidenceTable}
				</details>
			) : null}
			{proposal.kind !== "party-new" && proposal.evidence.length > 0 ? (
				<button type="button" className="link-button" onClick={() => setShowEvidence(!showEvidence)}>
					{showEvidence ? "Belege ausblenden" : `Belege anzeigen (${proposal.evidence.length})`}
				</button>
			) : null}
			{proposal.kind !== "party-new" && showEvidence ? evidenceTable : null}
			{account ? (
				<div className="proposal-form">
					{proposal.kind === "party-new" ? (
						<>
							<div className="proposal-party-line">
								<label className="schema-field">
									<span>Konto</span>
									<select
										value={account.getAttribute("classes") || "creditor"}
										onChange={(event) => {
											account.setAttribute("classes", event.target.value);
											setVersion((value) => value + 1);
										}}
									>
										<option value="creditor">Kreditor</option>
										<option value="debitor">Debitor</option>
									</select>
								</label>
								<label className="schema-field proposal-party-name">
									<span>Bezeichner</span>
									<input
										value={Array.from(account.children).find((child) => child.localName === "Name")?.textContent || ""}
										onChange={(event) => {
											const node = Array.from(account.children).find((child) => child.localName === "Name");
											if (node) {
												node.textContent = event.target.value;
											} else {
												const created = account.ownerDocument.createElement("Name");
												created.textContent = event.target.value;
												account.appendChild(created);
											}
											onPartyFormChange();
										}}
									/>
								</label>
								<fieldset className="schema-field">
									<span>Art</span>
									<span className="party-radio">
										{(["company", "person"] as const).map((kind) => {
											const isPerson = Array.from(account.children).some((child) => child.localName === "Person")
												&& !Array.from(account.children).some((child) => child.localName === "Company");
											const checked = kind === "person" ? isPerson : !isPerson;
											return (
												<label key={kind} className="party-radio-option">
													<input
														type="radio"
														name={`party-kind-${proposal.id}`}
														value={kind}
														checked={checked}
														onChange={() => {
															const company = Array.from(account.children).find((child) => child.localName === "Company");
															const person = Array.from(account.children).find((child) => child.localName === "Person");
															if (kind === "person") {
																company?.remove();
																if (!person) {
																	const node = account.ownerDocument.createElement("Person");
																	node.appendChild(account.ownerDocument.createElement("Vorname"));
																	node.appendChild(account.ownerDocument.createElement("Nachname"));
																	account.appendChild(node);
																}
															} else {
																person?.remove();
																if (!company) {
																	const node = account.ownerDocument.createElement("Company");
																	node.appendChild(account.ownerDocument.createElement("Name"));
																	account.appendChild(node);
																}
															}
															onPartyFormChange();
														}}
													/>
													{kind === "company" ? "Firma" : "Person"}
												</label>
											);
										})}
									</span>
								</fieldset>
								{Array.from(account.children).some((child) => child.localName === "Company") || !Array.from(account.children).some((child) => child.localName === "Person") ? (
									<label className="schema-field proposal-party-name">
										<span>Firmenname</span>
										<input
											value={Array.from(Array.from(account.children).find((child) => child.localName === "Company")?.children || []).find((child) => child.localName === "Name")?.textContent || ""}
											onChange={(event) => {
												let company = Array.from(account.children).find((child) => child.localName === "Company");
												if (!company) {
													company = account.ownerDocument.createElement("Company");
													account.appendChild(company);
												}
												let nameNode = Array.from(company.children).find((child) => child.localName === "Name");
												if (!nameNode) {
													nameNode = account.ownerDocument.createElement("Name");
													company.appendChild(nameNode);
												}
												nameNode.textContent = event.target.value;
												onPartyFormChange();
											}}
										/>
									</label>
								) : (
									<>
										<label className="schema-field proposal-party-name">
											<span>Vorname</span>
											<input
												value={Array.from(Array.from(account.children).find((child) => child.localName === "Person")?.children || []).find((child) => child.localName === "Vorname")?.textContent || ""}
												onChange={(event) => {
													let person = Array.from(account.children).find((child) => child.localName === "Person");
													if (!person) {
														person = account.ownerDocument.createElement("Person");
														account.appendChild(person);
													}
													let node = Array.from(person.children).find((child) => child.localName === "Vorname");
													if (!node) {
														node = account.ownerDocument.createElement("Vorname");
														person.appendChild(node);
													}
													node.textContent = event.target.value;
													onPartyFormChange();
												}}
											/>
										</label>
										<label className="schema-field proposal-party-name">
											<span>Name</span>
											<input
												value={Array.from(Array.from(account.children).find((child) => child.localName === "Person")?.children || []).find((child) => child.localName === "Nachname")?.textContent || ""}
												onChange={(event) => {
													let person = Array.from(account.children).find((child) => child.localName === "Person");
													if (!person) {
														person = account.ownerDocument.createElement("Person");
														account.appendChild(person);
													}
													let node = Array.from(person.children).find((child) => child.localName === "Nachname");
													if (!node) {
														node = account.ownerDocument.createElement("Nachname");
														person.appendChild(node);
													}
													node.textContent = event.target.value;
													onPartyFormChange();
												}}
											/>
										</label>
									</>
								)}
								<label className="schema-field proposal-party-name">
									<span>Alternativer Name</span>
									<input
										value={Array.from(account.children).find((child) => child.localName === "Alias")?.textContent || ""}
										onChange={(event) => {
											const node = Array.from(account.children).find((child) => child.localName === "Alias");
											if (node) {
												node.textContent = event.target.value;
											} else if (event.target.value) {
												const created = account.ownerDocument.createElement("Alias");
												created.textContent = event.target.value;
												account.appendChild(created);
											}
											onPartyFormChange();
										}}
									/>
								</label>
							</div>
							{partyHits.length > 0 ? (
								<ul className="proposal-party-hints">
									{partyHits.map(({ hit, score }) => (
										<li key={hit.id.toLowerCase()}>
											<button type="button" className="link-button" onClick={() => adoptParty(hit)}>
												Übernehmen: {hit.name}
												{hit.alias ? ` / ${hit.alias}` : ""}
												{hit.kto ? ` (${hit.kto})` : ""} · {hit.kind}
											</button>
											<span className="proposal-party-hint-score">Ähnlichkeit {score}</span>
										</li>
									))}
								</ul>
							) : null}
							<details className="proposal-evidence-accordion">
								<summary>Details</summary>
								<SchemaEditor
									schema={{ ...schema, groups }}
									context={account}
									choices={choices}
									layout="topics"
									onChange={onPartyFormChange}
								/>
							</details>
						</>
					) : (
						<SchemaEditor
							schema={{ ...schema, groups }}
							context={account}
							choices={choices}
							layout="topics"
							onChange={() => setVersion((value) => value + 1)}
						/>
					)}
				</div>
			) : null}
			<div className="proposal-actions">
				<button type="button" disabled={busy} onClick={accept}>Übernehmen</button>
				{!account && proposal.payload ? (
					<button type="button" disabled={busy} onClick={() => setDoc(editable(proposal))}>Bearbeiten</button>
				) : null}
				<button type="button" disabled={busy} onClick={reject}>Verwerfen</button>
				{message ? <span className="notice"> {message}</span> : null}
			</div>
		</li>
	);
};

const Proposals: React.FC = observer(() => {
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId } = useParams();
	const [search] = useSearchParams();
	const kto = search.get("kto") || "";
	const kind = search.get("kind") || "";
	const [list, setList] = useState<ProposalList | null>(null);
	const [schema, setSchema] = useState<FormSchema | null>(null);
	const [contactSchema, setContactSchema] = useState<FormSchema | null>(null);
	const [contactsXml, setContactsXml] = useState("");
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState("");
	const [done, setDone] = useState<string[]>([]);
	const lang = rootStore!.i18nStore.lang;

	const load = useCallback((fresh = false) => {
		if (!tenantId || !yearId) {
			return;
		}
		if (fresh) {
			clearProposals(tenantId, yearId);
		}
		setMessage("");
		setLoading(true);
		setList(null);
		setDone([]);
		Promise.all([
			loadProposals(tenantId, yearId, kto),
			loadFormSchema("Account"),
			loadFormSchema("Contact"),
			api.getText(`/xml/tenants/${tenantId}/years/${yearId}/contacts?ended=true`).catch(() => ""),
		])
			.then(([proposals, form, contactForm, contacts]) => {
				setList(proposals);
				setSchema(form);
				setContactSchema(contactForm);
				setContactsXml(contacts);
			})
			.catch((error) => setMessage(error instanceof Error ? error.message : String(error)))
			.finally(() => setLoading(false));
	}, [tenantId, yearId, kto]);

	useEffect(() => {
		load();
	}, [load]);

	useEffect(() => {
		if (tenantId && yearId && rootStore!.accountListStore.isCacheExpired()) {
			void rootStore!.accountListStore.load(tenantId, Number(yearId));
		}
	}, [tenantId, yearId, rootStore]);

	const yearAccounts = Array.from(rootStore!.accountListStore.accounts.values());
	const parties = partyCatalog(yearAccounts, contactsXml);

	if (!tenantId || !yearId) {
		return <div>Mandant oder Jahr fehlt.</div>;
	}
	if (loading || !list || !schema || !contactSchema) {
		return <div>{message || "Vorschläge werden ermittelt …"}</div>;
	}
	const choices = choicesFromAccounts(yearAccounts, []);
	const open = list.items.filter((item) => !done.includes(item.id) && (!kind || item.kind === kind));
	const finish = (id: string, text: string) => {
		setDone((ids) => [...ids, id]);
		setMessage(text);
		rootStore!.accountListStore.clearData();
	};

	return (
		<div className="proposals-page">
			<p>
				Vorschläge aus Kontobewegungen, bestätigten Zuordnungen und der Dokument-Intelligenz. Jeder Vorschlag lässt sich vor der Übernahme bearbeiten.
				Ein neuer Kreditor oder Debitor bekommt dabei einmal eine feste Id. Dabei entstehen zwei Einträge: der Kontakt im Kontaktbuch und das Buchungskonto des Jahres.
				Verworfene Vorschläge erscheinen erst wieder, wenn neue Belege dazukommen.
			</p>
			{kto ? <p>Nur Konto {kto}. <a href={`/${lang}/${tenantId}/${yearId}/contacts/proposals`}>Alle anzeigen</a></p> : null}
			<p>
				<button type="button" onClick={() => load(true)}>Neu ermitteln</button>
				{message ? <span className="notice"> {message}</span> : null}
			</p>
			{open.length === 0 ? <p>Keine offenen Vorschläge.</p> : null}
			{proposalKinds.map((group) => {
				const items = open.filter((item) => item.kind === group);
				if (items.length === 0) {
					return null;
				}
				return (
					<section key={group}>
						<h2>{proposalKindLabel[group]} ({items.length})</h2>
						<ul className="proposal-list">
							{items.map((proposal) => (
								<ProposalCard
									key={proposal.id}
									proposal={proposal}
									schema={schema}
									contactSchema={contactSchema}
									choices={choices}
									parties={parties}
									lang={lang}
									tenantId={tenantId}
									yearId={yearId}
									onDone={finish}
								/>
							))}
						</ul>
					</section>
				);
			})}
		</div>
	);
});

export default Proposals;
