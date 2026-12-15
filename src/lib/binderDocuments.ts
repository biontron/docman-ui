import api from "./api";

export type Booking = { debit: string; credit: string; amount: string; unit: string; tax: string };
export type BinderFile = { label: string; type: string; hashcode: string; uploadName: string };
export type BinderRow = {
	id: string;
	name: string;
	date: string;
	owner: string;
	description: string;
	ref: string;
	transaction: string;
	amount: string;
	unit: string;
	notes: string;
	task: string;
	type: string;
	files: BinderFile[];
	bookings: Booking[];
	paid: number;
	created: string;
	user: string;
};

const FILE_LABELS: Record<string, string> = {
	"doc-bank-transfer": "Überweisung",
	"doc-delivery-note": "Lieferschein",
	"doc-dunning-charge": "Mahnbescheid",
	"doc-information": "Infoschreiben",
	"doc-invoice-in": "Rechnung (ein)",
	"doc-invoice-in-storno": "Rechnung STORNO",
	"doc-invoice-out": "Rechnung (aus)",
	"doc-invoice-out-storno": "Rechnung STORNO",
	"doc-payment-bank": "Zahlbeleg",
	"doc-undefined": "Sonstiges",
};

const SHAPE = 8;

const TTL = 10 * 60 * 1000;
const cache = new Map<string, { at: number; shape: number; extended: boolean; rows: BinderRow[]; processes: Record<string, string> }>();

function childText(parent: Element, name: string): string {
	const child = Array.from(parent.children).find((node) => node.localName === name);
	return child?.textContent || "";
}

function attrOrChild(process: Element, master: Element | undefined, childName: string, ...attrs: string[]): string {
	const fromChild = (master && childText(master, childName)) || childText(process, childName);
	if (fromChild.trim()) {
		return fromChild.trim();
	}
	for (const name of attrs) {
		const value = (master?.getAttribute(name) || process.getAttribute(name) || "").trim();
		if (value) {
			return value;
		}
	}
	return "";
}

function readBinder(xml: string, binderId: string): { rows: BinderRow[]; processes: Record<string, string> } {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const binders = Array.from(doc.getElementsByTagName("Binder")).filter((binder) => binder.getAttribute("name") === binderId);
	const source = binders.length > 0 ? binders : [doc.documentElement];
	const processes: Record<string, string> = {};
	const rows = source.flatMap((binder) => Array.from(binder.children).filter((node) => node.localName === "Process").map((process) => {
		const outline = process.getAttribute("outline") === "true";
		const tasks = Array.from(process.getElementsByTagName("Tasks")[0]?.children || []);
		const master = tasks.find((task) => task.getAttribute("isMaster") === "true") || tasks[0];
		const bookings = Array.from(process.getElementsByTagName("Booking")).map((booking) => ({
			debit: booking.getAttribute("debit") || "",
			credit: booking.getAttribute("credit") || "",
			amount: booking.getAttribute("amountValue") || "",
			unit: booking.getAttribute("amountUnit") || "",
			tax: booking.getAttribute("taxKey") || "",
		}));
		const paidFromPayments = Array.from(process.getElementsByTagName("PaymentTask")).reduce((sum, task) => {
			const amount = Array.from(task.children).find((node) => node.localName === "Amount");
			return sum + Number(amount?.getAttribute("value") || 0);
		}, 0);
		const paidAttr = Number(process.getAttribute("paid") || NaN);
		const paid = outline
			? (Number.isFinite(paidAttr) ? paidAttr : paidFromPayments)
			: paidFromPayments;
		const fileNodes = Array.from(process.getElementsByTagName("File"));
		const files = fileNodes.length > 0
			? fileNodes.map((file) => {
				const type = file.getAttribute("type") || "";
				return {
					label: FILE_LABELS[type] || type || "Anhang",
					type,
					hashcode: (file.getAttribute("hashcode") || "").toLowerCase(),
					uploadName: file.getAttribute("uploadName") || "",
				};
			})
			: (process.getAttribute("files") || "").split(/\s+/).filter(Boolean).map((type) => ({
				label: FILE_LABELS[type] || type || "Anhang",
				type,
				hashcode: "",
				uploadName: "",
			}));
		const id = process.getAttribute("id") || "";
		// Outline ist unvollständig — nicht als Edit-XML cachen.
		if (!outline) {
			processes[id] = new XMLSerializer().serializeToString(process);
		}
		return {
			id,
			name: process.getAttribute("name") || "",
			date: process.getAttribute("date") || "",
			owner: attrOrChild(process, master, "Owner", "owner"),
			description: attrOrChild(process, master, "Description", "description"),
			ref: attrOrChild(process, master, "RefID", "refID", "refId"),
			transaction: attrOrChild(process, master, "TransactionID", "transactionID", "transactionId"),
			amount: process.getElementsByTagName("TotalAmount")[0]?.getAttribute("value") || process.getAttribute("amount") || "",
			unit: process.getElementsByTagName("TotalAmount")[0]?.getAttribute("unit") || process.getAttribute("unit") || "",
			notes: childText(process, "Notes") || process.getAttribute("notes") || "",
			task: (master?.localName || process.getAttribute("task") || process.getAttribute("mainTask") || "").replace(/Task$/, ""),
			type: process.getAttribute("type") || master?.getAttribute("type") || "",
			files,
			bookings,
			paid,
			created: process.getAttribute("created") || "",
			user: process.getAttribute("user") || "",
		};
	})).sort((left, right) => left.date.localeCompare(right.date) || left.name.localeCompare(right.name));
	return { rows, processes };
}

