import React, { useState } from "react";
import { appendRepeating, readPath, repeatElements, writePath } from "../../lib/xmlPath";
import { FormField, FormGroup, FormSchema } from "../../forms/loadFormSchema";
import { FORMAT_HINT, formatAmount } from "../../lib/displayFormat";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { accountName } from "../../lib/accountChoices";
import { AmountTextInput, CurrencyMark, DateTextInput } from "./FormattedInputs";

export type SchemaChoices = {
	kreditor: { value: string; label: string }[];
	debitor: { value: string; label: string }[];
	nominal: { value: string; label: string }[];
	account: { value: string; label: string }[];
	binder: { value: string; label: string }[];
};

type SchemaEditorProps = {
	schema: FormSchema;
	context: Element;
	choices: SchemaChoices;
	onChange: () => void;
	bare?: boolean;
	layout?: "sections" | "topics";
	suggestions?: Record<string, string>;
};

export function FieldMarks({
	required,
	hint,
	suggestion,
	error,
}: {
	required?: boolean;
	hint?: string;
	suggestion?: string;
	error?: string;
}) {
	return (
		<span className="field-marks" title={error || undefined}>
			<span className="mark-slot">{required ? <span className="mark-required" title="Pflichtfeld">*</span> : null}</span>
			<span className="mark-slot">{error ? <span className="field-error" title={error} /> : null}</span>
			<span className="mark-slot">{hint ? <span className="mark-hint" title={hint}>?</span> : null}</span>
			<span className="mark-slot">{suggestion ? <span className="mark-suggestion" title={suggestion}>!</span> : null}</span>
		</span>
	);
}

export type FieldUsage = "required" | "optional" | "derived" | "note";

/** Gleiche Kennzeichen für jedes Eingabefeld: Pflicht, Optional, Autofill, Notiz. Rosa nur bei einem Validierungsfehler. */
export function fieldClass(usage: FieldUsage, invalid = false, extra = ""): string {
	const tone = usage === "derived"
		? "derived"
		: usage === "note"
			? "freetext"
			: invalid
				? "invalid"
				: usage === "required"
					? "required"
					: "optional";
	return ["schema-field", tone, extra].filter(Boolean).join(" ");
}

const emptyChoices: SchemaChoices = { kreditor: [], debitor: [], nominal: [], account: [], binder: [] };

export function emptySchemaChoices(): SchemaChoices {
	return emptyChoices;
}

const accountWizards = new Set(["kreditor", "debitor", "nominal", "account"]);

export function AccountNumber({ kto }: { kto: string }) {
	return (
		<>
			<span className="account-sep">|</span>
			<span className="account-no">
				<span className="account-hash">#</span>
				<span className="account-digits">{kto}</span>
			</span>
		</>
	);
}

const SchemaEditor: React.FC<SchemaEditorProps> = ({ schema, context, choices, onChange, bare, layout = "sections", suggestions }) => {
	const groups = schema.groups.map((group) => (
		<SchemaGroup key={group.itemName} group={group} context={context} choices={choices} onChange={onChange} bare={bare} topics={layout === "topics"} suggestions={suggestions} />
	));
	if (layout === "topics") {
		return (
			<table className="topic-form">
				<tbody>{groups}</tbody>
			</table>
		);
	}
	return <div className="schema-editor">{groups}</div>;
};

const SchemaGroup: React.FC<{
	group: FormGroup;
	context: Element;
	choices: SchemaChoices;
	onChange: () => void;
	bare?: boolean;
	topics?: boolean;
	suggestions?: Record<string, string>;
}> = ({ group, context, choices, onChange, bare, topics, suggestions }) => {
	const nestedOf = (item: Element) => (group.groups || []).map((nested) => (
		<SchemaGroup key={nested.itemName} group={nested} context={item} choices={choices} onChange={onChange} bare topics={false} suggestions={suggestions} />
	));
	const fieldsOf = (item: Element) => group.fields.filter((field) => fieldShown(field, item)).map((field) => (
		<span key={`${field.xpath}:${field.label}`} className="schema-field-wrap">
			<SchemaField field={field} context={item} choices={choices} onChange={onChange} suggestion={suggestions?.[field.xpath]} />
			{field.breakAfter ? <hr className="field-break" /> : null}
		</span>
	));
	const add = group.addLabel || `${group.label} hinzufügen`;
	if (group.maxUsage <= 1) {
		const body = (
			<>
				{fieldsOf(context)}
				{nestedOf(context)}
			</>
		);
		if (topics) {
			return (
				<tr>
					<th>{group.label}</th>
					<td>{body}</td>
				</tr>
			);
		}
		return (
			<section className={bare ? undefined : "module-frame"}>
				{!bare && <h3>{group.label}</h3>}
				{body}
			</section>
		);
	}
	const items = repeatElements(context, group.itemName);
	const repeats = (
		<>
			{items.map((item, index) => (
				<div key={index} className="schema-repeat">
					<button
						type="button"
						className="repeat-remove"
						onClick={() => {
							item.remove();
							onChange();
						}}
					>
						X
					</button>
					{fieldsOf(item)}
					{nestedOf(item)}
				</div>
			))}
			{items.length < group.maxUsage && (
				<button
					type="button"
					onClick={() => {
						appendRepeating(context, group.itemName);
						onChange();
					}}
				>
					{add}
				</button>
			)}
		</>
	);
	if (topics) {
		return (
			<tr>
				<th>{group.label}</th>
				<td>{repeats}</td>
			</tr>
		);
	}
	return (
		<section>
			<h3>{group.label}</h3>
			{repeats}
		</section>
	);
};


