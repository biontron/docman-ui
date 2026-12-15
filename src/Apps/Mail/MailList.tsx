import React, { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { observer } from "mobx-react";
import api from "../../lib/api";
import { rootStore } from "../../Stores/Root.Store";
import { IAccount } from "../../Stores/Models/AccountList.Model";
import { isAuthFailure, legacyMailUrl, mailActionError, mailError, mailFolders, mailMessages, messageAttachmentState, messageFlags, messageFrom, messageId, messageInstant, messageInYear, messageSubject, messageWhen, parseMailXml } from "./mailXml";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import TableLegend from "../../Components/Base/TableLegend";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";
import ResourceSearch from "../../Components/Search/ResourceSearch";
import { deleteMail, fileMailToTransfer, MailBatchError, markMailFlag, moveMail } from "./mailBatch";
import { errorText, reportError, reportFailure } from "../../lib/statusMessage";

type SortKey = "number" | "attachments" | "subject" | "from" | "sent" | "received" | "seen" | "flagged" | "erledigt";
type YearScope = "year" | "margin" | "all";
type FlagName = "seen" | "flagged" | "erledigt";
type Party = { id: string; name: string; kind: "debitor" | "creditor"; email: string; site: string };

const SORT_COLUMNS: Array<{ key: SortKey; label: string; className?: string }> = [
	{ key: "number", label: "#" },
	{ key: "attachments", label: "Anhänge", className: "col-attachments" },
	{ key: "subject", label: "Titel" },
	{ key: "from", label: "Absender" },
	{ key: "sent", label: "Gesendet" },
	{ key: "received", label: "Empfangen" },
	{ key: "seen", label: "Gelesen" },
	{ key: "flagged", label: "Markiert" },
	{ key: "erledigt", label: "Erledigt" },
];

type BatchMark = { status: "run" | "ok" | "warn" | "error"; text?: string };
type BatchCounts = { ok: number; warn: number; missing: number; disposition: number; other: number };
type BatchKind = "warn" | "missing" | "disposition" | "other";

function batchSummary(counts: BatchCounts, okLabel: string): string {
	const parts = [
		counts.ok ? `${counts.ok} ${okLabel}` : "",
		counts.warn ? `${counts.warn} ohne Anhang` : "",
		counts.missing ? `${counts.missing} nicht lesbar` : "",
		counts.disposition ? `${counts.disposition} ohne Content-Disposition` : "",
		counts.other ? `${counts.other} fehlgeschlagen` : "",
	].filter(Boolean);
	return parts.length > 0 ? `${parts.join(", ")}.` : "";
}

const FLAG_DIALOG: Record<FlagName, { title: string; options: Array<{ value: boolean; label: string }> }> = {
	seen: { title: "Gelesen", options: [{ value: false, label: "ungelesen" }, { value: true, label: "gelesen" }] },
	flagged: { title: "Markiert", options: [{ value: true, label: "markiert" }, { value: false, label: "unmarkiert" }] },
	erledigt: { title: "Erledigt", options: [{ value: true, label: "erledigt" }, { value: false, label: "kein Flag" }] },
};

function senderEmail(from: string): string {
	const angled = from.match(/<([^>\s]+@[^>\s]+)>/i);
	if (angled) {
		return angled[1].toLowerCase();
	}
	const bare = from.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
	return bare ? bare[0].toLowerCase() : "";
}

function hostOf(value: string): string {
	return value.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0].toLowerCase();
}

function domainLabel(email: string): string {
	const parts = (email.split("@")[1] || "").split(".").filter(Boolean);
	if (parts.length >= 2) {
		return parts[parts.length - 2];
	}
	return parts[0] || "";
}

function partiesOf(accounts: IAccount[]): Party[] {
	return accounts.flatMap((account) => {
		const classes = `${account.classes} ${account.type}`.split(/\s+/);
		const kind = classes.includes("debitor") ? "debitor" : classes.includes("creditor") ? "creditor" : null;
		if (!kind) {
			return [];
		}
		return [{
			id: account.id,
			name: account.Name || account.Company?.Name || account.id,
			kind,
			email: (account.Contact?.Email || "").trim().toLowerCase(),
			site: hostOf(account.Contact?.Website || ""),
		}];
	});
}

