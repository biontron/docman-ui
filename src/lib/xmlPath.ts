function localName(node: Element): string {
	return node.localName || node.tagName;
}

function childElements(parent: Element, name: string): Element[] {
	return Array.from(parent.children).filter((child) => localName(child) === name);
}

function ensureChild(parent: Element, name: string): Element {
	const existing = childElements(parent, name)[0];
	if (existing) {
		return existing;
	}
	const created = parent.ownerDocument.createElement(name);
	parent.appendChild(created);
	return created;
}

/** Reads an attribute or element text. Paths are relative to context and may end in @attr. */
export function readPath(context: Element, path: string): string {
	const trimmed = path.trim();
	if (!trimmed || trimmed === ".") {
		return context.textContent ?? "";
	}
	const attr = trimmed.match(/^(.*)@([^/]+)$/);
	const elementPath = attr ? attr[1].replace(/\/$/, "") : trimmed;
	const steps = elementPath.split("/").filter(Boolean);
	let node: Element = context;
	for (const step of steps) {
		const next = childElements(node, step)[0];
		if (!next) {
			return "";
		}
		node = next;
	}
	if (attr) {
		return node.getAttribute(attr[2]) ?? "";
	}
	return node.textContent ?? "";
}

/** Writes an attribute or element text and creates missing elements along the path. */
export function writePath(context: Element, path: string, value: string) {
	const trimmed = path.trim();
	if (!trimmed || trimmed === ".") {
		context.textContent = value;
		return;
	}
	const attr = trimmed.match(/^(.*)@([^/]+)$/);
	const elementPath = attr ? attr[1].replace(/\/$/, "") : trimmed;
	const steps = elementPath.split("/").filter(Boolean);
	let node: Element = context;
	for (const step of steps) {
		node = ensureChild(node, step);
	}
	if (attr) {
		node.setAttribute(attr[2], value);
		return;
	}
	node.textContent = value;
}

function repeatingWrapperName(itemName: string): string {
	// Document Intelligence speichert Hints unter FieldHints/Hint.
	if (itemName === "Hint") {
		return "FieldHints";
	}
	return `${itemName}s`;
}

export function repeatElements(context: Element, itemName: string): Element[] {
	const wrapper = childElements(context, repeatingWrapperName(itemName))[0];
	return childElements(wrapper || context, itemName);
}

export function appendElement(context: Element, itemName: string): Element {
	const created = context.ownerDocument.createElement(itemName);
	context.appendChild(created);
	return created;
}

const processTemplateChildren = ["Section", "Other", "RefID", "TransactionID", "Description", "Tax", "TotalAmount", "Appointment", "Notes"];

export function appendRepeating(context: Element, itemName: string): Element {
	const wrapperName = repeatingWrapperName(itemName);
	let parent = childElements(context, wrapperName)[0];
	if (!parent) {
		parent = childElements(context, itemName).length > 0 ? context : ensureChild(context, wrapperName);
	}
	const created = appendElement(parent, itemName);
	if (itemName === "ProcessTemplate") {
		created.setAttribute("valid-from", "");
		created.setAttribute("valid-till", "");
		processTemplateChildren.forEach((name) => ensureChild(created, name));
		const amount = ensureChild(created, "TotalAmount");
		if (!amount.getAttribute("unit")) {
			amount.setAttribute("unit", "EUR");
		}
	}
	if (itemName === "BankAccount") {
		created.setAttribute("name", "");
		created.setAttribute("iban", "");
		created.setAttribute("bic", "");
		created.setAttribute("usage", "");
		created.setAttribute("customerRef", "");
		created.setAttribute("mandateRef", "");
		created.setAttribute("creditorId", "");
		created.setAttribute("notes", "");
	}
	if (itemName === "Hint") {
		created.setAttribute("field", "party.self");
		created.setAttribute("label", "");
		created.setAttribute("region", "");
		created.setAttribute("pattern", "");
	}
	if (itemName === "PeriodicPayment") {
		ensureChild(created, "Name");
		const period = ensureChild(created, "Period");
		if (!period.getAttribute("interval")) {
			period.setAttribute("interval", "monthly");
		}
		if (!period.getAttribute("min")) {
			period.setAttribute("min", "1");
		}
		if (!period.getAttribute("max")) {
			period.setAttribute("max", "1");
		}
		ensureChild(ensureChild(created, "DocumentTemplate"), "Description");
		ensureChild(created, "PaymentRules");
		ensureChild(created, "Notes");
	}
	if (itemName === "contact") {
		created.setAttribute("type", "email");
	}
	if (itemName === "PaymentRule") {
		if (!created.getAttribute("type")) {
			created.setAttribute("type", "SEPA_PAYMENT-DETAILS_ASCII");
		}
		created.textContent = "";
	}
	return created;
}
