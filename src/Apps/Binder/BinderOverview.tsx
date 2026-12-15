import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { observer } from "mobx-react";
import { FolderOpenOutlined } from "@ant-design/icons";
import api from "../../lib/api";
import { BinderRow, forgetBinderRow, loadBinderDocuments, rememberBinderNotes } from "../../lib/binderDocuments";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import TableLegend from "../../Components/Base/TableLegend";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";
import { refreshProcessIntelligence } from "../../lib/refreshIntelligence";
import { FileDuplicateMark, binderWarn, useFiledCopies } from "../../Components/Process/FileDuplicateMark";
import ResourceSearch from "../../Components/Search/ResourceSearch";

function formatTime(value: string): string {
	const match = value.match(/T(\d{2}):(\d{2})/);
	return match ? `${match[1]}:${match[2]}` : "";
}

function xmlText(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

type SortKey = "number" | "date" | "holder" | "description" | "ref" | "transaction" | "amount" | "notes" | "task" | "files" | "created" | "user" | "name";

type Column = { key?: SortKey; label: string; extended?: boolean };

const COLUMNS: Column[] = [
	{ key: "number", label: "#" },
	{ key: "date", label: "Datum" },
	{ key: "holder", label: "Halter" },
	{ key: "description", label: "Vorgang Inhalt" },
	{ key: "ref", label: "Referenz ID" },
	{ key: "transaction", label: "Transakt. ID" },
	{ key: "amount", label: "Gesamtbetrag" },
	{ key: "notes", label: "Notizen / Vermerke (vom Vorgang)" },
	{ key: "task", label: "Vorgangsart" },
	{ key: "files", label: "Datei-Anhänge" },
	{ label: "Buchungen", extended: true },
	{ key: "name", label: "Dokument", extended: true },
	{ key: "created", label: "Erstellt am", extended: true },
	{ key: "user", label: "Benutzer", extended: true },
	{ label: "Aktion" },
];

function paidColor(total: number, sum: number): string {
	if (!Number.isFinite(total) || !Number.isFinite(sum)) {
		return "#bbb";
	}
	const same = Math.round(sum * 100) === Math.round(total * 100);
	if (same) {
		return "#6c6";
	}
	if ((total > 0 && sum < 0) || (total < 0 && sum > 0) || (total > 0 && sum > total) || (total < 0 && sum < total)) {
		return "#f33";
	}
	return "#bbb";
}

function isExtendedFlag(value: string | null): boolean {
	if (value == null) {
		return false;
	}
	const normalized = value.trim().toLowerCase();
	return normalized === "" || normalized === "true" || normalized === "1" || normalized === "yes";
}

type ArchiveFileRow = {
	name: string;
	folder: string;
	size: number;
	created: string;
	intelStatus: string;
};

function parseArchiveFiles(xml: string): ArchiveFileRow[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("File")).map((node) => {
		const intel = Array.from(node.children).find((child) => child.localName === "Intelligence");
		return {
			name: node.getAttribute("name") || "",
			folder: node.getAttribute("folder") || "",
			size: Number(node.getAttribute("size") || 0),
			created: node.getAttribute("created") || "",
			intelStatus: intel?.getAttribute("status") || "",
		};
	}).filter((file) => file.name !== "" && !file.name.endsWith(".dm.xml"));
}