function matchParty(email: string, parties: Party[]): Party | null {
	if (!email) {
		return null;
	}
	const exact = parties.filter((party) => party.email === email);
	if (exact.length === 1) {
		return exact[0];
	}
	if (exact.length > 1) {
		return null;
	}
	const host = email.split("@")[1] || "";
	const byHost = parties.filter((party) => host && (hostOf(party.email.split("@")[1] || "") === host || party.site === host));
	return byHost.length === 1 ? byHost[0] : null;
}

function applyFlag(message: Element, name: FlagName, value: boolean) {
	const doc = message.ownerDocument;
	let flags = Array.from(message.children).find((node) => node.localName === "flags");
	if (!flags) {
		flags = doc.createElement("flags");
		message.appendChild(flags);
	}
	for (const node of Array.from(flags.children)) {
		if (node.localName !== "flag") {
			continue;
		}
		const type = (node.getAttribute("type") || "").toLowerCase();
		const flagName = (node.getAttribute("name") || "").toLowerCase();
		const same = name === "erledigt" ? flagName === "erledigt" || type === "erledigt" : type === name || flagName === name;
		if (same) {
			node.remove();
		}
	}
	if (!value) {
		return;
	}
	const node = doc.createElement("flag");
	if (name === "erledigt") {
		node.setAttribute("name", "erledigt");
		node.setAttribute("value", "true");
	} else {
		node.setAttribute("type", name);
	}
	flags.appendChild(node);
}

function writeEmail(account: Element, email: string) {
	const doc = account.ownerDocument;
	let list = Array.from(account.children).find((node) => node.localName === "contacts");
	if (!list) {
		list = doc.createElement("contacts");
		account.appendChild(list);
	}
	const known = Array.from(list.children).some((node) => node.localName === "contact" && node.getAttribute("type") === "email" && (node.textContent || "").trim() === email);
	if (known) {
		return;
	}
	const created = doc.createElement("contact");
	created.setAttribute("type", "email");
	created.textContent = email;
	list.appendChild(created);
}

function MailOpenIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="M4 7.2h16v11.2H4z" />
			<path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" d="M4 7.6l8 6.2 8-6.2" />
		</svg>
	);
}

function MailAttachIcon() {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M8.5 12.5l6.2-6.2a2.6 2.6 0 1 1 3.7 3.7l-7.4 7.4a4 4 0 0 1-5.7-5.7l7-7" />
		</svg>
	);
}

