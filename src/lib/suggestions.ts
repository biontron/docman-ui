export function normalizeTolerance(value: string): string {
	const number = Number(String(value || "").trim().replace(",", "."));
	if (!Number.isFinite(number) || number < 0) {
		return "0.01";
	}
	return number.toFixed(2);
}

export function suggestionQuery(daysBefore: string, daysAfter: string, tolerance = "0,01"): string {
	const params = new URLSearchParams();
	params.set("days-before", daysBefore || "14");
	params.set("days-after", daysAfter || "21");
	params.set("tolerance", normalizeTolerance(tolerance));
	return params.toString();
}

export type MatchHit = {
	source: string;
	kind: string;
	rule: string;
	use: string;
	score: string;
	want: string;
	from: string;
	to: string;
	text: string;
};
export type MatchMark = { field: string; level: string; days: string; hits: MatchHit[] };
export type MatchEvidence = {
	payable: string;
	date: string;
	due: string;
	invoiceId: string;
	customer: string;
	iban: string;
	quality: string;
};
export type MatchPayment = {
	bank: string;
	id: string;
	amount: string;
	date: string;
	unit: string;
	customer: string;
	endtoend: string;
	purpose: string;
	iban: string;
	creditor: string;
	recipient: string;
};
export type MatchProcess = {
	id: string;
	binder: string;
	name: string;
	owner: string;
	ownerName: string;
	amount: string;
	date: string;
	due: string;
	evidence: string;
	ref: string;
	trans: string;
	description: string;
	task: string;
	storno: boolean;
	salary: boolean;
	distance: string;
	marks: MatchMark[];
	evidenceRow: MatchEvidence | null;
};
export type MatchReason = { field: string; text: string };
export type MatchPosten = { id: string; processId: string; task: string; role: string; amount: string; text: string; date: string; ref: string; trans: string };
export type MatchInvite = { task: string; amount: string; limit: string; process: string; source: string; storno: boolean; blocked: boolean; text: string };
export type MatchOffset = { id: string; amount: string; date: string; direction: string; recipient: string };
export type MatchGroup = {
	auto: boolean;
	kind: string;
	level: string;
	className: string;
	payments: MatchPayment[];
	processes: MatchProcess[];
	posten: MatchPosten[];
	invites: MatchInvite[];
	offset: MatchOffset | null;
	sum: { amount: string; level: string } | null;
	reasons: MatchReason[];
};
export type MatchSuggestions = {
	daysBefore: string;
	daysAfter: string;
	cluster: string;
	next: string;
	remaining: string;
	groups: MatchGroup[];
};
export type MatchPreview = { process: string; posten: string; amount: string; debit: string; credit: string; description: string };
export type MatchCheck = { sum: string; rest: string; level: string; commit: boolean; preview: MatchPreview[] };

function kids(parent: Element, name: string): Element[] {
	return Array.from(parent.children).filter((node) => node.localName === name);
}

function attr(node: Element, name: string): string {
	return node.getAttribute(name) || "";
}

export function readSuggestions(xml: string): MatchSuggestions {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	if (doc.getElementsByTagName("parsererror").length > 0) {
		throw new Error("Die Vorschläge konnten nicht gelesen werden.");
	}
	const root = doc.getElementsByTagName("Suggestions")[0];
	if (!root) {
		return { daysBefore: "14", daysAfter: "21", cluster: "0", next: "", remaining: "0", groups: [] };
	}
	return {
		daysBefore: attr(root, "days-before") || "14",
		daysAfter: attr(root, "days-after") || "21",
		cluster: attr(root, "cluster") || "0",
		next: attr(root, "next"),
		remaining: attr(root, "remaining") || "0",
		groups: kids(root, "Group").map(readGroup),
	};
}

