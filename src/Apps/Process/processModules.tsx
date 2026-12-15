import React, { useContext, useState } from "react";
import { useParams } from "react-router-dom";
import { FormSchema } from "../../forms/loadFormSchema";
import SchemaEditor, { AccountNumber, FieldMarks, SchemaChoices, fieldClass } from "../../Components/Schema/SchemaEditor";
import { IntelMetaButton } from "../../Components/Process/IntelMeta";
import { accountName } from "../../lib/accountChoices";
import { AmountTextInput, CurrencyUnitSelect, DateTextInput } from "../../Components/Schema/FormattedInputs";
import { FORMAT_HINT } from "../../lib/displayFormat";
import { intelligenceFromFile } from "../../lib/documentIntelligence";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { schemaTaxKey } from "../../lib/processTemplate";
import { IAccount, IProcessTemplate } from "../../Stores/Models/AccountList.Model";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { FileDuplicateMark, binderWarn, useFiledCopies } from "../../Components/Process/FileDuplicateMark";
import { filedMatch } from "../../lib/filedCopies";
import api from "../../lib/api";
import FinTsScaDialog, { FinTsActionOutcome } from "../../Components/Bank/FinTsScaDialog";

export const INVOICE_IN = "InvoiceInTask";

const titles: Record<string, string> = {
	InvoiceInTask: "Rechnung eingehend",
	InvoiceOutTask: "Rechnung ausgehend",
	ShoppingTask: "Shopping",
	SimpleTask: "Beleg",
	DocumentTask: "Dokument",
	AttachmentTask: "Anhang",
	TaxTask: "Steuer-Zahlung",
	EmployeeSalaryTask: "Lohn / Gehalt",
	CommodityTask: "Artikel",
	DiscountTask: "Skonto",
	DunningFeeTask: "Mahngebühr",
	PaymentTask: "Zahlbeleg",
	DeliveryNoteTask: "Lieferschein",
	TransferVoucherTask: "Überweisungsbeleg",
	SepaTransferTask: "SEPA-Überweisung",
	SepaDirectDebitTask: "SEPA-Bankeinzug",
	BankBalancingTask: "Kontoausgleich",
	ReminderTask: "Termin / Erinnerung",
};

export function taskTitle(tagName: string): string {
	return titles[tagName] || tagName;
}

function child(parent: Element, name: string): Element {
	const found = Array.from(parent.children).find((node) => node.localName === name);
	if (found) {
		return found;
	}
	const created = parent.ownerDocument.createElement(name);
	parent.appendChild(created);
	return created;
}

function bookingOf(task: Element): Element {
	return child(child(task, "Bookings"), "Booking");
}

function syncBooking(task: Element) {
	const booking = bookingOf(task);
	const storno = task.getAttribute("isStorno") === "true";
	const other = child(task, "Other").textContent || "";
	const amount = child(task, "Amount");
	const raw = (amount.getAttribute("value") || "").replace(",", ".");
	const number = raw === "" ? NaN : Number(raw);
	booking.setAttribute(storno ? "debit" : "credit", other);
	if (!Number.isNaN(number)) {
		booking.setAttribute("amountValue", String(storno ? number : number * -1));
	}
	booking.setAttribute("amountUnit", amount.getAttribute("unit") || "EUR");
	booking.setAttribute("description", child(task, "Description").textContent || "");
	const invoice = task.ownerDocument.getElementsByTagName("InvoiceInTask")[0];
	const beleg = (invoice?.getAttribute("date") || task.getAttribute("date") || "").slice(0, 10);
	if (beleg) {
		booking.setAttribute("date", beleg);
		task.setAttribute("date", beleg);
	}
	booking.setAttribute("refID", invoice ? textValue(invoice, "RefID") : "");
	const taxKey = child(task, "Tax").getAttribute("key");
	if (taxKey) {
		booking.setAttribute("taxKey", taxKey);
	}
}

const taxKeys = [
	{ value: "", label: "-" },
	{ value: "L-19", label: "Vorst. 19%" },
	{ value: "L-7", label: "Vorst. 7%" },
	{ value: "L-0", label: "Steuerfrei" },
	{ value: "EU-19", label: "I.g.E. 19%" },
	{ value: "EU-7", label: "I.g.E. 7%" },
	{ value: "EU+RC-19", label: "Reverse Charge 19%" },
	{ value: "EU+RC-7", label: "Reverse Charge 7%" },
	{ value: "I-0", label: "Drittland steuerfrei" },
	{ value: "VSt19", label: "VSt19" },
	{ value: "VSt7", label: "VSt7" },
	{ value: "VSt0", label: "VSt0" },
	{ value: "USt19", label: "USt19" },
	{ value: "USt7", label: "USt7" },
	{ value: "USt0", label: "USt0" },
	{ value: "RC19", label: "RC19" },
	{ value: "RC7", label: "RC7" },
];

const schemaTaxKeys = [
	{ value: "", label: "-" },
	{ value: "L+U-0", label: "unbekannt" },
	{ value: "L+X-0", label: "Gemischt" },
	{ value: "L-0", label: "Steuerfrei" },
	{ value: "L-19", label: "Vorst. 19%" },
	{ value: "L-7", label: "Vorst. 7%" },
	{ value: "EU+U-0", label: "EU unbekannt" },
	{ value: "EU+X-0", label: "EU gemischt" },
	{ value: "EU-0", label: "EU steuerfrei" },
	{ value: "EU-19", label: "I.g.E. 19%" },
	{ value: "EU-7", label: "I.g.E. 7%" },
	{ value: "EU+RC-19", label: "Reverse Charge 19%" },
	{ value: "EU+RC-7", label: "Reverse Charge 7%" },
	{ value: "I-0", label: "Drittland steuerfrei" },
];

function schemaTaxOptions(current: string) {
	const key = schemaTaxKey(current);
	return key && !schemaTaxKeys.some((item) => item.value === key)
		? [{ value: key, label: key }, ...schemaTaxKeys]
		: schemaTaxKeys;
}

function taxOptions(current: string) {
	return current && !taxKeys.some((item) => item.value === current)
		? [{ value: current, label: current }, ...taxKeys]
		: taxKeys;
}

const documentContents = [
	{ value: "", label: "" },
	{ value: "doc-bank-statement", label: "Bankauszug" },
	{ value: "doc-bank-transfer", label: "Banküberweisung" },
	{ value: "doc-payment-bank", label: "Bezahlung per Bank/EC" },
	{ value: "doc-payment-cash", label: "Bezahlung in Bar" },
	{ value: "doc-periodic-payment", label: "Dauerauftrag / Abonnement" },
	{ value: "doc-invoice-in", label: "Rechnung (eingehend)" },
	{ value: "doc-invoice-in-storno", label: "Rechnung (eingehend) STORNO" },
	{ value: "doc-invoice-out", label: "Rechnung (ausgehend)" },
	{ value: "doc-invoice-out-storno", label: "Rechnung (ausgehend) STORNO" },
	{ value: "doc-receipt", label: "Kassenbon / Beleg" },
	{ value: "doc-payslip", label: "Gehaltszettel" },
	{ value: "doc-information", label: "Information" },
	{ value: "doc-delivery-note", label: "Lieferschein" },
	{ value: "doc-dunning-charge", label: "Mahngebühr / Verspätungsz." },
	{ value: "doc-tax", label: "Steuerbeleg" },
	{ value: "doc-contract", label: "Vertrag" },
	{ value: "doc-undefined", label: "Sonstiges" },
];

const attachmentKinds = [
	{ value: "doc-undefined", label: "Sonstiges" },
	{ value: "doc-contract", label: "Vertrag" },
	{ value: "doc-info", label: "Info-Schreiben" },
	{ value: "doc-tax", label: "Steuer Info" },
	{ value: "doc-payslip", label: "Zahlungsbeleg" },
	{ value: "doc-bank-statement", label: "Kontoauszug" },
];