const MailList: React.FC = observer(() => {
	const { tenantId, yearId, lang } = useParams();
	const [rows, setRows] = useState<Element[]>([]);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState("");
	const [scope, setScope] = useState<YearScope>("year");
	const [query, setQuery] = useState("");
	const [sortKey, setSortKey] = useState<SortKey>("number");
	const [sortDesc, setSortDesc] = useState(true);
	const [search, setSearch] = useSearchParams();
	const [folders, setFolders] = useState<string[]>(["INBOX"]);
	const [target, setTarget] = useState("");
	const [moveIds, setMoveIds] = useState<number[]>([]);
	const [moveError, setMoveError] = useState("");
	const moveDialog = useRef<HTMLDialogElement>(null);
	const [flagFor, setFlagFor] = useState<{ id: number; name: FlagName; value: boolean } | null>(null);
	const flagDialog = useRef<HTMLDialogElement>(null);
	const [linkFor, setLinkFor] = useState<{ email: string; label: string } | null>(null);
	const [partyQuery, setPartyQuery] = useState("");
	const [partyPick, setPartyPick] = useState("");
	const [linkError, setLinkError] = useState("");
	const [linking, setLinking] = useState(false);
	const linkDialog = useRef<HTMLDialogElement>(null);
	const [busy, setBusy] = useState(0);
	const [reloadKey, setReloadKey] = useState(0);
	const [batching, setBatching] = useState(false);
	const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
	const [marks, setMarks] = useState<Record<string, BatchMark>>({});
	const { selectedIds, selected, toggle, setVisible } = useMultiRowSelection();
	const keepSummary = useRef(false);
	const year = Number(yearId);
	const folder = search.get("folder") || "INBOX";
	const yearKnown = Number.isInteger(year) && year > 0;

	useEffect(() => {
		if (!tenantId) {
			return;
		}
		api.getText(`/xml/tenants/${tenantId}/emails/folders`, true)
			.then((xml) => {
				const names = mailFolders(parseMailXml(xml));
				if (names.length > 0) {
					setFolders(names);
				}
			})
			.catch(() => setFolders((current) => current.includes("INBOX") ? current : ["INBOX", ...current]));
	}, [tenantId]);

	useEffect(() => {
		if (!tenantId || !yearKnown) {
			return;
		}
		const store = rootStore.accountListStore;
		if (store.tenantId === tenantId && store.yearId === year && !store.isCacheExpired()) {
			return;
		}
		void store.load(tenantId, year);
	}, [tenantId, year, yearKnown]);

	useEffect(() => {
		if (!tenantId) {
			return;
		}
		let cancelled = false;
		const preserve = keepSummary.current;
		keepSummary.current = false;
		setLoading(true);
		if (!preserve) {
			setMessage("");
		}
		setRows([]);
		const listQuery = `?folder=${encodeURIComponent(folder)}`;
		const loadXml = yearId && folder === "INBOX"
			? api.getText(`/xml/tenants/${tenantId}/emails${listQuery}`, true).catch((error) => {
				if (!isAuthFailure(error)) {
					throw error;
				}
				return api.getText(legacyMailUrl(tenantId, yearId, "index.xml"));
			})
			: api.getText(`/xml/tenants/${tenantId}/emails${listQuery}`);
		loadXml
			.then((xml) => {
				if (cancelled) {
					return;
				}
				if (!preserve) {
					rootStore.uiStore.setLastMessage("");
				}
				const doc = parseMailXml(xml);
				if (doc.getElementsByTagName("parsererror").length > 0) {
					const text = "Die E-Mail-Liste konnte nicht gelesen werden.";
					reportError(text);
					setMessage(text);
					setRows([]);
					return;
				}
				const messages = mailMessages(doc);
				setRows(messages);
				const fachlich = messages.length === 0 ? mailError(doc) : "";
				if (fachlich) {
					reportError(fachlich);
					setMessage(fachlich);
				} else if (!preserve) {
					setMessage("");
				}
			})
			.catch((error) => {
				if (!cancelled) {
					setRows([]);
					setMessage(reportFailure(error));
				}
			})
			.finally(() => {
				if (!cancelled) {
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, folder, reloadKey]);

	useEffect(() => {
		setMarks({});
	}, [folder]);

	const parties = partiesOf(Array.from(rootStore.accountListStore.accounts.values()));
	const needle = query.trim().toLowerCase();
	const visible = rows.filter((row) => {
		if (yearKnown && scope === "year" && !messageInYear(row, year, false)) {
			return false;
		}
		if (yearKnown && scope === "margin" && !messageInYear(row, year, true)) {
			return false;
		}
		if (!needle) {
			return true;
		}
		const haystack = `${messageSubject(row)} ${messageFrom(row)}`.toLowerCase();
		return haystack.includes(needle);
	});
	const flagOn = (row: Element, name: FlagName) => messageFlags(row).includes(name === "seen" ? "seen" : name);
	const ordered = visible
		.map((row, index) => ({ row, id: Number(messageId(row, index + 1)) || index + 1 }))
		.sort((left, right) => {
			const direction = sortDesc ? -1 : 1;
			if (sortKey === "number") {
				return (left.id - right.id) * direction;
			}
			if (sortKey === "sent" || sortKey === "received") {
				const leftTime = messageInstant(left.row, sortKey)?.getTime();
				const rightTime = messageInstant(right.row, sortKey)?.getTime();
				if (leftTime == null && rightTime == null) {
					return 0;
				}
				if (leftTime == null) {
					return 1;
				}
				if (rightTime == null) {
					return -1;
				}
				return (leftTime - rightTime) * direction;
			}
			if (sortKey === "attachments") {
				const rank = (row: Element) => {
					const state = messageAttachmentState(row);
					if (state.kind === "error") {
						return 100000;
					}
					if (state.kind === "unknown") {
						return -1;
					}
					return state.count;
				};
				return (rank(left.row) - rank(right.row)) * direction;
			}
			if (sortKey === "seen" || sortKey === "flagged" || sortKey === "erledigt") {
				return (Number(flagOn(left.row, sortKey)) - Number(flagOn(right.row, sortKey))) * direction;
			}
			const textOf = (entry: { row: Element }) => sortKey === "subject" ? messageSubject(entry.row) : messageFrom(entry.row);
			return textOf(left).localeCompare(textOf(right), "de") * direction;
		});
	const partyNeedle = partyQuery.trim().toLowerCase();
	const partyChoices = parties
		.filter((party) => !partyNeedle || `${party.name} ${party.email} ${party.site}`.toLowerCase().includes(partyNeedle))
		.slice(0, 20);
	const pickedParty = parties.find((party) => party.id === partyPick) || null;

	const chooseFolder = (name: string) => {
		const next = new URLSearchParams(search);
		if (!name || name === "INBOX") {
			next.delete("folder");
		} else {
			next.set("folder", name);
		}
		setSearch(next);
	};

	const runAction = async (id: number, request: Promise<string>) => {
		setBusy(id);
		setMessage("");
		try {
			const problem = mailActionError(await request);
			if (problem) {
				reportError(problem);
				setMessage(problem);
				return;
			}
			rootStore.uiStore.setLastMessage("");
			setReloadKey((current) => current + 1);
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy(0);
		}
	};

	const setFlag = async (id: number, name: FlagName, value: boolean) => {
		if (!tenantId) {
			return;
		}
		setBusy(id);
		setMessage("");
		try {
			const flagQuery = new URLSearchParams({ folder, [name]: String(value) });
			const problem = mailActionError(await api.putEmpty(`/xml/tenants/${tenantId}/emails/${id}?${flagQuery}`));
			if (problem) {
				reportError(problem);
				setMessage(problem);
				return;
			}
			rootStore.uiStore.setLastMessage("");
			setRows((current) => current.map((row) => {
				if (Number(messageId(row, -1)) === id) {
					applyFlag(row, name, value);
				}
				return row;
			}));
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy(0);
		}
	};

	const openMove = (ids: number[]) => {
		setMoveIds(ids);
		setTarget("");
		setMoveError("");
		moveDialog.current?.showModal();
	};

	const moveMessage = () => {
		const destination = target;
		const ids = moveIds.slice().sort((left, right) => right - left);
		if (!tenantId || ids.length === 0 || !destination || destination === folder) {
			setMoveError(destination === folder ? "Quell- und Zielordner sind identisch." : "Zuerst einen Zielordner wählen.");
			return;
		}
		const flagQuery = new URLSearchParams({ folder, to: destination });
		moveDialog.current?.close();
		if (ids.length === 1) {
			const id = ids[0];
			void runAction(id, api.postEmpty(`/xml/tenants/${tenantId}/emails/${id}/move?${flagQuery}`));
			return;
		}
		void (async () => {
			const counts = await runBatch(async (entry) => {
				await moveMail(tenantId, String(entry.id), folder, destination);
			}, { descending: true });
			setMessage(batchSummary(counts, "verschoben"));
			if (counts.ok > 0) {
				keepSummary.current = true;
				setReloadKey((current) => current + 1);
			}
		})();
	};

	const openFlag = (id: number, name: FlagName, value: boolean) => {
		setFlagFor({ id, name, value });
		flagDialog.current?.showModal();
	};

	const saveFlag = () => {
		if (!flagFor) {
			return;
		}
		const { id, name, value } = flagFor;
		flagDialog.current?.close();
		setFlag(id, name, value);
	};

	const openLink = (from: string) => {
		const email = senderEmail(from);
		setLinkFor({ email, label: from });
		setPartyQuery(domainLabel(email));
		setPartyPick("");
		setLinkError("");
		linkDialog.current?.showModal();
	};

	const saveLink = async () => {
		if (!linkFor || !tenantId || !yearId || !partyPick) {
			setLinkError("Zuerst ein Konto wählen.");
			return;
		}
		if (!linkFor.email) {
			setLinkError("Die Nachricht hat keine Absenderadresse.");
			return;
		}
		setLinking(true);
		setLinkError("");
		try {
			const xml = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/accounts`);
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			const account = Array.from(doc.getElementsByTagName("Account")).find((node) => node.getAttribute("id") === partyPick);
			if (!account) {
				setLinkError("Konto nicht gefunden.");
				return;
			}
			writeEmail(account, linkFor.email);
			await api.putRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(partyPick)}`,
				new XMLSerializer().serializeToString(account)
			);
			rootStore.accountListStore.clearData();
			await rootStore.accountListStore.load(tenantId, Number(yearId));
			linkDialog.current?.close();
		} catch (error) {
			setLinkError(error instanceof Error ? error.message : String(error));
		} finally {
			setLinking(false);
		}
	};

	const selectedMessages = () => ordered.filter((entry) => selected(String(entry.id)));
	const plainProblem = (error: unknown) => errorText(error, "Die Aktion ist fehlgeschlagen.");
	const batchKind = (error: unknown): BatchKind => {
		if (error instanceof MailBatchError) {
			if (error.code === "empty") {
				return "warn";
			}
			if (error.code === "missing") {
				return "missing";
			}
			return "disposition";
		}
		const text = plainProblem(error);
		if (/keinen Anhang/.test(text)) {
			return "warn";
		}
		if (/NullPointer|Content-Disposition/i.test(text)) {
			return "disposition";
		}
		if (/nicht gelesen/.test(text)) {
			return "missing";
		}
		return "other";
	};
	const runBatch = async (work: (entry: { id: number; row: Element }) => Promise<void>, options?: { descending?: boolean }) => {
		let picked = selectedMessages();
		if (options?.descending) {
			picked = picked.slice().sort((left, right) => right.id - left.id);
		}
		const empty: BatchCounts = { ok: 0, warn: 0, missing: 0, disposition: 0, other: 0 };
		if (!tenantId || picked.length === 0) {
			const text = "Keine E-Mails ausgewählt.";
			reportError(text);
			setMessage(text);
			return empty;
		}
		setBatching(true);
		setMarks({});
		setProgress({ done: 0, total: picked.length });
		setMessage("");
		rootStore.uiStore.setLastMessage("");
		const counts = { ...empty };
		const succeeded: string[] = [];
		for (let index = 0; index < picked.length; index += 1) {
			const entry = picked[index];
			const id = String(entry.id);
			setProgress({ done: index, total: picked.length });
			setMessage(`${index + 1} von ${picked.length} · Nachricht ${entry.id}`);
			setMarks((current) => ({ ...current, [id]: { status: "run" } }));
			try {
				await work(entry);
				counts.ok += 1;
				succeeded.push(id);
				setMarks((current) => ({ ...current, [id]: { status: "ok" } }));
			} catch (error) {
				const text = plainProblem(error);
				const kind = batchKind(error);
				reportError(text);
				if (kind === "warn") {
					counts.warn += 1;
					setMarks((current) => ({ ...current, [id]: { status: "warn", text } }));
				} else {
					counts[kind] += 1;
					setMarks((current) => ({ ...current, [id]: { status: "error", text } }));
				}
			}
			setProgress({ done: index + 1, total: picked.length });
		}
		if (succeeded.length > 0) {
			setVisible(succeeded, false);
		}
		setProgress(null);
		setBatching(false);
		return counts;
	};
	const fileSelected = async () => {
		const counts = await runBatch(async (entry) => {
			if (messageAttachmentState(entry.row).kind === "error") {
				throw new MailBatchError("disposition", `Nachricht ${entry.id}: Anhang ohne Content-Disposition.`);
			}
			await fileMailToTransfer(tenantId!, yearId || "", String(entry.id), folder);
			applyFlag(entry.row, "seen", true);
			applyFlag(entry.row, "erledigt", true);
		});
		setRows((current) => current.slice());
		setMessage(batchSummary(counts, "abgelegt"));
	};
	const markSelected = async (name: "seen" | "erledigt") => {
		const counts = await runBatch(async (entry) => {
			await markMailFlag(tenantId!, String(entry.id), folder, name, true);
			applyFlag(entry.row, name, true);
		});
		setRows((current) => current.slice());
		setMessage(batchSummary(counts, name === "seen" ? "gelesen" : "erledigt"));
	};
	const deleteSelected = () => {
		if (!window.confirm(`${selectedIds.length} E-Mails löschen?`)) {
			return;
		}
		void (async () => {
			const counts = await runBatch(async (entry) => {
				await deleteMail(tenantId!, String(entry.id), folder);
			}, { descending: true });
			setMessage(batchSummary(counts, "gelöscht"));
			if (counts.ok > 0) {
				keepSummary.current = true;
				setReloadKey((current) => current + 1);
			}
		})();
	};

	const chooseSort = (key: SortKey) => {
		if (sortKey === key) {
			setSortDesc((current) => !current);
			return;
		}
		setSortKey(key);
		setSortDesc(key === "number" || key === "attachments" || key === "sent" || key === "received");
	};

	const flagChoice = flagFor ? FLAG_DIALOG[flagFor.name] : null;

	return (
		<div>
			{tenantId && yearKnown ? (
				<ResourceSearch
					tenantId={tenantId}
					yearId={String(year)}
					scope="mail"
					folder={folder}
					title="E-Mail-Volltextsuche"
				/>
			) : null}
			<div className="mail-folder">
				<label>
					Ordner
					<select value={folders.includes(folder) ? folder : ""} onChange={(event) => chooseFolder(event.target.value)}>
						{!folders.includes(folder) ? <option value="">{folder}</option> : null}
						{folders.map((name) => <option key={name} value={name}>{name}</option>)}
					</select>
				</label>
			</div>
			<div className="mail-filter">
				{yearKnown && (
					<>
						<label>
							<input type="radio" name="mail-year" checked={scope === "year"} onChange={() => setScope("year")} />
							nur selektiertes Jahr
						</label>
						<label>
							<input type="radio" name="mail-year" checked={scope === "margin"} onChange={() => setScope("margin")} />
							± 1 Monat
						</label>
					</>
				)}
				<label>
					Suche in Titel oder Absender
					<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
				</label>
				<button type="button" onClick={() => { setScope("all"); setQuery(""); }}>Alle Filterregeln löschen</button>
			</div>
			{message && !progress ? <p>{message}</p> : null}
			<table className="mail-list">
				<thead>
					<tr>
						<th className="col-select">
							<input
								type="checkbox"
								aria-label="Alle sichtbaren Zeilen"
								checked={ordered.length > 0 && ordered.every((entry) => selected(String(entry.id)))}
								onChange={(event) => setVisible(ordered.map((entry) => String(entry.id)), event.target.checked)}
							/>
						</th>
						{SORT_COLUMNS.map((column) => (
							<th key={column.key} className={column.className}>
								<button type="button" className="mail-sort" aria-pressed={sortKey === column.key} onClick={() => chooseSort(column.key)}>
									{column.label}{sortKey === column.key ? (sortDesc ? " ▼" : " ▲") : ""}
								</button>
							</th>
						))}
						<th className="col-activity">Aktivität</th>
					</tr>
				</thead>
				<tbody>
					{loading ? (
						<tr className="mail-status">
							<td colSpan={SORT_COLUMNS.length + 2}>
								<span className="mail-wait" role="status">
									<span className="mail-wait-icon" aria-hidden="true" />
									E-Mails werden geladen …
								</span>
							</td>
						</tr>
					) : null}
					{!loading && ordered.length === 0 && !message ? (
						<tr className="mail-status">
							<td colSpan={SORT_COLUMNS.length + 2}>
								{rows.length > 0 ? "Keine E-Mails für diesen Filter." : "Keine E-Mails."}
							</td>
						</tr>
					) : null}
					{!loading && ordered.map(({ row, id }, index) => {
						const flags = messageFlags(row);
						const unread = !flags.includes("seen");
						const flagged = flags.includes("flagged");
						const done = flags.includes("erledigt");
						const attachmentState = messageAttachmentState(row);
						const mark = marks[String(id)];
						const outsideYear = yearKnown && !messageInYear(row, year, false);
						const quiet = outsideYear ? "mail-quiet" : undefined;
						const from = messageFrom(row);
						const email = senderEmail(from);
						const party = matchParty(email, parties);
						const href = `/${lang}/${tenantId}/${yearId}/mail/${id}?folder=${encodeURIComponent(folder)}${attachmentState.kind === "error" ? "&attachments=error" : ""}`;
						const accountHref = party ? `/${lang}/${tenantId}/${yearId}/accounts/${party.kind === "debitor" ? "receivable" : "payable"}/${encodeURIComponent(party.id)}` : "";
						const batchClass = mark?.status === "run" ? " mail-batch-active" : mark?.status === "ok" ? " mail-batch-ok" : mark?.status === "warn" ? " mail-batch-warn" : mark?.status === "error" ? " mail-batch-error" : "";
						return (
							<tr key={`${folder}-${id}`} className={`${index % 2 === 0 ? "even" : "odd"}${unread ? " unread" : ""}${flagged ? " mail-flagged" : ""}${selected(String(id)) ? " row-selected" : ""}${batchClass}`}>
								<td className="col-select">
									<input type="checkbox" aria-label={`Nachricht ${id} auswählen`} checked={selected(String(id))} onChange={() => toggle(String(id))} disabled={batching} />
								</td>
								<td className={quiet}>
									<a href={href}>{id}</a>
									{done ? <span className="mail-done" title="erledigt" aria-label="erledigt">✓</span> : null}
									{mark?.status === "ok" ? <span className="mail-batch-mark" title="erfolgreich">✓</span> : null}
									{mark?.status === "warn" ? <span className="mail-batch-mark" title={mark.text}>kein Anhang</span> : null}
									{mark?.status === "error" ? <span className="mail-batch-mark" title={mark.text}>Fehler</span> : null}
								</td>
								<td className={`col-attachments${quiet ? ` ${quiet}` : ""}`}>
									{attachmentState.kind === "error" ? (
										<span className="mail-attach-error" title="Anhang ohne Content-Disposition">ERROR</span>
									) : attachmentState.kind === "unknown" ? (
										<span className="mail-attach-unknown" title="Anzahl unbekannt">?</span>
									) : (
										<span className="mail-attach" title={attachmentState.count === 1 ? "1 Anhang" : `${attachmentState.count} Anhänge`} aria-label={attachmentState.count === 1 ? "1 Anhang" : `${attachmentState.count} Anhänge`}>
											{attachmentState.count > 0 ? <MailAttachIcon /> : null}
											<span>{attachmentState.count}</span>
										</span>
									)}
								</td>
								<td className={quiet}>
									{messageSubject(row)}
									<a className="mail-open" href={href} title="Email anzeigen" aria-label="Email anzeigen">
										<MailOpenIcon />
									</a>
								</td>
								<td className={quiet ? "mail-from mail-quiet" : "mail-from"}>
									{party ? <a href={accountHref}>{from}</a> : from}
								</td>
								<td>{messageWhen(row, "sent")}</td>
								<td>{messageWhen(row, "received")}</td>
								<td>
									<button type="button" className={unread ? "mail-state-link is-unread" : "mail-state-link"} disabled={batching || busy === id} onClick={() => openFlag(id, "seen", !unread)}>
										{unread ? "ungelesen" : "gelesen"}
									</button>
								</td>
								<td>
									<button type="button" className="mail-state-link" disabled={batching || busy === id} onClick={() => openFlag(id, "flagged", flagged)}>
										{flagged ? "markiert" : "unmarkiert"}
									</button>
								</td>
								<td>
									<button type="button" className="mail-state-link" disabled={batching || busy === id} onClick={() => openFlag(id, "erledigt", done)}>
										{done ? "erledigt" : "kein Flag"}
									</button>
								</td>
								<td className="col-activity">
									<div className="mail-actions">
										<button type="button" disabled={batching || busy === id} onClick={() => openMove([id])}>Verschieben nach…</button>
										{!party && !rootStore.accountListStore.isLoading ? (
											<button type="button" onClick={() => openLink(from)}>Absender bei Debitor / Kreditor hinterlegen...</button>
										) : null}
									</div>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			{progress ? (
				<div
					className="mail-batch-progress"
					role="progressbar"
					aria-valuenow={progress.done}
					aria-valuemin={0}
					aria-valuemax={progress.total}
					aria-valuetext={message || `${progress.done} von ${progress.total}`}
				>
					<span style={{ width: `${progress.total === 0 ? 0 : Math.round((100 * progress.done) / progress.total)}%` }} />
				</div>
			) : null}
			{message ? <p className="mail-batch-status" role="status">{message}</p> : null}
			<WorkerBatchBar
				count={selectedIds.length}
				busy={batching}
				actions={[
					{ label: "Anhänge in Transfer-Ordner ablegen", onClick: () => { void fileSelected(); } },
					{ label: "Verschieben nach…", onClick: () => openMove(selectedMessages().map((entry) => entry.id)) },
					{ label: "Als gelesen markieren", onClick: () => { void markSelected("seen"); } },
					{ label: "Als erledigt markieren", onClick: () => { void markSelected("erledigt"); } },
					{ label: "E-Mail löschen", onClick: deleteSelected },
				]}
			/>
			<TableLegend>
				<p>Angehakte Zeilen werden blau umrandet hervorgehoben.</p>
				<p>Ungelesene Mails sind fett dargestellt; markierte Mails haben eine eigene Zeilenhervorhebung.</p>
			</TableLegend>
			<dialog ref={flagDialog} className="move-dialog" onClose={() => setFlagFor(null)}>
				<form onSubmit={(event) => { event.preventDefault(); saveFlag(); }}>
					<h2>{flagChoice?.title}</h2>
					{flagChoice?.options.map((option) => (
						<label key={option.label} className="choice">
							<input
								type="radio"
								name="mail-flag"
								checked={flagFor?.value === option.value}
								onChange={() => setFlagFor((current) => current ? { ...current, value: option.value } : current)}
							/>
							{option.label}
						</label>
					))}
					<div className="move-dialog-actions">
						<button type="submit" disabled={flagFor != null && busy === flagFor.id}>Übernehmen</button>
						<button type="button" onClick={() => flagDialog.current?.close()}>Abbrechen</button>
					</div>
				</form>
			</dialog>
			<dialog ref={linkDialog} className="move-dialog" onClose={() => setLinkFor(null)}>
				<form onSubmit={(event) => { event.preventDefault(); void saveLink(); }}>
					<h2>Absender bei Debitor / Kreditor hinterlegen...</h2>
					{linkFor ? <p>{linkFor.label}</p> : null}
					{linkError ? <p>{linkError}</p> : null}
					<label>
						Suche
						<input type="search" value={partyQuery} onChange={(event) => setPartyQuery(event.target.value)} />
					</label>
					<ul className="party-results">
						{partyChoices.map((party) => (
							<li key={party.id}>
								<label>
									<input type="radio" name="mail-party" checked={partyPick === party.id} onChange={() => setPartyPick(party.id)} />
									{party.name} ({party.kind === "debitor" ? "Debitor" : "Kreditor"})
								</label>
							</li>
						))}
					</ul>
					{partyChoices.length === 0 ? <p>Kein Konto für diese Suche.</p> : null}
					{pickedParty?.email && linkFor && pickedParty.email !== linkFor.email ? <p>Bisherige Adresse {pickedParty.email} wird ersetzt.</p> : null}
					<div className="move-dialog-actions">
						<button type="submit" disabled={linking}>Verlinken</button>
						<button type="button" onClick={() => linkDialog.current?.close()}>Abbrechen</button>
					</div>
				</form>
			</dialog>
			<dialog ref={moveDialog} className="move-dialog" onClose={() => setMoveIds([])}>
				<form onSubmit={(event) => { event.preventDefault(); moveMessage(); }}>
					<h2>{moveIds.length > 1 ? `${moveIds.length} E-Mails verschieben nach…` : "Verschieben nach…"}</h2>
					{moveError ? <p>{moveError}</p> : null}
					<label>
						Ordner
						<select value={target} onChange={(event) => setTarget(event.target.value)}>
							<option value="">Ordner…</option>
							{folders.filter((name) => name !== folder).map((name) => <option key={name} value={name}>{name}</option>)}
						</select>
					</label>
					<div className="move-dialog-actions">
						<button type="submit" disabled={batching || (moveIds.length === 1 && busy === moveIds[0])}>Verschieben</button>
						<button type="button" onClick={() => moveDialog.current?.close()}>Abbrechen</button>
					</div>
				</form>
			</dialog>
		</div>
	);
});

export default MailList;