export function readGroup(group: Element): MatchGroup {
	return {
		auto: attr(group, "auto") === "true",
		kind: attr(group, "kind"),
		level: attr(group, "level"),
		className: attr(group, "class") || "partly",
		payments: kids(group, "Payment").map((payment) => ({
			bank: attr(payment, "bank"),
			id: attr(payment, "id"),
			amount: attr(payment, "amount"),
			date: attr(payment, "date"),
			unit: attr(payment, "unit") || "EUR",
			customer: attr(payment, "customer"),
			endtoend: attr(payment, "endtoend"),
			purpose: attr(payment, "purpose"),
			iban: attr(payment, "iban"),
			creditor: attr(payment, "creditor"),
			recipient: attr(payment, "recipient"),
		})),
		processes: kids(group, "Process").map((process) => ({
			id: attr(process, "id"),
			binder: attr(process, "binder"),
			name: attr(process, "name"),
			owner: attr(process, "owner"),
			ownerName: attr(process, "ownerName"),
			amount: attr(process, "amount"),
			date: attr(process, "date"),
			due: attr(process, "due"),
			evidence: attr(process, "evidence"),
			ref: attr(process, "ref"),
			trans: attr(process, "trans"),
			description: attr(process, "description"),
			task: attr(process, "task"),
			storno: attr(process, "storno") === "true",
			salary: attr(process, "salary") === "true",
			distance: attr(process, "distance"),
			marks: kids(process, "Mark").map((mark) => ({
				field: attr(mark, "field"),
				level: attr(mark, "level"),
				days: attr(mark, "days"),
				hits: kids(mark, "Hit").map((hit) => ({
					source: attr(hit, "source"),
					kind: attr(hit, "kind"),
					rule: attr(hit, "rule"),
					use: attr(hit, "use"),
					score: attr(hit, "score"),
					want: attr(hit, "want"),
					from: attr(hit, "from"),
					to: attr(hit, "to"),
					text: hit.textContent || "",
				})),
			})),
			evidenceRow: kids(process, "Evidence").map((node) => ({
				payable: attr(node, "payable"),
				date: attr(node, "date"),
				due: attr(node, "due"),
				invoiceId: attr(node, "invoiceId"),
				customer: attr(node, "customer"),
				iban: attr(node, "iban"),
				quality: attr(node, "quality"),
			}))[0] || null,
		})),
		posten: kids(group, "Process").flatMap((process) => kids(process, "Posten").map((post) => ({
			id: attr(post, "id"),
			processId: attr(process, "id"),
			task: attr(post, "task"),
			role: attr(post, "role"),
			amount: attr(post, "amount"),
			text: attr(post, "text"),
			date: attr(post, "date"),
			ref: attr(post, "ref"),
			trans: attr(post, "trans"),
		}))),
		invites: kids(group, "Invite").map((invite) => ({
			task: attr(invite, "task"),
			amount: attr(invite, "amount"),
			limit: attr(invite, "limit"),
			process: attr(invite, "process"),
			source: attr(invite, "source"),
			storno: attr(invite, "storno") === "true",
			blocked: attr(invite, "blocked") === "true",
			text: invite.textContent || "",
		})),
		offset: kids(group, "Offset").map((offset) => ({
			id: attr(offset, "id"),
			amount: attr(offset, "amount"),
			date: attr(offset, "date"),
			direction: attr(offset, "direction"),
			recipient: attr(offset, "recipient"),
		}))[0] || null,
		sum: kids(group, "Sum").map((sum) => ({ amount: attr(sum, "amount"), level: attr(sum, "level") }))[0] || null,
		reasons: kids(group, "Reason").map((reason) => ({ field: attr(reason, "field"), text: reason.textContent || "" })),
	};
}

export function readCheck(xml: string): MatchCheck {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.getElementsByTagName("Check")[0];
	if (!root) {
		return { sum: "0.00", rest: "0.00", level: "none", commit: false, preview: [] };
	}
	return {
		sum: attr(root, "sum") || "0.00",
		rest: attr(root, "rest") || "0.00",
		level: attr(root, "level") || "part",
		commit: attr(root, "commit") === "true",
		preview: kids(root, "Preview").map((node) => ({
			process: attr(node, "process"),
			posten: attr(node, "posten"),
			amount: attr(node, "amount"),
			debit: attr(node, "debit"),
			credit: attr(node, "credit"),
			description: attr(node, "description"),
		})),
	};
}

export function xmlError(xml: string): string {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const nodes = Array.from(doc.getElementsByTagName("*")).filter((node) => node.getAttribute("error"));
	return nodes.map((node) => node.getAttribute("error") || "").filter(Boolean).join(" ");
}

export function matchGroupKey(group: MatchGroup): string {
	return `${group.payments.map((payment) => payment.id).join("-")}-${group.processes.map((process) => process.id).join("-")}-${group.kind}`;
}

export function markLevel(process: MatchProcess, field: string): string {
	return process.marks.find((mark) => mark.field === field)?.level || "";
}

export function dayLabel(distance: string): string {
	const days = Number(distance);
	if (!Number.isFinite(days)) {
		return "";
	}
	if (days === 0) {
		return "gleicher Tag";
	}
	const count = Math.abs(days);
	const word = count === 1 ? "Tag" : "Tage";
	return days > 0 ? `${count} ${word} danach` : `${count} ${word} davor`;
}

export function levelLabel(level: string): string {
	if (level === "done") {
		return "voll";
	}
	if (level === "part") {
		return "teil";
	}
	if (level === "none") {
		return "fehlt";
	}
	return "";
}

export function hitTitle(hit: MatchHit): string {
	if (hit.source === "rule") {
		const kind = hit.kind === "regex" ? "Regex" : "Text";
		const use = hit.use === "optional" ? "Kann" : "Pflicht";
		return `Regel ${hit.rule || hit.text} (${kind}, ${use})`;
	}
	if (hit.source === "recipient" || hit.kind === "fuzzy") {
		return `ähnlich${hit.want ? `: ${hit.want}` : ""}${hit.score ? `, ${hit.score}` : ""}`;
	}
	if (hit.kind === "ocr") {
		return `OCR-Treffer${hit.want ? `: ${hit.want}` : ""}`;
	}
	if (hit.source === "iban") {
		return "IBAN am Kreditor";
	}
	if (hit.source === "mandate") {
		return "Mandatsreferenz";
	}
	if (hit.source === "learned") {
		return `gelernt: ${hit.text}`;
	}
	return hit.source || hit.kind || "";
}