function contentForTask(task: Element): string {
	const storno = task.getAttribute("isStorno") === "true";
	if (task.tagName === "InvoiceInTask") {
		return storno ? "doc-invoice-in-storno" : "doc-invoice-in";
	}
	if (task.tagName === "ShoppingTask") {
		return "doc-receipt";
	}
	if (task.tagName === "InvoiceOutTask") {
		return storno ? "doc-invoice-out-storno" : "doc-invoice-out";
	}
	if (task.tagName === "PaymentTask") {
		return "doc-payment-bank";
	}
	if (task.tagName === "DeliveryNoteTask") {
		return "doc-delivery-note";
	}
	if (task.tagName === "DunningFeeTask") {
		return "doc-dunning-charge";
	}
	if (task.tagName === "AttachmentTask") {
		return task.getAttribute("type") || "doc-undefined";
	}
	return "";
}

function documentKindLabel(task: Element): string {
	const value = contentForTask(task);
	if (task.tagName === "AttachmentTask") {
		return attachmentKinds.find((item) => item.value === value)?.label || value;
	}
	return documentContents.find((item) => item.value === value)?.label || value;
}

export function documentTask(task: Element): Element {
	if (task.getElementsByTagName("File")[0]) {
		return task;
	}
	const invoice = task.ownerDocument.getElementsByTagName("InvoiceInTask")[0];
	if (invoice?.getElementsByTagName("File")[0]) {
		return invoice;
	}
	return task;
}

export function applyBookingTemplate(task: Element, template: IProcessTemplate, options?: { keepAmount?: boolean; keepDescription?: boolean }) {
	const keepAmount = options?.keepAmount === true;
	const keepDescription = options?.keepDescription === true;
	if (template.otherKto) {
		child(task, "Other").textContent = template.otherKto;
	}
	const amount = child(task, "Amount");
	if (template.amount && !(keepAmount && (amount.getAttribute("value") || "").trim())) {
		amount.setAttribute("value", template.amount);
	}
	if (template.unit) {
		amount.setAttribute("unit", template.unit);
	}
	if (template.description && !(keepDescription && (child(task, "Description").textContent || "").trim())) {
		const storno = task.getAttribute("isStorno") === "true";
		child(task, "Description").textContent = storno ? `(STORNO) ${template.description}` : template.description;
	}
	const tax = child(task, "Tax");
	if (template.taxRegion) {
		tax.setAttribute("region", template.taxRegion);
	}
	if (template.taxKey) {
		tax.setAttribute("key", template.taxKey);
	}
	if (template.taxType) {
		tax.setAttribute("type", template.taxType);
	}
	syncBooking(task);
}

function CommodityView({
	task,
	choices,
	accounts,
	taxNote,
	onChange,
}: {
	task: Element;
	choices: SchemaChoices;
	accounts: IAccount[];
	taxNote?: string;
	onChange: () => void;
}) {
	const [tab, setTab] = useState("form");
	const [amountInvalid, setAmountInvalid] = useState(false);
	const { formatMoney } = useTenantDisplay();
	const amount = child(task, "Amount");
	const tax = child(task, "Tax");
	const touch = () => {
		syncBooking(task);
		onChange();
	};
	const owner = task.ownerDocument.getElementsByTagName("InvoiceInTask")[0]?.getElementsByTagName("Owner")[0]?.textContent || "";
	const creditor = accounts.find((account) => String(account.kto) === owner.trim());
	const templates = creditor ? Array.from(creditor.ProcessTemplates) : [];
	const other = child(task, "Other").textContent || "";
	const description = child(task, "Description").textContent || "";
	return (
		<section className="module-frame">
			<TabBar
				tab={tab}
				onTab={setTab}
				created={task.getAttribute("created") || ""}
				onRemove={task.getAttribute("isMaster") === "true" ? undefined : () => { task.remove(); onChange(); }}
				tabs={[
					{ id: "form", label: "Artikel", kind: "base" },
					{ id: "booking", label: "Buchungssätze", kind: "booking" },
				]}
			/>
			{tab === "form" ? (
				<div className="tab-base">
					<div className="booking-templates">
						<button type="button">Buchungsvorlagen</button>
						<div className="templates-pop">
							{templates.length === 0 ? (
								<p>{owner ? "Dieser Kreditor hat keine Buchungsvorlage." : "Buchungsvorlagen erscheinen, sobald der Halter (Kreditor) gewählt ist."}</p>
							) : templates.map((template, index) => (
								<button
									key={`${template.otherKto}-${index}`}
									type="button"
									onClick={() => {
										applyBookingTemplate(task, template);
										onChange();
									}}
								>
									Vorlage {index + 1}
									<br />
									{choices.nominal.find((item) => item.value === template.otherKto)?.label || template.otherKto || "ohne Konto"}
									{template.otherKto ? ` #${template.otherKto}` : ""}
									<br />
									{formatMoney(template.amount, template.unit)}
									<br />
									{template.description}
								</button>
							))}
						</div>
					</div>
					<label className={fieldClass("required", !other)}>
						<span>Aufwandskonto</span>
						<span className="field-box">
							<select value={other} onChange={(event) => { child(task, "Other").textContent = event.target.value; touch(); }}>
								<option value="" />
								{choices.nominal.map((item) => <option key={item.value} value={item.value}>{accountName(item)}</option>)}
							</select>
							<AccountNumber kto={other} />
						</span>
						<FieldMarks required hint="Gegenkonto aus der Buchungsvorlage des Kreditors." error={other ? undefined : "Pflichtfeld ohne Wert."} />
					</label>
					<label className={fieldClass("required", !amount.getAttribute("value") || amountInvalid)}>
						<span>Betrag</span>
						<span className="field-box size-money">
							<AmountTextInput value={amount.getAttribute("value") || ""} onChange={(next) => { amount.setAttribute("value", next); touch(); }} onInvalid={setAmountInvalid} />
							<CurrencyUnitSelect className="unit-select" value={amount.getAttribute("unit") || "EUR"} onChange={(unit) => { amount.setAttribute("unit", unit); touch(); }} />
						</span>
						<FieldMarks required hint="Als negativer Betrag (ausser bei STORNO)." error={amountInvalid ? FORMAT_HINT : amount.getAttribute("value") ? undefined : "Pflichtfeld ohne Wert."} />
					</label>
					<label className="schema-field">
						<span>Vorsteuer</span>
						<span className="tax-line">
							<span className={`field-box ${tax.getAttribute("region") ? "required" : "invalid"}`}>
								<select aria-label="Vorsteuer" value={tax.getAttribute("region") || ""} onChange={(event) => { tax.setAttribute("region", event.target.value); touch(); }}>
									<option value=""> </option>
									<option value="inland">Inland</option>
									<option value="EU">EU</option>
									<option value="international">Drittland</option>
								</select>
							</span>
							<FieldMarks required error={tax.getAttribute("region") ? undefined : "Pflichtfeld ohne Wert."} />
							<span className={`field-box ${schemaTaxKey(tax.getAttribute("key") || "") ? "required" : "invalid"}`}>
								<select aria-label="Steuerschlüssel" value={schemaTaxKey(tax.getAttribute("key") || "")} onChange={(event) => { tax.setAttribute("key", event.target.value); touch(); }}>
									{schemaTaxOptions(tax.getAttribute("key") || "").map((key) => <option key={key.value || "-"} value={key.value}>{key.label}</option>)}
								</select>
							</span>
							<FieldMarks required suggestion={taxNote ? `Erkannter Steuersatz ${taxNote} %` : undefined} error={tax.getAttribute("key") ? undefined : "Pflichtfeld ohne Wert."} />
							<span className={`field-box ${tax.getAttribute("type") ? "required" : "invalid"}`}>
								<select aria-label="Steuerart" value={tax.getAttribute("type") || ""} onChange={(event) => { tax.setAttribute("type", event.target.value); touch(); }}>
									<option value=""> </option>
									<option value="GOODS">Warenlieferung</option>
									<option value="SERVICE">Dienstleistung</option>
									<option value="VIRTUAL">Virtuelle Güter</option>
								</select>
							</span>
							<FieldMarks required error={tax.getAttribute("type") ? undefined : "Pflichtfeld ohne Wert."} />
						</span>
					</label>
					<label className={fieldClass("required", !description)}>
						<span>Inhaltsangabe</span>
						<span className="field-box">
							<textarea value={description} onChange={(event) => { child(task, "Description").textContent = event.target.value; touch(); }} />
						</span>
						<FieldMarks required hint="Kurze Bezeichnung dieser Position." error={description ? undefined : "Pflichtfeld ohne Wert."} />
					</label>
					<label className={fieldClass("note")}>
						<span>Notizen</span>
						<span className="field-box">
							<textarea value={child(task, "Notes").textContent || ""} onChange={(event) => { child(task, "Notes").textContent = event.target.value; onChange(); }} />
						</span>
						<FieldMarks hint="Hinweise zu dieser Position." />
					</label>
				</div>
			) : (
				<BookingPanel task={task} choices={choices} onChange={onChange} />
			)}
		</section>
	);
}

