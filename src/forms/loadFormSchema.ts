import { formXml } from "./formXml";

export type FormOption = { value: string; label: string };

export type FormField = {
	xpath: string;
	fieldType: string;
	label: string;
	minUsage: number;
	maxUsage: number;
	readonly: boolean;
	wizardType: string;
	rules: string;
	hint: string;
	emptyError: string;
	options: FormOption[];
	breakAfter: boolean;
	derived: boolean;
	when: string;
	note: boolean;
};

export type FormGroup = {
	itemName: string;
	label: string;
	addLabel: string;
	minUsage: number;
	maxUsage: number;
	fields: FormField[];
	groups: FormGroup[];
};

export type FormSchema = {
	id: string;
	task: string;
	groups: FormGroup[];
};

function attr(el: Element, name: string, fallback = ""): string {
	return el.getAttribute(name) ?? fallback;
}

function parseField(field: Element): FormField {
	return {
		xpath: attr(field, "xpath"),
		fieldType: attr(field, "fieldType", "string"),
		label: attr(field, "label"),
		minUsage: Number(attr(field, "minUsage", "0")),
		maxUsage: Number(attr(field, "maxUsage", "1")),
		readonly: attr(field, "readonly") === "true",
		wizardType: attr(field, "wizardType"),
		rules: attr(field, "rules"),
		hint: attr(field, "hint"),
		emptyError: attr(field, "emptyError"),
		breakAfter: attr(field, "breakAfter") === "true",
		derived: attr(field, "derived") === "true",
		when: attr(field, "when"),
		note: attr(field, "note") === "true",
		options: Array.from(field.children)
			.filter((node) => node.tagName === "Option")
			.map((option) => ({ value: attr(option, "value"), label: attr(option, "label") || attr(option, "value") })),
	};
}

function parseGroup(group: Element): FormGroup {
	return {
		itemName: attr(group, "itemName"),
		label: attr(group, "label"),
		addLabel: attr(group, "addLabel"),
		minUsage: Number(attr(group, "minUsage", "1")),
		maxUsage: Number(attr(group, "maxUsage", "1")),
		fields: Array.from(group.children).filter((node) => node.tagName === "Field").map(parseField),
		groups: Array.from(group.children).filter((node) => node.tagName === "Group").map(parseGroup),
	};
}

export function parseFormSchema(xml: string): FormSchema {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	const groups = Array.from(root.children).filter((node) => node.tagName === "Group").map(parseGroup);
	return { id: attr(root, "id"), task: attr(root, "task"), groups };
}

export async function loadFormSchema(id: string): Promise<FormSchema> {
	const xml = formXml[id];
	if (!xml) {
		throw new Error("FormularSchema " + id + " fehlt.");
	}
	return parseFormSchema(xml);
}