function childNamed(context: Element, name: string): Element | undefined {
	return Array.from(context.children).find((node) => node.localName === name);
}

function ensureNamed(parent: Element, name: string): Element {
	const found = childNamed(parent, name);
	if (found) {
		return found;
	}
	const created = parent.ownerDocument.createElement(name);
	parent.appendChild(created);
	return created;
}

function partyOf(context: Element): "company" | "person" {
	const company = childNamed(context, "Company");
	const person = childNamed(context, "Person");
	if (person && !company) {
		return "person";
	}
	if (company && !person) {
		return "company";
	}
	const companyName = (childNamed(company || context, "Name")?.textContent || "").trim();
	const personName = [childNamed(person || context, "Vorname")?.textContent, childNamed(person || context, "Nachname")?.textContent].join("").trim();
	if (person && company && personName && !companyName) {
		return "person";
	}
	return "company";
}

function setParty(context: Element, kind: "company" | "person") {
	const company = childNamed(context, "Company");
	const person = childNamed(context, "Person");
	if (kind === "person") {
		company?.remove();
		const node = person || context.ownerDocument.createElement("Person");
		if (!person) {
			context.appendChild(node);
		}
		ensureNamed(node, "Vorname");
		ensureNamed(node, "Nachname");
		return;
	}
	person?.remove();
	const node = company || context.ownerDocument.createElement("Company");
	if (!company) {
		context.appendChild(node);
	}
	ensureNamed(node, "Name");
}

function setContactKind(context: Element, next: string) {
	context.setAttribute("type", next);
	while (context.firstChild) {
		context.removeChild(context.firstChild);
	}
	if (next === "person") {
		ensureNamed(context, "Vorname");
		ensureNamed(context, "Nachname");
	}
	if (next === "address") {
		ensureNamed(context, "Strasse");
		ensureNamed(context, "PLZ");
		ensureNamed(context, "Ort");
		ensureNamed(context, "Land");
	}
}

function fieldShown(field: { when: string }, context: Element): boolean {
	const when = field.when || "";
	if (!when) {
		return true;
	}
	if (when.startsWith("@")) {
		const splitAt = when.indexOf("=");
		return (context.getAttribute(when.slice(1, splitAt)) || "") === when.slice(splitAt + 1);
	}
	return when === "company" || when === "person" ? partyOf(context) === when : true;
}