function taskMetaButton(task: Element): React.ReactNode {
	const file = task.getElementsByTagName("File")[0];
	if (!file) {
		return null;
	}
	return <IntelMetaButton metadata={intelligenceFromFile(file)} />;
}

function TabBar({
	tabs,
	tab,
	onTab,
	created,
	onRemove,
	storno,
	meta,
}: {
	tabs: { id: string; label: string; kind: "base" | "booking" | "attachment" }[];
	tab: string;
	onTab: (id: string) => void;
	created?: string;
	onRemove?: () => void;
	storno?: { checked: boolean; onChange: (next: boolean) => void };
	meta?: React.ReactNode;
}) {
	const { formatDate } = useTenantDisplay();
	const createdText = created ? `erstellt am ${formatDate(created.slice(0, 10))}` : "";
	return (
		<div className="module-tabbar">
			<div className="module-tabs">
				{tabs.map((item) => (
					<button key={item.id} type="button" className={`tab-button tab-kind-${item.kind}${tab === item.id ? " active" : ""}`} onClick={() => onTab(item.id)}>
						{item.label}
					</button>
				))}
			</div>
			<div className={storno ? "module-tab-side" : "module-tab-meta"}>
				{meta}
				{storno ? (
					<label className="storno-toggle">
						<input type="checkbox" checked={storno.checked} onChange={(event) => storno.onChange(event.target.checked)} />
						STORNO
					</label>
				) : null}
				{createdText ? <span>{createdText}</span> : null}
				{onRemove ? <button type="button" className="tab-remove" title={`${tabs[0]?.label || "Element"} löschen`} onClick={(event) => { event.stopPropagation(); onRemove(); }}>{tabs[0]?.label} X</button> : null}
			</div>
		</div>
	);
}