const BinderOverview: React.FC = observer(() => {
	const langtext = useLangtext();
	const { formatDate, formatMoney, formatStamp } = useTenantDisplay();
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const { tenantId, yearId, binderId, lang } = useParams();
	const extended = isExtendedFlag(searchParams.get("extended"));
	const [rows, setRows] = useState<BinderRow[]>([]);
	const [archiveFiles, setArchiveFiles] = useState<ArchiveFileRow[]>([]);
	const [message, setMessage] = useState("");
	const [exporting, setExporting] = useState(false);
	const [loading, setLoading] = useState(true);
	const [query, setQuery] = useState("");
	const [sortKey, setSortKey] = useState<SortKey>("date");
	const [sortDesc, setSortDesc] = useState(false);
	const [notes, setNotes] = useState<Record<string, string>>({});
	const [committedNotes, setCommittedNotes] = useState<Record<string, string>>({});
	const [batching, setBatching] = useState(false);
	const [renameFor, setRenameFor] = useState("");
	const [nextName, setNextName] = useState("");
	const { selectedIds, selected, toggle, setVisible, clear } = useMultiRowSelection();
	const copies = useFiledCopies(tenantId, yearId);
	const month = Boolean(binderId && /^\d{2}$/.test(binderId));
	const filesBase = tenantId && yearId && binderId
		? `/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(binderId)}/files`
		: "";

	const columns = useMemo(
		() => COLUMNS.filter((column) => extended || !column.extended),
		[extended],
	);

	const setExtended = (on: boolean) => {
		if (!tenantId || !yearId || !binderId) {
			return;
		}
		const next = new URLSearchParams(searchParams);
		if (on) {
			next.set("extended", "true");
		} else {
			next.delete("extended");
		}
		const queryString = next.toString();
		navigate(
			`/${lang}/${tenantId}/${yearId}/binders/${encodeURIComponent(binderId)}${queryString ? `?${queryString}` : ""}`,
			{ replace: true },
		);
	};

	const loadArchiveFiles = async () => {
		if (!filesBase || month) {
			setArchiveFiles([]);
			return;
		}
		try {
			const xml = await api.getText(filesBase);
			setArchiveFiles(parseArchiveFiles(xml));
		} catch {
			setArchiveFiles([]);
		}
	};

	useEffect(() => {
		if (!tenantId || !yearId || !binderId) {
			return;
		}
		let cancelled = false;
		setLoading(true);
		setMessage("");
		setQuery("");
		setNotes({});
		setCommittedNotes({});
		setRenameFor("");
		setSortKey("date");
		setSortDesc(false);
		Promise.all([
			loadBinderDocuments(tenantId, yearId, binderId, extended),
			(!month && filesBase)
				? api.getText(filesBase).then(parseArchiveFiles).catch(() => [] as ArchiveFileRow[])
				: Promise.resolve([] as ArchiveFileRow[]),
		]).then(([next, files]) => {
			if (!cancelled) {
				setRows(next);
				setArchiveFiles(files);
				const stored: Record<string, string> = {};
				for (const row of next) {
					stored[row.id] = row.notes;
				}
				setCommittedNotes(stored);
			}
		}).catch((error: Error) => {
			if (!cancelled) {
				setMessage(error.message);
			}
		}).finally(() => {
			if (!cancelled) {
				setLoading(false);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, binderId, extended, month, filesBase]);

	const noteOf = (row: BinderRow) => notes[row.id] ?? row.notes;

	const saveNote = async (row: BinderRow) => {
		const text = noteOf(row);
		if (text === (committedNotes[row.id] ?? row.notes) || !tenantId || !yearId || !binderId || !row.id) {
			return;
		}
		setMessage("");
		try {
			await api.postRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binderId)}/documents/${encodeURIComponent(row.id)}/notes`,
				`<Notes>${xmlText(text)}</Notes>`,
			);
			setCommittedNotes((current) => ({ ...current, [row.id]: text }));
			rememberBinderNotes(tenantId, yearId, binderId, row.id, text);
			setRows((current) => current.map((item) => (item.id === row.id ? { ...item, notes: text } : item)));
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const accounts = Array.from(rootStore!.accountListStore.accounts.values());
	const holderOf = (row: BinderRow) => accounts.find((account) => String(account.kto) === row.owner);
	const holderText = (row: BinderRow) => holderOf(row)?.Name || row.owner;
	const chooseSort = (key: SortKey) => {
		if (sortKey === key) {
			setSortDesc((current) => !current);
			return;
		}
		setSortKey(key);
		setSortDesc(key === "amount" || key === "created");
	};
	const needle = query.trim().toLowerCase();
	const visible = rows
		.map((row, index) => ({ row, number: index + 1 }))
		.filter(({ row }) => {
			if (!needle) {
				return true;
			}
			const haystack = [
				formatDate(row.date),
				row.date,
				holderText(row),
				row.owner,
				row.description,
				row.name,
				row.ref,
				row.transaction,
				noteOf(row),
				row.amount,
				row.task,
				row.type,
				row.user,
				formatMoney(row.amount, row.unit),
				formatMoney(String(row.paid), row.unit),
				...(extended ? row.files.map((file) => `${file.label} ${file.type}`) : []),
			].join(" ").toLowerCase();
			return haystack.includes(needle);
		})
		.sort((left, right) => {
			const direction = sortDesc ? -1 : 1;
			const text = (row: BinderRow) => {
				if (sortKey === "holder") {
					return holderText(row);
				}
				if (sortKey === "description") {
					return row.description;
				}
				if (sortKey === "ref") {
					return row.ref;
				}
				if (sortKey === "transaction") {
					return row.transaction;
				}
				if (sortKey === "notes") {
					return noteOf(row);
				}
				if (sortKey === "task") {
					return `${row.task} ${row.type}`;
				}
				if (sortKey === "files") {
					return row.files.map((file) => file.label || file.type).join(" ");
				}
				if (sortKey === "user") {
					return row.user;
				}
				if (sortKey === "name") {
					return row.name;
				}
				return "";
			};
			if (sortKey === "number") {
				return (left.number - right.number) * direction;
			}
			if (sortKey === "amount") {
				return (Number(left.row.amount) - Number(right.row.amount)) * direction;
			}
			if (sortKey === "date" || sortKey === "created") {
				return left.row[sortKey].localeCompare(right.row[sortKey]) * direction;
			}
			return text(left.row).localeCompare(text(right.row), "de") * direction;
		});
	const renameArchiveFile = async (name: string) => {
		if (!filesBase || !nextName.trim() || nextName.trim() === name) {
			setRenameFor("");
			return;
		}
		setMessage("");
		try {
			await api.postEmpty(`${filesBase}/${encodeURIComponent(name)}/rename?name=${encodeURIComponent(nextName.trim())}`);
			setRenameFor("");
			await loadArchiveFiles();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const trashArchiveFile = async (name: string) => {
		if (!filesBase || !window.confirm(`„${name}“ in den Papierkorb verschieben?`)) {
			return;
		}
		setMessage("");
		try {
			await api.postEmpty(`${filesBase}/${encodeURIComponent(name)}/trash`);
			await loadArchiveFiles();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const openArchiveFile = async (name: string) => {
		if (!filesBase) {
			return;
		}
		try {
			const blob = await api.getBlob(`${filesBase}/${encodeURIComponent(name)}`);
			const url = URL.createObjectURL(blob);
			window.open(url, "_blank", "noopener,noreferrer");
			window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const downloadDatev = async () => {
		if (!tenantId || !yearId || !binderId) {
			return;
		}
		setExporting(true);
		setMessage("");
		try {
			const csv = await api.getPlain(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binderId)}/datev-export`);
			const blob = new Blob([csv], { type: "text/csv;charset=ISO-8859-15" });
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			const today = new Date().toISOString().slice(0, 10);
			link.href = url;
			link.download = `EXTF_Buchungsstapel_${today}_Monat_${binderId}-${yearId}.csv`;
			link.click();
			URL.revokeObjectURL(url);
			if (csv.includes("ERROR:")) {
				setMessage("Der DATEV-Export enthält Felder, die gegen die Formatregeln verstoßen. Die betroffenen Zellen beginnen mit ERROR:.");
			}
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "DATEV-Export fehlgeschlagen.");
		} finally {
			setExporting(false);
		}
	};
	const pickedRows = () => visible.map(({ row }) => row).filter((row) => selected(row.id));
	const refreshSelected = async () => {
		const picked = pickedRows();
		if (!tenantId || !yearId || !binderId || picked.length === 0) {
			return;
		}
		setBatching(true);
		setMessage("");
		const notes: string[] = [];
		for (const row of picked) {
			try {
				const note = await refreshProcessIntelligence(tenantId, yearId, binderId, row.id);
				if (note) {
					notes.push(note);
				}
			} catch (error) {
				notes.push(error instanceof Error ? error.message : String(error));
			}
		}
		setMessage(notes.join(" "));
		setBatching(false);
		if (notes.length === 0) {
			clear();
		}
	};
	const removeSelected = async () => {
		const picked = pickedRows();
		if (!tenantId || !yearId || !binderId || picked.length === 0) {
			return;
		}
		if (!window.confirm(`${picked.length} Vorgänge aus dem Ordner entfernen?`)) {
			return;
		}
		setBatching(true);
		setMessage("");
		const failed = new Set<string>();
		const notes: string[] = [];
		for (const row of picked) {
			try {
				await api.deleteRaw(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binderId)}/documents/${encodeURIComponent(row.id)}`);
				forgetBinderRow(tenantId, yearId, binderId, row.id);
			} catch (error) {
				failed.add(row.id);
				notes.push(error instanceof Error ? error.message : String(error));
			}
		}
		setRows((current) => current.filter((item) => !picked.some((row) => row.id === item.id) || failed.has(item.id)));
		setMessage(notes.join(" "));
		setBatching(false);
		clear();
	};
	return (
		<div>
			{tenantId && yearId && binderId ? (
				<ResourceSearch
					tenantId={tenantId}
					yearId={yearId}
					scope="binders"
					binderId={binderId}
					title={`Ordner-Volltextsuche (${binderId})`}
				/>
			) : null}
			{month ? (
				<p className="binder-toolbar">
					<button type="button" onClick={downloadDatev} disabled={exporting || loading}>{exporting ? "DATEV Export…" : "DATEV Export"}</button>
				</p>
			) : null}
			{message && <p>{message}</p>}
			{loading && <p>{langtext("general.loading")}</p>}
			<div className="mail-filter binder-view-filter">
				<label>
					{extended
						? "Erweiterte Suche in Datum, Halter, Vorgang, Dokument, Referenz, Transaktion, Notizen / Vermerke, Dateien oder Betrag"
						: "Suche in Datum, Halter, Vorgang, Referenz, Transaktion, Notizen / Vermerke oder Gesamtbetrag"}
					<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
				</label>
				<label className="binder-extended-toggle">
					<input
						type="checkbox"
						checked={extended}
						onChange={(event) => setExtended(event.target.checked)}
					/>
					Erweiterte Ansicht
				</label>
			</div>
			<table className="binder-documents">
				<thead>
					<tr>
						<th className="col-select">
							<input
								type="checkbox"
								aria-label="Alle sichtbaren Zeilen"
								checked={visible.length > 0 && visible.every(({ row }) => selected(row.id))}
								onChange={(event) => setVisible(visible.map(({ row }) => row.id), event.target.checked)}
							/>
						</th>
						{columns.map((column) => (
							<th key={column.label}>
								{column.key ? (
									<button type="button" className="mail-sort" aria-pressed={sortKey === column.key} onClick={() => chooseSort(column.key!)}>
										{column.label}{sortKey === column.key ? (sortDesc ? " ▼" : " ▲") : ""}
									</button>
								) : column.label}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{!loading && visible.length === 0 && rows.length > 0 ? (
						<tr className="mail-status">
							<td colSpan={columns.length + 1}>Keine Vorgänge für diese Suche.</td>
						</tr>
					) : null}
					{visible.map(({ row, number }, index) => {
							const holder = holderOf(row);
							const total = Number(row.amount);
							const settled = Number.isFinite(total) && row.paid === total;
							const paymentHref = `/${lang}/${tenantId}/${yearId}/binders/${binderId}/processes/${row.id}/payment`;
							return (
								<tr key={row.id || index} className={`${index % 2 === 0 ? "even" : "odd"}${selected(row.id) ? " row-selected" : ""}`}>
									<td className="col-select">
										<input type="checkbox" aria-label={`Vorgang ${number} auswählen`} checked={selected(row.id)} onChange={() => toggle(row.id)} />
									</td>
									<td>
										<a className="table-process-link" href={`/${lang}/${tenantId}/${yearId}/binders/${binderId}/processes/${row.id}`}>{number}</a>
										{" "}
										{settled ? (
											<span className="map-status-ok" title="Vollständig mit Zahlung verknüpft" aria-label="Vollständig mit Zahlung verknüpft">✓</span>
										) : (
											<a className="map-status-open" href={paymentHref} title="Mit Zahlung verknüpfen" aria-label="Mit Zahlung verknüpfen">+</a>
										)}
									</td>
									<td>{formatDate(row.date)}</td>
									<td>
										{holder?.Name || ""}
										<br/>
										{holder ? <a href={`/${lang}/${tenantId}/${yearId}/accounts/${holder.classes.includes("debitor") ? "receivable" : holder.classes.includes("creditor") ? "payable" : holder.classes.includes("bank") ? "money" : "ledger"}/${holder.id}`}>({row.owner})</a> : row.owner}
									</td>
									<td>{row.description}</td>
									<td>{row.ref}</td>
									<td>{row.transaction}</td>
									<td className="Money">
										{formatMoney(row.amount, row.unit)}
										<div className="paid-amount" style={{ color: paidColor(total, row.paid) }}>({formatMoney(String(row.paid), row.unit)})</div>
									</td>
									<td>
										<textarea
											className="note-slip"
											rows={3}
											value={noteOf(row)}
											onChange={(event) => setNotes((current) => ({ ...current, [row.id]: event.target.value }))}
											onBlur={() => saveNote(row)}
										/>
									</td>
									<td>{row.task}{row.type ? <><br/>"{row.type}"</> : ""}</td>
									<td>
										{row.files.map((file, fileIndex) => {
											const hash = file.hashcode || copies?.find((copy) => copy.processId === row.id && (!file.uploadName || copy.uploadName === file.uploadName))?.hashcode || "";
											return (
												<div key={`${file.type}-${fileIndex}`}>
													<a href={`/${lang}/${tenantId}/${yearId}/binders/${binderId}/processes/${row.id}`}>{file.label || file.type}</a>
													<FileDuplicateMark warn={binderWarn(copies, hash)} />
													{file.type && file.type !== file.label && <div>{file.type}</div>}
												</div>
											);
										})}
									</td>
									{extended ? (
										<td className="booking-cell">
											{row.bookings.length > 0 && (
												<table className="booking-grid">
													<thead>
														<tr>
															<th>Soll</th>
															<th>Haben</th>
															<th>Betrag</th>
															<th>Steuercode</th>
														</tr>
													</thead>
													<tbody>
														{row.bookings.map((booking, bookingIndex) => (
															<tr key={bookingIndex}>
																<td>{booking.debit}</td>
																<td>{booking.credit}</td>
																<td>{formatMoney(booking.amount, booking.unit)}</td>
																<td>{booking.tax}</td>
															</tr>
														))}
													</tbody>
												</table>
											)}
										</td>
									) : null}
									{extended ? <td>{row.name}</td> : null}
									{extended ? (
										<td>
											{formatDate(row.created)}
											{formatTime(row.created) && <><br/>{formatTime(row.created)}</>}
										</td>
									) : null}
									{extended ? <td>{row.user}</td> : null}
									<td>
										<a className="action-button" href={`/${lang}/${tenantId}/${yearId}/binders/${binderId}/processes/${row.id}`}>Bearbeiten...</a>
										{settled ? null : (
											<>
												<br />
												<a className="action-button" href={paymentHref}>Mit Zahlung verknüpfen</a>
											</>
										)}
									</td>
								</tr>
							);
						})}
				</tbody>
			</table>
			<WorkerBatchBar
				count={selectedIds.length}
				busy={batching}
				actions={[
					{ label: "Dokument-Intelligenz aktualisieren", onClick: () => { void refreshSelected(); } },
					{ label: "Aus Ordner entfernen", onClick: () => { void removeSelected(); } },
				]}
			/>
			<TableLegend>
				<p>Angehakte Zeilen werden blau umrandet hervorgehoben.</p>
				<p>Der bezahlte Betrag unter dem Gesamtbetrag ist grün bei vollständiger Deckung, rot bei Überzahlung oder Vorzeichenkonflikt, sonst grau.</p>
				<p>Neben der Vorgangsnummer: grüner Haken = vollständig verknüpft, rotes Plus = noch mit Zahlung verknüpfen.</p>
				<p>Basis: Outline mit Process/Tasks/Task. Erweiterte Ansicht: <code>?extended=true</code> inkl. Buchungen und Extra-Spalten.</p>
			</TableLegend>
			{!loading && rows.length === 0 && archiveFiles.length === 0 && !message && (
				<p className="binder-empty">
					<FolderOpenOutlined />
					{langtext("general.binder_empty")}
				</p>
			)}
			{!month && archiveFiles.length > 0 ? (
				<section className="binder-archive-files">
					<h3>Dateien im Ordner</h3>
					<p className="tenant-display-note">Rohdateien werden auch ohne Sidecar angezeigt und können umbenannt oder in den Papierkorb verschoben werden.</p>
					<table className="trash-files">
						<thead>
							<tr>
								<th>#</th>
								<th>Dateiname</th>
								<th>Intelligence</th>
								<th>Größe</th>
								<th>Erstellt</th>
								<th>Aktion</th>
							</tr>
						</thead>
						<tbody>
							{archiveFiles.map((file, index) => (
								<tr key={`${file.folder}/${file.name}`} className={index % 2 === 0 ? "even" : "odd"}>
									<td>{index + 1}</td>
									<td>
										<button type="button" className="linkish" onClick={() => { void openArchiveFile(file.name); }}>
											{file.name}
										</button>
										{file.folder ? <div>{file.folder}</div> : null}
									</td>
									<td>{file.intelStatus || "—"}</td>
									<td>{Number(file.size).toLocaleString("de-DE")}</td>
									<td>{file.created ? formatStamp(file.created) : "—"}</td>
									<td>
										<button
											type="button"
											onClick={() => {
												setRenameFor(file.name);
												setNextName(file.name);
											}}
										>
											Umbenennen
										</button>
										{" "}
										<button type="button" onClick={() => { void trashArchiveFile(file.name); }}>In Papierkorb</button>
										{renameFor === file.name ? (
											<span>
												{" "}
												<input value={nextName} onChange={(event) => setNextName(event.target.value)} />
												<button type="button" onClick={() => { void renameArchiveFile(file.name); }}>Speichern</button>
											</span>
										) : null}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</section>
			) : null}
		</div>
	);
});

export default BinderOverview;