const SchemaField: React.FC<{
	field: FormField;
	context: Element;
	choices: SchemaChoices;
	onChange: () => void;
	suggestion?: string;
}> = ({ field, context, choices, onChange, suggestion }) => {
	const { formatDate } = useTenantDisplay();
	const [formatInvalid, setFormatInvalid] = useState(false);
	const value = field.fieldType === "party" ? partyOf(context) : readPath(context, field.xpath);
	const invalid = field.minUsage > 0 && value.trim() === "";
	const ruleBroken = Boolean(field.rules && value && !new RegExp(field.rules).test(value));
	const write = (next: string) => {
		if (field.fieldType === "party") {
			setParty(context, next === "person" ? "person" : "company");
			onChange();
			return;
		}
		if (field.xpath === "@type" && context.localName === "contact" && next !== (context.getAttribute("type") || "")) {
			setContactKind(context, next);
			onChange();
			return;
		}
		writePath(context, field.xpath, next);
		onChange();
	};
	const listed = field.wizardType
		? choices[field.wizardType as keyof SchemaChoices]
		: field.options.length > 0 ? field.options : undefined;
	const options = listed && value && !listed.some((option) => option.value === value)
		? [{ value, label: value }, ...listed]
		: listed;
	const error = field.derived || field.readonly
		? ""
		: formatInvalid || ruleBroken
			? FORMAT_HINT
			: invalid
				? "Pflichtfeld ohne Wert."
				: "";
	const tone = field.derived
		? "derived"
		: field.fieldType === "textarea" && field.minUsage === 0
			? "note"
			: field.minUsage > 0
				? "required"
				: "optional";
	const amount = field.fieldType === "decimal";
	const fieldSize = field.fieldType === "date" ? "short" : amount ? "money" : "normal";
	const unitPath = amount ? field.xpath.replace(/@value$/, "@unit").replace(/@amountValue$/, "@amountUnit") : "";
	const ownUnit = unitPath && unitPath !== field.xpath ? readPath(context, unitPath) : "";
	const derivedHint = "Wird aus den Angaben unten übernommen.";
	const hint = field.derived ? derivedHint : field.hint;
	const suggestedValue = suggestion
		? field.fieldType === "date" ? formatDate(suggestion) : amount ? formatAmount(suggestion) : suggestion
		: "";
	const suggested = Boolean(suggestion && value === suggestion);
	const suggestionMark = field.derived ? derivedHint : field.emptyError || (suggested ? `Vorgeschlagen: ${suggestedValue}` : undefined);
	const accountField = accountWizards.has(field.wizardType);
	const control = field.fieldType === "party" ? (
		<span className="party-radio">
			{(field.options.length ? field.options : [{ value: "company", label: "Firma" }, { value: "person", label: "Person" }]).map((option) => (
				<label key={option.value} className="party-radio-option">
					<input
						type="radio"
						name={`party-${context.localName}-${(context.getAttribute("id") || "row")}`}
						value={option.value}
						checked={value === option.value}
						disabled={field.readonly}
						onChange={() => write(option.value)}
					/>
					{option.label}
				</label>
			))}
		</span>
	) : options ? (
		<select className={suggested ? "suggested" : undefined} value={value} disabled={field.readonly} onChange={(event) => write(event.target.value)}>
			<option value=""> </option>
			{options.map((option) => (
				<option key={option.value} value={option.value}>
					{accountField ? accountName(option) : option.label}
				</option>
			))}
		</select>
	) : field.fieldType === "boolean" ? (
		<input type="checkbox" checked={value === "true"} disabled={field.readonly} onChange={(event) => write(event.target.checked ? "true" : "false")} />
	) : field.readonly ? (
		<span className={`schema-value${amount ? " amount-input" : ""}${suggested ? " suggested" : ""}`}>{field.fieldType === "date" ? formatDate(value) : amount ? formatAmount(value) : value}</span>
	) : field.fieldType === "textarea" ? (
		<textarea className={suggested ? "suggested" : undefined} placeholder={suggestedValue || undefined} value={value} onChange={(event) => write(event.target.value)} />
	) : field.fieldType === "date" ? (
		<DateTextInput iso={value} onIso={write} onInvalid={setFormatInvalid} hint={suggestedValue || undefined} suggested={suggested} />
	) : amount ? (
		<AmountTextInput value={value} onChange={write} onInvalid={setFormatInvalid} hint={suggestedValue || undefined} suggested={suggested} />
	) : (
		<input
			type="text"
			className={suggested ? "suggested" : undefined}
			placeholder={suggestedValue || undefined}
			value={value}
			onChange={(event) => write(event.target.value)}
		/>
	);
	const driver = field.label === "Belegdatum" || field.label === "Halter (Kreditor)";
	const noteSlip = field.note || (field.xpath === "Notes" && field.label === "Besondere Hinweise");
	return (
		<label className={fieldClass(tone, Boolean(error), [driver ? "driver" : "", noteSlip ? "note-slip" : ""].filter(Boolean).join(" "))}>
			<span>{field.label}</span>
			<span className={`field-box size-${fieldSize}`}>
				{control}
				{accountField ? <AccountNumber kto={value} /> : null}
				{amount ? <CurrencyMark unit={ownUnit} /> : null}
			</span>
			<FieldMarks
				required={field.minUsage > 0}
				hint={hint}
				suggestion={suggestionMark}
				error={error}
			/>
		</label>
	);
};

function collectMissing(group: FormGroup, context: Element, missing: string[]) {
	const contexts = group.maxUsage > 1 ? repeatElements(context, group.itemName) : [context];
	for (const item of contexts) {
		for (const field of group.fields) {
			if (!fieldShown(field, item) || field.fieldType === "party") {
				continue;
			}
			if (field.minUsage > 0 && readPath(item, field.xpath).trim() === "") {
				missing.push(field.label);
			}
		}
		for (const nested of group.groups || []) {
			collectMissing(nested, item, missing);
		}
	}
}

export function missingRequired(schema: FormSchema, context: Element): string[] {
	const missing: string[] = [];
	for (const group of schema.groups) {
		collectMissing(group, context, missing);
	}
	return missing;
}

export default SchemaEditor;