function AccountPair({
	value,
	options,
	onChange,
}: {
	value: string;
	options: { value: string; label: string }[];
	onChange: (next: string) => void;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const shown = draft ?? value;
	const known = options.some((item) => item.value === value);
	const commit = (next: string) => {
		if (next === "" || options.some((item) => item.value === next)) {
			setDraft(null);
			onChange(next);
			return;
		}
		setDraft(next);
	};
	return (
		<>
			<input className="account-kto" aria-label="Kontonummer" inputMode="numeric" value={shown} onChange={(event) => commit(event.target.value)} />
			<select className="account-kto-pick" aria-label="Konto auswählen" value={known ? value : ""} onChange={(event) => { setDraft(null); onChange(event.target.value); }}>
				<option value="" />
				{options.map((item) => <option key={item.value} value={item.value}>{item.value}</option>)}
			</select>
			<span className="account-sep">|</span>
			<select className="account-name" aria-label="Name" value={known ? value : ""} onChange={(event) => { setDraft(null); onChange(event.target.value); }}>
				<option value="" />
				{options.map((item) => <option key={item.value} value={item.value}>{accountName(item)}</option>)}
			</select>
		</>
	);
}

function textValue(task: Element, name: string): string {
	return child(task, name).textContent || "";
}

function setText(task: Element, name: string, value: string) {
	child(task, name).textContent = value;
}

function BookingPanel({ task, choices, onChange }: { task: Element; choices: SchemaChoices; onChange: () => void }) {
	const { formatDate } = useTenantDisplay();
	const booking = bookingOf(task);
	const [amountInvalid, setAmountInvalid] = useState(false);
	const credit = booking.getAttribute("credit") || "";
	const debit = booking.getAttribute("debit") || "";
	const derived = "Wird aus den Angaben der Rechnung übernommen.";
	const taxKey = booking.getAttribute("taxKey") || "";
	return (
		<div className="tab-booking">
			<label className={fieldClass("derived")}>
				<span>Typ</span>
				<span className="field-box"><span className="schema-value">{task.getAttribute("type") || ""}</span></span>
				<FieldMarks suggestion={derived} />
			</label>
			<label className={fieldClass("derived")}>
				<span>Datum</span>
				<span className="field-box size-short"><span className="schema-value">{formatDate((booking.getAttribute("date") || "").slice(0, 10))}</span></span>
				<FieldMarks suggestion={derived} />
			</label>
			<label className={fieldClass("required", !credit)}>
				<span>Soll</span>
				<span className="field-box account-pair">
					<AccountPair value={credit} options={choices.account} onChange={(next) => { booking.setAttribute("credit", next); onChange(); }} />
				</span>
				<FieldMarks required error={credit ? undefined : "Pflichtfeld ohne Wert."} />
			</label>
			<label className={fieldClass("required", !debit)}>
				<span>Haben</span>
				<span className="field-box account-pair">
					<AccountPair value={debit} options={choices.account} onChange={(next) => { booking.setAttribute("debit", next); onChange(); }} />
				</span>
				<FieldMarks required error={debit ? undefined : "Pflichtfeld ohne Wert."} />
			</label>
			<label className={fieldClass("required", amountInvalid || !booking.getAttribute("amountValue"))}>
				<span>Betrag</span>
				<span className="field-box size-money">
					<AmountTextInput value={booking.getAttribute("amountValue") || ""} onChange={(next) => { booking.setAttribute("amountValue", next); onChange(); }} onInvalid={setAmountInvalid} />
					<CurrencyUnitSelect className="unit-select" value={booking.getAttribute("amountUnit") || "EUR"} onChange={(unit) => { booking.setAttribute("amountUnit", unit); onChange(); }} />
				</span>
				<FieldMarks required error={amountInvalid ? FORMAT_HINT : booking.getAttribute("amountValue") ? undefined : "Pflichtfeld ohne Wert."} />
			</label>
			<label className={fieldClass("required", !taxKey.trim())}>
				<span>Umsatzsteuer</span>
				<span className="field-box">
					<select value={taxKey} onChange={(event) => { booking.setAttribute("taxKey", event.target.value); onChange(); }}>
						{taxOptions(taxKey).map((key) => <option key={key.value || "-"} value={key.value}>{key.label}</option>)}
					</select>
				</span>
				<FieldMarks required error={taxKey.trim() ? undefined : "Pflichtfeld ohne Wert."} />
			</label>
			<label className={fieldClass("derived")}>
				<span>Beleg Nummer</span>
				<span className="field-box"><span className="schema-value">{booking.getAttribute("refID") || ""}</span></span>
				<FieldMarks suggestion={derived} />
			</label>
			<label className={fieldClass("derived")}>
				<span>Beleg Inhalt</span>
				<span className="field-box"><textarea readOnly value={booking.getAttribute("description") || ""} /></span>
				<FieldMarks suggestion={derived} />
			</label>
		</div>
	);
}

function FileFields({ task, onChange }: { task: Element; onChange: () => void }) {
	const { tenantId, yearId } = useParams();
	const copies = useFiledCopies(tenantId, yearId);
	const file = task.getElementsByTagName("File")[0];
	if (!file) {
		return <div className="tab-attachment"><p>Kein Anhang</p></div>;
	}
	const fileName = `${file.getAttribute("fileName") || ""}${file.getAttribute("fileExtension") || ""}`;
	const uploadName = file.getAttribute("uploadName") || "";
	const shownName = fileName || uploadName;
	const kind = contentForTask(task);
	if (kind && file.getAttribute("type") !== kind) {
		file.setAttribute("type", kind);
	}
	const inTransfer = `${file.getAttribute("uploadSrc") || ""}${file.getAttribute("src") || ""}`.includes("/transfer/");
	const hash = (file.getAttribute("hashcode") || "").toLowerCase();
	const fileWarn = copies
		? (inTransfer && filedMatch(copies, uploadName, hash) ? "filed" : binderWarn(copies, hash))
		: "";
	const metadata = intelligenceFromFile(file);
	return (
		<div className="tab-attachment">
			<p className="file-place">
				{inTransfer
					? "Die Datei liegt im Transfer. Beim Speichern wird sie in den Ablageordner verschoben. Solange es nur diese eine Datei gibt, gibt es keine zweite Ansicht."
					: "Die Datei ist abgeheftet und liegt im Ablageordner, nicht mehr im Transfer."}
				{" "}
				<IntelMetaButton metadata={metadata} />
			</p>
			<label className={fieldClass("derived")}>
				<span>Dateiname</span>
				<span className="field-box">
					<span className="schema-value">{shownName}{uploadName && uploadName !== shownName ? ` (${uploadName})` : ""}<FileDuplicateMark warn={fileWarn} /></span>
				</span>
				<FieldMarks suggestion="Wird aus der Datei übernommen." />
			</label>
			<DoctypeField file={file} onChange={onChange} />
			<label className={fieldClass("derived")}>
				<span>MIME-Typ</span>
				<span className="field-box">
					<span className="schema-value">{file.getAttribute("mimeType") || ""}</span>
				</span>
				<FieldMarks suggestion="Wird aus der Datei übernommen." />
			</label>
			<label className={fieldClass("derived")}>
				<span>Dokument Art</span>
				<span className="field-box">
					<span className="schema-value">{documentKindLabel(task)}</span>
				</span>
				<FieldMarks suggestion="Entspricht dem Task, zu dem die Datei gehört." />
			</label>
		</div>
	);
}

function syncCounterBooking(task: Element, nominal: string) {
	const booking = bookingOf(task);
	const owner = task.ownerDocument.getElementsByTagName("Owner")[0]?.textContent || "";
	const amount = child(task, "Amount");
	const raw = Number((amount.getAttribute("value") || "").replace(",", "."));
	booking.setAttribute("amountUnit", amount.getAttribute("unit") || "EUR");
	booking.setAttribute("description", textValue(task, "Description"));
	booking.setAttribute("refID", textValue(task, "RefID"));
	if (!booking.getAttribute("date")) {
		booking.setAttribute("date", task.getAttribute("date") || "");
	}
	if (Number.isNaN(raw) || raw === 0) {
		return;
	}
	if (raw > 0) {
		booking.setAttribute("amountValue", String(raw));
		booking.setAttribute("credit", owner);
		booking.setAttribute("debit", nominal);
	} else {
		booking.setAttribute("amountValue", String(raw * -1));
		booking.setAttribute("credit", nominal);
		booking.setAttribute("debit", owner);
	}
}

function MoneyTask({
	task,
	choices,
	onChange,
	title,
	nominal,
	withFile,
}: {
	task: Element;
	choices: SchemaChoices;
	onChange: () => void;
	title: string;
	nominal?: string;
	withFile?: boolean;
}) {
	const [tab, setTab] = useState("form");
	const amount = child(task, "Amount");
	const touch = () => {
		if (nominal) {
			syncCounterBooking(task, nominal);
		} else {
			const booking = bookingOf(task);
			booking.setAttribute("amountValue", amount.getAttribute("value") || "");
			booking.setAttribute("amountUnit", amount.getAttribute("unit") || "EUR");
			booking.setAttribute("description", textValue(task, "Description"));
			booking.setAttribute("refID", textValue(task, "RefID"));
			if (!booking.getAttribute("date")) {
				booking.setAttribute("date", task.getAttribute("date") || "");
			}
		}
		onChange();
	};
	const tabs: { id: string; label: string; kind: "base" | "booking" | "attachment" }[] = [
		{ id: "form", label: title, kind: "base" },
		{ id: "booking", label: "Buchungssätze", kind: "booking" },
	];
	if (withFile) {
		tabs.push({ id: "file", label: "Anhang", kind: "attachment" });
	}
	return (
		<section className="module-frame">
			<TabBar tab={tab} onTab={setTab} created={task.getAttribute("created") || ""} onRemove={() => { task.remove(); onChange(); }} tabs={tabs} meta={withFile ? taskMetaButton(task) : null} />
			{tab === "booking" ? <BookingPanel task={task} choices={choices} onChange={onChange} /> : tab === "file" ? <FileFields task={task} onChange={onChange} /> : (
				<div className="tab-base">
					{title === "Zahlbeleg" && (
						<label className={fieldClass("required", !(task.getAttribute("date") || "").trim(), "driver")}>Belegdatum
							<span className="field-box size-short">
								<DateTextInput iso={(task.getAttribute("date") || "").slice(0, 10)} onIso={(next) => { task.setAttribute("date", next); bookingOf(task).setAttribute("date", next); onChange(); }} />
							</span>
						</label>
					)}
					<label className={fieldClass("required", !(amount.getAttribute("value") || "").trim())}>Betrag
						<span className="field-box size-money">
							<AmountTextInput value={amount.getAttribute("value") || ""} onChange={(next) => { amount.setAttribute("value", next); touch(); }} />
							<CurrencyUnitSelect className="unit-select" value={amount.getAttribute("unit") || "EUR"} onChange={(unit) => { amount.setAttribute("unit", unit); touch(); }} />
						</span>
					</label>
					<label className={fieldClass("optional")}>Rechnungsnummer
						<input value={textValue(task, "RefID")} onChange={(event) => { setText(task, "RefID", event.target.value); touch(); }} />
					</label>
					<label className={fieldClass("note")}>Inhaltsangabe
						<textarea value={textValue(task, "Description")} onChange={(event) => { setText(task, "Description", event.target.value); touch(); }} />
					</label>
					<label className={fieldClass("note")}>Notizen
						<textarea value={textValue(task, "Notes")} onChange={(event) => { setText(task, "Notes", event.target.value); onChange(); }} />
					</label>
				</div>
			)}
		</section>
	);
}

function PlainTask({
	task,
	choices,
	onChange,
	title,
}: {
	task: Element;
	choices: SchemaChoices;
	onChange: () => void;
	title: string;
}) {
	const [tab, setTab] = useState("form");
	const attachment = task.tagName === "AttachmentTask";
	return (
		<section className="module-frame">
			<TabBar
				tab={tab}
				onTab={setTab}
				created={task.getAttribute("created") || ""}
				onRemove={() => { task.remove(); onChange(); }}
				tabs={[
					{ id: "form", label: title, kind: "base" },
					{ id: "file", label: "Anhang", kind: "attachment" },
				]}
				meta={taskMetaButton(task)}
			/>
			{tab === "file" ? <FileFields task={task} onChange={onChange} /> : (
				<div className="tab-base">
					<label className={fieldClass("required", !(task.getAttribute("date") || "").trim(), "driver")}>Belegdatum
						<span className="field-box size-short">
							<DateTextInput iso={(task.getAttribute("date") || "").slice(0, 10)} onIso={(next) => { task.setAttribute("date", next); onChange(); }} />
						</span>
					</label>
					{attachment && (
						<label className={fieldClass("required", !textValue(task, "Owner").trim(), "driver")}>Halter (Kreditor)
							<span className="field-box">
								<select value={textValue(task, "Owner")} onChange={(event) => { setText(task, "Owner", event.target.value); onChange(); }}>
									<option value="" />
									{choices.kreditor.map((item) => <option key={item.value} value={item.value}>{accountName(item)}</option>)}
								</select>
								<AccountNumber kto={textValue(task, "Owner")} />
							</span>
						</label>
					)}
					{attachment && (
						<label className={fieldClass("optional")}>Dokumentenart
							<select value={task.getAttribute("type") || ""} onChange={(event) => {
								task.setAttribute("type", event.target.value);
								const file = task.getElementsByTagName("File")[0];
								if (file) {
									file.setAttribute("type", event.target.value || "doc-undefined");
								}
								onChange();
							}}>
								{attachmentKinds.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
							</select>
						</label>
					)}
					{attachment && (
						<label className={fieldClass("required", !textValue(task, "DocName").trim())}>Dokument Name
							<input value={textValue(task, "DocName")} onChange={(event) => { setText(task, "DocName", event.target.value); onChange(); }} />
						</label>
					)}
					<label className={fieldClass("optional")}>{attachment ? "Beleg Kennzeichen" : "Dokumentennummer"}
						<input value={textValue(task, "RefID")} onChange={(event) => { setText(task, "RefID", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("note")}>Inhaltsangabe
						<textarea value={textValue(task, "Description")} onChange={(event) => { setText(task, "Description", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("note")}>Notizen
						<textarea value={textValue(task, "Notes")} onChange={(event) => { setText(task, "Notes", event.target.value); onChange(); }} />
					</label>
				</div>
			)}
		</section>
	);
}

function bankSourceOptions(accounts: IAccount[], rootStore: React.ContextType<typeof RootStoreContext>) {
	const bankAccounts = accounts.filter((account) => account.classes.split(/\s+/).includes("bank") || account.classes.split(/\s+/).includes("self"));
	const fromLedger = (bankAccounts.length > 0 ? bankAccounts : accounts).map((account) => ({
		value: String(account.kto),
		label: `${account.Name} (${account.kto})`,
	}));
	const fromBanks = Array.from(rootStore?.bankListStore.banks.values() || []).map((bank) => ({
		value: bank.kto,
		label: `${bank.BankAccountDetail.AccountNick || bank.BankAccountDetail.AccountName || bank.kto} (${bank.kto})`,
	}));
	return Array.from(new Map([...fromBanks, ...fromLedger].map((item) => [item.value, item])).values());
}

function statusLabel(status: string) {
	if (status === "pending") {
		return "wartet auf Freigabe";
	}
	if (status === "sent") {
		return "ausgeführt";
	}
	if (status === "failed") {
		return "fehlgeschlagen";
	}
	return status || "Entwurf";
}

function SepaTransferView({
	task,
	accounts,
	onChange,
}: {
	task: Element;
	accounts: IAccount[];
	onChange: () => void;
}) {
	const [tab, setTab] = useState("form");
	const [scaOpen, setScaOpen] = useState(false);
	const [sendNote, setSendNote] = useState("");
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, binderId, processId } = useParams();
	const amount = child(task, "Amount");
	const sourceOptions = bankSourceOptions(accounts, rootStore);
	const sourceEmpty = !textValue(task, "SourceAccount").trim();
	const nameEmpty = !textValue(task, "RecipientName").trim();
	const ibanEmpty = !textValue(task, "RecipientIban").trim();
	const amountEmpty = !(amount.getAttribute("value") || "").trim();
	const status = task.getAttribute("status") || "draft";
	const canSend = Boolean(tenantId && yearId && binderId && processId && !sourceEmpty && !nameEmpty && !ibanEmpty && !amountEmpty && status !== "sent");
	const onFinished = (outcome: FinTsActionOutcome) => {
		if (outcome === "ok") {
			task.setAttribute("status", "sent");
			setSendNote("Überweisung ausgeführt.");
		} else if (outcome === "sca") {
			task.setAttribute("status", "pending");
			setSendNote("Freigabe nötig – TAN eingeben und ggf. erneut senden.");
		} else {
			task.setAttribute("status", "failed");
			setSendNote("Überweisung fehlgeschlagen.");
		}
		onChange();
	};
	return (
		<section className="module-frame">
			<TabBar
				tab={tab}
				onTab={setTab}
				created={task.getAttribute("created") || ""}
				onRemove={() => { task.remove(); onChange(); }}
				tabs={[
					{ id: "form", label: "SEPA-Überweisung", kind: "base" },
					{ id: "file", label: "Anhang", kind: "attachment" },
				]}
				meta={taskMetaButton(task)}
			/>
			{tab === "file" ? <FileFields task={task} onChange={onChange} /> : (
				<div className="tab-base">
					<p className="dashboard-note">Zuerst speichern, dann „An Bank senden“. Bei photoTAN erscheint der Freigabe-Dialog.</p>
					<label className={fieldClass("optional")}>Status
						<span className="field-box"><span className="schema-value">{statusLabel(status)}</span></span>
					</label>
					<label className={fieldClass("required", sourceEmpty, "driver")}>Quellkonto
						<span className="field-box">
							<select value={textValue(task, "SourceAccount")} onChange={(event) => { setText(task, "SourceAccount", event.target.value); onChange(); }}>
								<option value="" />
								{sourceOptions.map((item) => <option key={item.value} value={item.value}>{accountName(item)}</option>)}
							</select>
							<AccountNumber kto={textValue(task, "SourceAccount")} />
						</span>
						<FieldMarks required error={sourceEmpty ? "Pflichtfeld ohne Wert." : undefined} />
					</label>
					<label className={fieldClass("required", nameEmpty)}>Empfänger
						<input value={textValue(task, "RecipientName")} onChange={(event) => { setText(task, "RecipientName", event.target.value); onChange(); }} />
						<FieldMarks required error={nameEmpty ? "Pflichtfeld ohne Wert." : undefined} />
					</label>
					<label className={fieldClass("required", ibanEmpty)}>IBAN
						<input value={textValue(task, "RecipientIban")} onChange={(event) => { setText(task, "RecipientIban", event.target.value); onChange(); }} />
						<FieldMarks required error={ibanEmpty ? "Pflichtfeld ohne Wert." : undefined} />
					</label>
					<label className={fieldClass("optional")}>BIC
						<input value={textValue(task, "RecipientBic")} onChange={(event) => { setText(task, "RecipientBic", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("optional")}>Land
						<input value={textValue(task, "RecipientCountry") || "DE"} onChange={(event) => { setText(task, "RecipientCountry", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("required", amountEmpty)}>Betrag
						<span className="field-box size-money">
							<AmountTextInput value={amount.getAttribute("value") || ""} onChange={(next) => { amount.setAttribute("value", next); onChange(); }} />
							<CurrencyUnitSelect className="unit-select" value={amount.getAttribute("unit") || "EUR"} onChange={(unit) => { amount.setAttribute("unit", unit); onChange(); }} />
						</span>
						<FieldMarks required error={amountEmpty ? "Pflichtfeld ohne Wert." : undefined} />
					</label>
					<label className={fieldClass("optional")}>Ausführungsdatum
						<span className="field-box size-short">
							<DateTextInput iso={(textValue(task, "ExecutionDate") || task.getAttribute("date") || "").slice(0, 10)} onIso={(next) => { setText(task, "ExecutionDate", next); onChange(); }} />
						</span>
					</label>
					<label className={fieldClass("note")}>Verwendungszweck
						<textarea value={textValue(task, "UsageText")} onChange={(event) => { setText(task, "UsageText", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("note")}>Notizen
						<textarea value={textValue(task, "Notes")} onChange={(event) => { setText(task, "Notes", event.target.value); onChange(); }} />
					</label>
					{(textValue(task, "StatusMessage") || "").trim() ? (
						<label className={fieldClass("note")}>Statusmeldung
							<textarea value={textValue(task, "StatusMessage")} readOnly />
						</label>
					) : null}
					{sendNote ? <p className="dashboard-note">{sendNote}</p> : null}
					{!processId ? <p className="dashboard-note">Zum Senden zuerst den Vorgang speichern.</p> : null}
					<button
						type="button"
						disabled={!canSend}
						onClick={() => {
							void (async () => {
								try {
									const process = task.ownerDocument.documentElement;
									const binder = binderId || process.getAttribute("binder") || "";
									const xml = new XMLSerializer().serializeToString(process);
									await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(processId!)}`, xml);
									setScaOpen(true);
								} catch (err) {
									setSendNote(err instanceof Error ? err.message : "Speichern vor dem Senden fehlgeschlagen.");
								}
							})();
						}}
					>
						An Bank senden
					</button>
				</div>
			)}
			{tenantId && yearId && binderId && processId ? (
				<FinTsScaDialog
					open={scaOpen}
					tenantId={tenantId}
					bankAccount={textValue(task, "SourceAccount")}
					title="SEPA-Überweisung freigeben"
					runAction={() => api.sepaTransfer(tenantId, Number(yearId), binderId, processId)}
					onClose={() => setScaOpen(false)}
					onFinished={onFinished}
				/>
			) : null}
		</section>
	);
}

function SepaDirectDebitView({
	task,
	accounts,
	onChange,
}: {
	task: Element;
	accounts: IAccount[];
	onChange: () => void;
}) {
	const [tab, setTab] = useState("form");
	const [scaOpen, setScaOpen] = useState(false);
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, binderId, processId } = useParams();
	const amount = child(task, "Amount");
	const sourceOptions = bankSourceOptions(accounts, rootStore);
	const status = task.getAttribute("status") || "draft";
	const ready = Boolean(
		tenantId && yearId && binderId && processId
		&& textValue(task, "SourceAccount").trim()
		&& textValue(task, "DebtorName").trim()
		&& textValue(task, "DebtorIban").trim()
		&& textValue(task, "MandateRef").trim()
		&& textValue(task, "CreditorId").trim()
		&& (amount.getAttribute("value") || "").trim()
		&& status !== "sent",
	);
	return (
		<section className="module-frame">
			<TabBar
				tab={tab}
				onTab={setTab}
				created={task.getAttribute("created") || ""}
				onRemove={() => { task.remove(); onChange(); }}
				tabs={[
					{ id: "form", label: "SEPA-Bankeinzug", kind: "base" },
					{ id: "file", label: "Anhang", kind: "attachment" },
				]}
				meta={taskMetaButton(task)}
			/>
			{tab === "file" ? <FileFields task={task} onChange={onChange} /> : (
				<div className="tab-base">
					<label className={fieldClass("optional")}>Status
						<span className="field-box"><span className="schema-value">{statusLabel(status)}</span></span>
					</label>
					<label className={fieldClass("required", !textValue(task, "SourceAccount").trim(), "driver")}>Einzugskonto
						<span className="field-box">
							<select value={textValue(task, "SourceAccount")} onChange={(event) => { setText(task, "SourceAccount", event.target.value); onChange(); }}>
								<option value="" />
								{sourceOptions.map((item) => <option key={item.value} value={item.value}>{accountName(item)}</option>)}
							</select>
						</span>
					</label>
					<label className={fieldClass("required", !textValue(task, "DebtorName").trim())}>Zahlungspflichtiger
						<input value={textValue(task, "DebtorName")} onChange={(event) => { setText(task, "DebtorName", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("required", !textValue(task, "DebtorIban").trim())}>IBAN
						<input value={textValue(task, "DebtorIban")} onChange={(event) => { setText(task, "DebtorIban", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("optional")}>BIC
						<input value={textValue(task, "DebtorBic")} onChange={(event) => { setText(task, "DebtorBic", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("required", !textValue(task, "MandateRef").trim())}>Mandatsreferenz
						<input value={textValue(task, "MandateRef")} onChange={(event) => { setText(task, "MandateRef", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("optional")}>Mandatsdatum
						<span className="field-box size-short">
							<DateTextInput iso={(textValue(task, "MandateDate") || "").slice(0, 10)} onIso={(next) => { setText(task, "MandateDate", next); onChange(); }} />
						</span>
					</label>
					<label className={fieldClass("required", !textValue(task, "CreditorId").trim())}>Gläubiger-ID
						<input value={textValue(task, "CreditorId")} onChange={(event) => { setText(task, "CreditorId", event.target.value); onChange(); }} />
					</label>
					<label className={fieldClass("required", !(amount.getAttribute("value") || "").trim())}>Betrag
						<span className="field-box size-money">
							<AmountTextInput value={amount.getAttribute("value") || ""} onChange={(next) => { amount.setAttribute("value", next); onChange(); }} />
							<CurrencyUnitSelect className="unit-select" value={amount.getAttribute("unit") || "EUR"} onChange={(unit) => { amount.setAttribute("unit", unit); onChange(); }} />
						</span>
					</label>
					<label className={fieldClass("note")}>Verwendungszweck
						<textarea value={textValue(task, "UsageText")} onChange={(event) => { setText(task, "UsageText", event.target.value); onChange(); }} />
					</label>
					<button
						type="button"
						disabled={!ready}
						onClick={() => {
							void (async () => {
								const process = task.ownerDocument.documentElement;
								const binder = binderId || process.getAttribute("binder") || "";
								const xml = new XMLSerializer().serializeToString(process);
								await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(processId!)}`, xml);
								setScaOpen(true);
							})();
						}}
					>
						An Bank senden
					</button>
				</div>
			)}
			{tenantId && yearId && binderId && processId ? (
				<FinTsScaDialog
					open={scaOpen}
					tenantId={tenantId}
					bankAccount={textValue(task, "SourceAccount")}
					title="SEPA-Bankeinzug freigeben"
					runAction={() => api.sepaDirectDebit(tenantId, Number(yearId), binderId, processId)}
					onClose={() => setScaOpen(false)}
					onFinished={(outcome) => {
						task.setAttribute("status", outcome === "ok" ? "sent" : outcome === "sca" ? "pending" : "failed");
						onChange();
					}}
				/>
			) : null}
		</section>
	);
}

function BankBalancingView({
	task,
	accounts,
	onChange,
}: {
	task: Element;
	accounts: IAccount[];
	onChange: () => void;
}) {
	const [scaOpen, setScaOpen] = useState(false);
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, binderId, processId } = useParams();
	const amount = child(task, "Amount");
	const sourceOptions = bankSourceOptions(accounts, rootStore);
	const status = task.getAttribute("status") || "draft";
	const ready = Boolean(
		tenantId && yearId && binderId && processId
		&& textValue(task, "Owner").trim()
		&& textValue(task, "Other").trim()
		&& (amount.getAttribute("value") || "").trim()
		&& status !== "sent",
	);
	return (
		<section className="module-frame">
			<div className="tab-base">
				<h3>Kontoausgleich / interner Übertrag</h3>
				<label className={fieldClass("optional")}>Status
					<span className="field-box"><span className="schema-value">{statusLabel(status)}</span></span>
				</label>
				<label className={fieldClass("required", !textValue(task, "Owner").trim(), "driver")}>Von Konto
					<span className="field-box">
						<select value={textValue(task, "Owner")} onChange={(event) => { setText(task, "Owner", event.target.value); onChange(); }}>
							<option value="" />
							{sourceOptions.map((item) => <option key={item.value} value={item.value}>{accountName(item)}</option>)}
						</select>
					</span>
				</label>
				<label className={fieldClass("required", !textValue(task, "Other").trim())}>Nach Konto
					<span className="field-box">
						<select value={textValue(task, "Other")} onChange={(event) => { setText(task, "Other", event.target.value); onChange(); }}>
							<option value="" />
							{sourceOptions.map((item) => <option key={`d-${item.value}`} value={item.value}>{accountName(item)}</option>)}
						</select>
					</span>
				</label>
				<label className={fieldClass("required", !(amount.getAttribute("value") || "").trim())}>Betrag
					<span className="field-box size-money">
						<AmountTextInput value={amount.getAttribute("value") || ""} onChange={(next) => { amount.setAttribute("value", next); onChange(); }} />
						<CurrencyUnitSelect className="unit-select" value={amount.getAttribute("unit") || "EUR"} onChange={(unit) => { amount.setAttribute("unit", unit); onChange(); }} />
					</span>
				</label>
				<label className={fieldClass("note")}>Beschreibung
					<textarea value={textValue(task, "Description")} onChange={(event) => { setText(task, "Description", event.target.value); onChange(); }} />
				</label>
				<button
					type="button"
					disabled={!ready}
					onClick={() => {
						void (async () => {
							const process = task.ownerDocument.documentElement;
							const binder = binderId || process.getAttribute("binder") || "";
							const xml = new XMLSerializer().serializeToString(process);
							await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(processId!)}`, xml);
							setScaOpen(true);
						})();
					}}
				>
					An Bank senden
				</button>
			</div>
			{tenantId && yearId && binderId && processId ? (
				<FinTsScaDialog
					open={scaOpen}
					tenantId={tenantId}
					bankAccount={textValue(task, "Owner")}
					title="Internen Übertrag freigeben"
					runAction={() => api.internalTransfer(tenantId, Number(yearId), binderId, processId)}
					onClose={() => setScaOpen(false)}
					onFinished={(outcome) => {
						task.setAttribute("status", outcome === "ok" ? "sent" : outcome === "sca" ? "pending" : "failed");
						onChange();
					}}
				/>
			) : null}
		</section>
	);
}

function ReminderView({ task, onChange }: { task: Element; onChange: () => void }) {
	const date = (task.getAttribute("date") || "").slice(0, 10);
	return (
		<section className="task-block">
			<h3>Termin / Erinnerung</h3>
			<label>
				Datum
				<DateTextInput iso={date} onIso={(next) => { task.setAttribute("date", next); onChange(); }} />
			</label>
			<label>
				Text
				<textarea value={textValue(task, "Description")} onChange={(event) => { setText(task, "Description", event.target.value); onChange(); }} />
			</label>
		</section>
	);
}

export function TaskContent({
	task,
	schema,
	choices,
	accounts,
	suggestions,
	taxNote,
	onChange,
	selected,
	onSelect,
}: {
	task: Element;
	schema: FormSchema | null;
	choices: SchemaChoices;
	accounts: IAccount[];
	suggestions?: Record<string, string>;
	taxNote?: string;
	onChange: () => void;
	selected?: boolean;
	onSelect?: () => void;
}) {
	const [tab, setTab] = useState("form");
	let body: React.ReactNode;
	if (task.tagName === "CommodityTask") {
		body = <CommodityView task={task} choices={choices} accounts={accounts} taxNote={taxNote} onChange={onChange} />;
	} else if (task.tagName === "DiscountTask") {
		body = <MoneyTask task={task} choices={choices} onChange={onChange} title="Skonto" nominal="5730" />;
	} else if (task.tagName === "DunningFeeTask") {
		body = <MoneyTask task={task} choices={choices} onChange={onChange} title="Mahngebühr" nominal="6430" withFile />;
	} else if (task.tagName === "PaymentTask") {
		body = <MoneyTask task={task} choices={choices} onChange={onChange} title="Zahlbeleg" withFile />;
	} else if (task.tagName === "SepaTransferTask") {
		body = <SepaTransferView task={task} accounts={accounts} onChange={onChange} />;
	} else if (task.tagName === "SepaDirectDebitTask") {
		body = <SepaDirectDebitView task={task} accounts={accounts} onChange={onChange} />;
	} else if (task.tagName === "BankBalancingTask") {
		body = <BankBalancingView task={task} accounts={accounts} onChange={onChange} />;
	} else if (task.tagName === "DeliveryNoteTask") {
		body = <PlainTask task={task} choices={choices} onChange={onChange} title="Lieferschein" />;
	} else if (task.tagName === "AttachmentTask") {
		body = <PlainTask task={task} choices={choices} onChange={onChange} title="Anhang" />;
	} else if (task.tagName === "ReminderTask") {
		body = <ReminderView task={task} onChange={onChange} />;
	} else {
		const title = taskTitle(task.tagName);
		const invoiceForm = schema ? {
			...schema,
			groups: schema.groups.map((group) => ({
				...group,
				fields: group.fields.filter((field) => field.xpath !== "@isStorno"),
			})),
		} : null;
		const form = task.tagName === INVOICE_IN && invoiceForm
			? <SchemaEditor schema={invoiceForm} context={task} choices={choices} onChange={onChange} bare suggestions={suggestions} />
			: <p>{title}</p>;
		const setStorno = (next: boolean) => {
			task.setAttribute("isStorno", next ? "true" : "false");
			Array.from(task.ownerDocument.getElementsByTagName("CommodityTask")).forEach((line) => {
				line.setAttribute("isStorno", next ? "true" : "false");
				syncBooking(line);
			});
			const file = task.getElementsByTagName("File")[0];
			if (file && (file.getAttribute("type") || "").startsWith("doc-invoice-in")) {
				file.setAttribute("type", next ? "doc-invoice-in-storno" : "doc-invoice-in");
			}
			onChange();
		};
		body = (
			<section className="module-frame">
				<TabBar
					tab={tab}
					onTab={setTab}
					created={task.getAttribute("created") || ""}
					storno={task.tagName === INVOICE_IN ? { checked: task.getAttribute("isStorno") === "true", onChange: setStorno } : undefined}
					tabs={[
						{ id: "form", label: title, kind: "base" },
						{ id: "file", label: "Anhang", kind: "attachment" },
					]}
					meta={taskMetaButton(task)}
				/>
				{tab === "form" ? <div className="tab-base">{form}</div> : <FileFields task={task} onChange={onChange} />}
			</section>
		);
	}
	return (
		<div className={`task-select${selected ? " is-selected" : ""}`} onClick={onSelect}>
			{body}
		</div>
	);
}

function fileDoctype(file: Element): string {
	const rawType = file.getAttribute("doctype") || "";
	return rawType === "undefined" ? "" : rawType;
}

export function missingFileType(process: Element): string[] {
	const missing = Array.from(process.getElementsByTagName("File")).some((file) => {
		const value = file.getAttribute("doctype") || "";
		return value !== "digital" && value !== "paper";
	});
	return missing ? ["Datei Typ"] : [];
}

export function missingBookingTax(process: Element): string[] {
	const missing = Array.from(process.getElementsByTagName("Booking")).some((booking) => !(booking.getAttribute("taxKey") || "").trim());
	return missing ? ["Umsatzsteuer"] : [];
}

export function missingTaskFields(process: Element): string[] {
	const missing: string[] = [];
	const tasks = Array.from(process.getElementsByTagName("Tasks")[0]?.children || []);
	for (const task of tasks) {
		if (task.tagName === "CommodityTask") {
			if (!(task.getElementsByTagName("Other")[0]?.textContent || "").trim()) {
				missing.push("Aufwandskonto");
			}
			if (!(task.getElementsByTagName("Amount")[0]?.getAttribute("value") || "").trim()) {
				missing.push("Betrag");
			}
			if (!(task.getElementsByTagName("Description")[0]?.textContent || "").trim()) {
				missing.push("Inhaltsangabe");
			}
			const tax = task.getElementsByTagName("Tax")[0];
			if (!(tax?.getAttribute("region") || "").trim()) {
				missing.push("Vorsteuer");
			}
			if (!(tax?.getAttribute("key") || "").trim()) {
				missing.push("Steuerschlüssel");
			}
			if (!(tax?.getAttribute("type") || "").trim()) {
				missing.push("Steuerart");
			}
		}
		if (task.tagName === "SepaTransferTask") {
			if (!(task.getElementsByTagName("SourceAccount")[0]?.textContent || "").trim()) {
				missing.push("Quellkonto");
			}
			if (!(task.getElementsByTagName("RecipientName")[0]?.textContent || "").trim()) {
				missing.push("Empfänger");
			}
			if (!(task.getElementsByTagName("RecipientIban")[0]?.textContent || "").trim()) {
				missing.push("IBAN");
			}
			if (!(task.getElementsByTagName("Amount")[0]?.getAttribute("value") || "").trim()) {
				missing.push("Betrag");
			}
			continue;
		}
		const booking = task.getElementsByTagName("Booking")[0];
		if (!booking || task.tagName === "InvoiceInTask" || task.tagName === "ShoppingTask") {
			continue;
		}
		if (!(booking.getAttribute("credit") || "").trim()) {
			missing.push("Soll");
		}
		if (!(booking.getAttribute("debit") || "").trim()) {
			missing.push("Haben");
		}
		if (!(booking.getAttribute("amountValue") || "").trim()) {
			missing.push("Betrag");
		}
	}
	return missing;
}

function DoctypeField({ file, onChange, className }: { file: Element; onChange: () => void; className?: string }) {
	const doctype = fileDoctype(file);
	const filled = doctype === "digital" || doctype === "paper";
	return (
		<label className={fieldClass("required", !filled, className)}>
			<span>Datei Typ</span>
			<span className="field-box">
				<select aria-label="Datei Typ" value={doctype} onChange={(event) => { file.setAttribute("doctype", event.target.value); onChange(); }}>
					<option value=""> </option>
					<option value="digital">digitales Dokument</option>
					<option value="paper">Papier-Dokument</option>
				</select>
			</span>
			<FieldMarks required error={filled ? undefined : "Pflichtfeld ohne Wert."} />
		</label>
	);
}

export function FileTypeSelect({ file, onChange }: { file: Element | null | undefined; onChange: () => void }) {
	if (!file) {
		return null;
	}
	return <DoctypeField file={file} onChange={onChange} className="preview-doctype" />;
}

export type TaskFileInfo = { name: string; transferName: string; src: string; place: "transfer" | "ablage"; node: Element };

function describeTaskFile(file: Element): TaskFileInfo | null {
	const uploadName = file.getAttribute("uploadName") || "";
	const extension = file.getAttribute("fileExtension") || "";
	const composed = `${file.getAttribute("fileName") || ""}${extension}`;
	let name = uploadName || composed;
	if (extension && name && !name.toLowerCase().endsWith(extension.toLowerCase())) {
		name = `${name}${extension}`;
	}
	const uploadSrc = file.getAttribute("uploadSrc") || "";
	const src = file.getAttribute("src") || "";
	const inTransfer = uploadSrc.includes("/transfer/") || src.includes("/transfer/");
	if (!name && !src) {
		return null;
	}
	return { name: name || src.split("/").pop() || "Datei", transferName: inTransfer ? (uploadName || name) : "", src, place: inTransfer ? "transfer" : "ablage", node: file };
}

export function taskFiles(task: Element): TaskFileInfo[] {
	const holder = Array.from(task.children).find((node) => node.localName === "Files");
	const nodes = holder ? Array.from(holder.children).filter((node) => node.localName === "File") : [];
	return nodes.flatMap((file) => {
		const described = describeTaskFile(file);
		return described ? [described] : [];
	});
}

export function taskFile(task: Element): TaskFileInfo | null {
	return taskFiles(task)[0] || null;
}

export const addableTasks = [
	{ label: "Artikel", type: "CommodityTask" },
	{ label: "Skonto", type: "DiscountTask" },
	{ label: "Mahngebühr", type: "DunningFeeTask" },
	{ label: "Anhang", type: "AttachmentTask" },
	{ label: "Lieferschein", type: "DeliveryNoteTask" },
	{ label: "Zahlbeleg", type: "PaymentTask" },
	{ label: "SEPA-Überweisung", type: "SepaTransferTask" },
	{ label: "SEPA-Bankeinzug", type: "SepaDirectDebitTask" },
	{ label: "Termin / Erinnerung", type: "ReminderTask" },
];

export function ensureCommodity(process: Element) {
	const tasks = process.getElementsByTagName("Tasks")[0];
	if (!tasks || tasks.getElementsByTagName("CommodityTask").length > 0 || tasks.getElementsByTagName("InvoiceInTask").length === 0) {
		return;
	}
	appendTask(process, "CommodityTask");
}

export function appendTask(process: Element, type: string) {
	const tasks = process.getElementsByTagName("Tasks")[0];
	if (!tasks) {
		return;
	}
	const task = process.ownerDocument.createElement(type);
	task.setAttribute("id", `ACC${crypto.randomUUID()}`);
	task.setAttribute("isMaster", "false");
	task.setAttribute("date", process.getAttribute("date") || "");
	task.setAttribute("created", new Date().toISOString());
	const doc = process.ownerDocument;
	if (type === "CommodityTask") {
		task.setAttribute("type", "invoice-in");
		task.setAttribute("isStorno", process.getElementsByTagName("InvoiceInTask")[0]?.getAttribute("isStorno") || "false");
		const notes = doc.createElement("Notes");
		const files = doc.createElement("Files");
		const bookings = doc.createElement("Bookings");
		const booking = doc.createElement("Booking");
		booking.setAttribute("date", task.getAttribute("date") || "");
		booking.setAttribute("quality", "3");
		booking.setAttribute("amountUnit", "EUR");
		booking.setAttribute("taxKey", "-");
		booking.setAttribute("taxAmount", "0");
		booking.setAttribute("description", "");
		bookings.appendChild(booking);
		const amount = doc.createElement("Amount");
		amount.setAttribute("unit", "EUR");
		const tax = doc.createElement("Tax");
		tax.setAttribute("region", "inland");
		const other = doc.createElement("Other");
		const description = doc.createElement("Description");
		[notes, files, bookings, amount, tax, other, description].forEach((node) => task.appendChild(node));
	} else if (type === "SepaTransferTask") {
		task.setAttribute("type", "sepa-transfer");
		task.setAttribute("status", "draft");
		task.setAttribute("isStorno", "false");
		const amount = doc.createElement("Amount");
		const invoice = process.getElementsByTagName("InvoiceInTask")[0] || process.getElementsByTagName("InvoiceOutTask")[0];
		const total = process.getElementsByTagName("TotalAmount")[0];
		amount.setAttribute("value", total?.getAttribute("value") || invoice?.getElementsByTagName("Amount")[0]?.getAttribute("value") || "");
		amount.setAttribute("unit", total?.getAttribute("unit") || "EUR");
		["Notes", "Files", "Bookings"].forEach((name) => task.appendChild(doc.createElement(name)));
		task.appendChild(amount);
		const refId = invoice ? textValue(invoice, "RefID") : "";
		const ownerName = invoice ? (textValue(invoice, "Other") || "") : "";
		[
			"SourceAccount", "RecipientName", "RecipientIban", "RecipientBic", "RecipientCountry",
			"UsageText", "ExecutionDate", "StatusMessage", "VoucherTaskId", "RefID", "Description",
		].forEach((name) => {
			const node = doc.createElement(name);
			if (name === "RecipientCountry") {
				node.textContent = "DE";
			}
			if (name === "ExecutionDate") {
				node.textContent = task.getAttribute("date") || "";
			}
			if (name === "UsageText" && refId) {
				node.textContent = `Rechnung ${refId}`;
			}
			if (name === "RefID" && refId) {
				node.textContent = refId;
			}
			if (name === "RecipientName" && ownerName && !/^\d+$/.test(ownerName.trim())) {
				node.textContent = ownerName;
			}
			task.appendChild(node);
		});
	} else if (type === "SepaDirectDebitTask") {
		task.setAttribute("type", "sepa-direct-debit");
		task.setAttribute("status", "draft");
		task.setAttribute("isStorno", "false");
		const amount = doc.createElement("Amount");
		const total = process.getElementsByTagName("TotalAmount")[0];
		amount.setAttribute("value", total?.getAttribute("value") || "");
		amount.setAttribute("unit", "EUR");
		["Notes", "Files", "Bookings"].forEach((name) => task.appendChild(doc.createElement(name)));
		task.appendChild(amount);
		[
			"SourceAccount", "DebtorName", "DebtorIban", "DebtorBic", "DebtorCountry",
			"MandateRef", "MandateDate", "CreditorId", "UsageText", "ExecutionDate", "StatusMessage", "RefID", "Description",
		].forEach((name) => {
			const node = doc.createElement(name);
			if (name === "DebtorCountry") {
				node.textContent = "DE";
			}
			if (name === "ExecutionDate" || name === "MandateDate") {
				node.textContent = task.getAttribute("date") || "";
			}
			task.appendChild(node);
		});
	} else if (type === "ReminderTask") {
		task.setAttribute("type", "reminder");
		const notes = doc.createElement("Notes");
		const description = doc.createElement("Description");
		task.append(notes, description);
	} else if (type === "DiscountTask" || type === "DunningFeeTask" || type === "PaymentTask") {
		task.setAttribute("type", type === "PaymentTask" ? "payment" : type === "DiscountTask" ? "discount" : "dunning-fee");
		["Notes", "Description", "RefID"].forEach((name) => task.appendChild(doc.createElement(name)));
		const amount = doc.createElement("Amount");
		amount.setAttribute("value", "");
		amount.setAttribute("unit", "EUR");
		task.appendChild(amount);
		const bookings = doc.createElement("Bookings");
		const booking = doc.createElement("Booking");
		booking.setAttribute("date", task.getAttribute("date") || "");
		booking.setAttribute("credit", "");
		booking.setAttribute("debit", "");
		booking.setAttribute("amountValue", "");
		booking.setAttribute("amountUnit", "EUR");
		booking.setAttribute("taxKey", "-");
		booking.setAttribute("description", "");
		bookings.appendChild(booking);
		task.appendChild(bookings);
		if (type !== "DiscountTask") {
			task.appendChild(doc.createElement("Files"));
		}
	} else {
		["Notes", "Files", "Description", "RefID", "DocName", "Owner"].forEach((name) => {
			task.appendChild(doc.createElement(name));
		});
	}
	tasks.appendChild(task);
}