export function clearBinderDocuments() {
	cache.clear();
}

export function forgetBinderRow(tenant: string, year: string, binder: string, id: string) {
	for (const suffix of ["", "?extended"]) {
		const hit = cache.get(`${tenant}/${year}/${binder}${suffix}`);
		if (hit) {
			hit.rows = hit.rows.filter((row) => row.id !== id);
			delete hit.processes[id];
		}
	}
}

export function rememberBinderNotes(tenant: string, year: string, binder: string, id: string, notes: string) {
	for (const suffix of ["", "?extended"]) {
		const hit = cache.get(`${tenant}/${year}/${binder}${suffix}`);
		if (!hit) {
			continue;
		}
		hit.rows = hit.rows.map((row) => (row.id === id ? { ...row, notes } : row));
	}
}

export async function loadBinderDocuments(tenant: string, year: string, binderId: string, extended = false): Promise<BinderRow[]> {
	const key = `${tenant}/${year}/${binderId}${extended ? "?extended" : ""}`;
	const cached = cache.get(key);
	if (cached && cached.shape === SHAPE && cached.extended === extended && Date.now() - cached.at < TTL) {
		return cached.rows;
	}
	const query = extended ? "?extended=true" : "";
	const xml = await api.getText(`/xml/tenants/${tenant}/years/${year}/binders/${encodeURIComponent(binderId)}${query}`);
	const read = readBinder(xml, binderId);
	cache.set(key, { at: Date.now(), shape: SHAPE, extended, rows: read.rows, processes: read.processes });
	return read.rows;
}

const MONTH_BINDERS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

function cachedBinder(tenant: string, year: string, processId: string): string | null {
	const prefix = `${tenant}/${year}/`;
	for (const [key, hit] of Array.from(cache.entries())) {
		if (key.startsWith(prefix) && hit.processes[processId]) {
			return key.slice(prefix.length);
		}
	}
	return null;
}

export async function findProcessBinder(tenant: string, year: string, processId: string, hint = ""): Promise<string | null> {
	const known = cachedBinder(tenant, year, processId);
	if (known) {
		return known;
	}
	const folders = [...MONTH_BINDERS];
	if (/^(0[1-9]|1[0-2])$/.test(hint)) {
		folders.splice(folders.indexOf(hint), 1);
		folders.unshift(hint);
	}
	try {
		const xml = await api.getText(`/xml/tenants/${tenant}/years/${year}/binders`, true);
		const parsed = new DOMParser().parseFromString(xml, "application/xml");
		for (const node of Array.from(parsed.getElementsByTagName("*"))) {
			const name = node.getAttribute("name") || "";
			if (name && !folders.includes(name)) {
				folders.push(name);
			}
		}
	} catch {
		// Die Monatsordner bleiben die Suchreihenfolge.
	}
	for (const binder of folders) {
		try {
			const rows = await loadBinderDocuments(tenant, year, binder);
			if (rows.some((row) => row.id === processId)) {
				return binder;
			}
		} catch {
			continue;
		}
	}
	return null;
}

export async function loadProcessXml(tenant: string, year: string, binderId: string, processId: string): Promise<string> {
	const key = `${tenant}/${year}/${binderId}`;
	const stored = cache.get(key)?.processes[processId];
	if (stored) {
		return stored;
	}
	try {
		const xml = await api.getText(`/xml/tenants/${tenant}/years/${year}/binders/${encodeURIComponent(binderId)}/documents/${encodeURIComponent(processId)}`, true);
		const parsed = new DOMParser().parseFromString(xml, "application/xml");
		const root = parsed.documentElement;
		const process = root?.localName === "Process" ? root : parsed.getElementsByTagName("Process")[0];
		if (process && root?.localName !== "parsererror") {
			return new XMLSerializer().serializeToString(process);
		}
	} catch {
		// Der Einzelabruf antwortet auf dem laufenden Server mit einem leeren Fehler.
	}
	await loadBinderDocuments(tenant, year, binderId, true);
	const recovered = cache.get(`${key}?extended`)?.processes[processId];
	if (recovered) {
		return recovered;
	}
	throw new Error(`Vorgang ${processId} ist im Ordner ${binderId} nicht enthalten.`);
}
