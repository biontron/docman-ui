/*
  ========================================================================
  LICENSE AGREEMENT:
  This software is distributed WITHOUT ANY WARRANTY and without even the
  implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
  ========================================================================
  This copy of an ISR (a kind of extended InfraStructure Repository)
  is licensed under the Affero General Public License (AGPL) v3
  ("the License"). See the License for details about distribution rights,
  modification and transformation of it.

  ========================================================================
  All rights reserved by bintellix GmbH, Germany
  ========================================================================
*/

import React, { useContext, Fragment, useEffect, useRef, useState } from "react";
import { Button, Layout, Select, Tabs, Tree } from "antd";
import { CloseOutlined, CopyOutlined, LoadingOutlined, UploadOutlined } from "@ant-design/icons";
import { observer } from "mobx-react";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useLangtext } from "../../lib/common";
import api from "../../lib/api";
import { prettyBody } from "../../lib/prettyXml";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import TableLegend from "../../Components/Base/TableLegend";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";
import { useParams } from "react-router";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { INTEL_TONE_RANK, IntelIcon, IntelMetaPanel, intelTone } from "../../Components/Process/IntelMeta";
import { documentTypeLabel } from "../../lib/documentIntelligence";
import { FileDuplicateMark, FileWarn } from "../../Components/Process/FileDuplicateMark";
import { filedMatch, hashTransferFiles, loadFiledCopies } from "../../lib/filedCopies";
import ResourceSearch from "../../Components/Search/ResourceSearch";
import { errorText, reportError } from "../../lib/statusMessage";

function transferSize(bytes: number): string {
	const value = Number(bytes);
	if (!Number.isFinite(value)) {
		return "";
	}
	const formatted = (value / 1000).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	return `${formatted} kB`;
}

function xmlText(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

type SortKey = "number" | "name" | "hint" | "note" | "size" | "created" | "metadata";

const HINT_RANK: Record<FileWarn, number> = { filed: 2, transfer: 1, binder: 2, "": 0 };
const HINT_TEXT: Record<FileWarn, string> = {
	filed: "Bereits verbucht",
	transfer: "Mehrfach im Transfer",
	binder: "Mehrfach hinterlegt",
	"": "",
};

const SORT_COLUMNS: Array<{ key: SortKey; label: string; className?: string }> = [
	{ key: "number", label: "#" },
	{ key: "name", label: "Dateiname" },
	{ key: "hint", label: "Hinweise", className: "col-hints" },
	{ key: "note", label: "Notizen" },
	{ key: "size", label: "Größe", className: "col-size" },
	{ key: "created", label: "Erstellt" },
	{ key: "metadata", label: "Metadaten", className: "col-metadata" },
];

function directChild(parent: Element, name: string): Element | undefined {
	return Array.from(parent.children).find((node) => node.localName === name);
}

function isQueuedError(status: string, message: string): boolean {
	if (status !== "error") {
		return false;
	}
	const text = message || "";
	return text.includes("dba role")
		|| text.includes("nicht installiert")
		|| text.includes("error=2")
		|| text.includes("Wartet auf den Hintergrundjob")
		|| text.includes("Keine Datei")
		|| text.includes("FILEPATH")
		|| text.includes("Temp-Datei")
		|| text.includes("parse-xml")
		|| text.includes("invalid XML character")
		|| text.trim().startsWith("<Intelligence");
}

function readFolderQueue(xml: string, tenantId: string, year: string, names: Set<string>): { waiting: number; running: number; listed: number } | null {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	if (!root || doc.getElementsByTagName("parsererror").length > 0) {
		return null;
	}
	const pending = directChild(root, "Pending");
	const waiting = pending
		? Array.from(pending.children).filter((node) => node.localName === "Item" && names.has(node.getAttribute("file") || "")).length
		: 0;
	const listed = Number(pending?.getAttribute("count") || "0");
	const status = directChild(root, "DocumentIntelligenceStatus");
	const current = status ? directChild(status, "Current") : undefined;
	const state = status?.getAttribute("state") || "";
	const running = current
		&& (state === "read" || state === "busy")
		&& (current.getAttribute("tenant") || "") === tenantId
		&& String(current.getAttribute("year") || "") === String(year)
		&& names.has(current.getAttribute("file") || "")
		? 1
		: 0;
	return { waiting, running, listed: Number.isFinite(listed) ? listed : waiting };
}

function intelLabel(status: string, message: string): string {
	if (status === "running") {
		return message || "Wird gelesen…";
	}
	if (status === "pending") {
		return message || "In der Warteschlange";
	}
	if (status === "done") {
		return "Fertig";
	}
	if (status === "error") {
		return message ? `Fehler: ${message}` : "Fehler";
	}
	return "";
}

const UPLOAD_EXT = new Set(["pdf", "tif", "tiff", "png", "gif", "jpg", "jpeg", "txt", "csv", "xml"]);

function fileBaseName(name: string): string {
	return (name.split(/[/\\]/).pop() || name).trim();
}

async function fileBase64(file: File): Promise<string> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	let binary = "";
	const chunk = 0x8000;
	for (let index = 0; index < bytes.length; index += chunk) {
		const end = Math.min(index + chunk, bytes.length);
		let part = "";
		for (let offset = index; offset < end; offset += 1) {
			part += String.fromCharCode(bytes[offset]);
		}
		binary += part;
	}
	return btoa(binary);
}

function fileExtension(name: string): string {
	const base = fileBaseName(name);
	const dot = base.lastIndexOf(".");
	return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function readDirectory(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
	return new Promise((resolve) => {
		const all: FileSystemEntry[] = [];
		const next = () => {
			reader.readEntries((batch) => {
				if (batch.length === 0) {
					resolve(all);
					return;
				}
				all.push(...batch);
				next();
			}, () => resolve(all));
		};
		next();
	});
}

async function filesFromEntry(entry: FileSystemEntry): Promise<File[]> {
	if (entry.isFile) {
		const file = await new Promise<File | null>((resolve) => {
			(entry as FileSystemFileEntry).file((found) => resolve(found), () => resolve(null));
		});
		return file ? [file] : [];
	}
	if (entry.isDirectory) {
		const children = await readDirectory((entry as FileSystemDirectoryEntry).createReader());
		const nested = await Promise.all(children.map((child) => filesFromEntry(child)));
		return nested.flat();
	}
	return [];
}

async function filesFromDrop(data: DataTransfer): Promise<File[]> {
	const entries = Array.from(data.items || [])
		.map((item) => item.webkitGetAsEntry())
		.filter((entry): entry is FileSystemEntry => entry != null);
	if (entries.length === 0) {
		return Array.from(data.files || []);
	}
	const groups = await Promise.all(entries.map((entry) => filesFromEntry(entry)));
	const files = groups.flat();
	return files.length > 0 ? files : Array.from(data.files || []);
}

function uploadWasStored(text: string): boolean {
	const html = new DOMParser().parseFromString(text, "text/html");
	if (html.querySelector("li a")) {
		return true;
	}
	const xml = new DOMParser().parseFromString(text, "application/xml");
	if (xml.getElementsByTagName("parsererror").length > 0) {
		return false;
	}
	return Array.from(xml.getElementsByTagName("*")).some((node) => node.localName === "file");
}

function originLabel(origin: string): string {
	if (origin === "digital") {
		return "Digital";
	}
	if (origin === "scan") {
		return "Papier/Scan";
	}
	if (origin === "mixed") {
		return "Gemischt";
	}
	return "";
}

const TransferOverview: React.FC = observer(() => {
	const langtext = useLangtext();
	const { formatJsDate } = useTenantDisplay();
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, lang } = useParams();
	const [over, setOver] = useState(false);
	const [renameFor, setRenameFor] = useState("");
	const [nextName, setNextName] = useState("");
	const [moveYearFor, setMoveYearFor] = useState("");
	const [moveYearTo, setMoveYearTo] = useState("");
	const [notes, setNotes] = useState<Record<string, string>>({});
	const [committedNotes, setCommittedNotes] = useState<Record<string, string>>({});
	const [noteMessage, setNoteMessage] = useState("");
	const [intelFor, setIntelFor] = useState("");
	const [intelXml, setIntelXml] = useState("");
	const [intelError, setIntelError] = useState("");
	const [intelBusy, setIntelBusy] = useState(false);
	const intelDialog = useRef<HTMLDialogElement>(null);
	const [query, setQuery] = useState("");
	const [sortKey, setSortKey] = useState<SortKey>("number");
	const [sortDesc, setSortDesc] = useState(false);
	const [batching, setBatching] = useState(false);
	const [folderQueue, setFolderQueue] = useState<{ waiting: number; running: number } | null>(null);
	const [queueTick, setQueueTick] = useState(0);
	const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number; name: string } | null>(null);
	const [chosen, setChosen] = useState<File[]>([]);
	const uploading = useRef(false);
	const { selectedIds, selected, toggle, setVisible, clear, replace } = useMultiRowSelection();
	const fileKey = Array.from(rootStore?.transferStore.files.keys() || []).join("\n");
	const [warns, setWarns] = useState<Record<string, FileWarn>>({});
	useEffect(() => {
		if (!tenantId || !yearId || !fileKey) {
			setWarns({});
			return;
		}
		const files = Array.from(rootStore!.transferStore.files.values());
		let cancel = false;
		(async () => {
			const copies = await loadFiledCopies(tenantId, yearId);
			if (cancel) {
				return;
			}
			const next: Record<string, FileWarn> = {};
			const open: { name: string; hashcode: string }[] = [];
			for (const file of files) {
				if (file.duplicate === "filed" || filedMatch(copies, file.name, file.hashcode)) {
					next[file.name] = "filed";
				} else if (file.duplicate === "transfer") {
					next[file.name] = "transfer";
				} else {
					open.push({ name: file.name, hashcode: file.hashcode });
				}
			}
			setWarns({ ...next });
			const groups = new Map<string, string[]>();
			const known = open.filter((file) => file.hashcode);
			const missing = open.filter((file) => !file.hashcode).map((file) => file.name);
			const take = (name: string, hash: string) => {
				if (filedMatch(copies, "", hash)) {
					next[name] = "filed";
					return;
				}
				const names = groups.get(hash) || [];
				names.push(name);
				groups.set(hash, names);
			};
			for (const file of known) {
				take(file.name, file.hashcode);
			}
			await hashTransferFiles(tenantId, yearId, missing, take);
			for (const names of Array.from(groups.values())) {
				if (names.length > 1) {
					for (const name of names) {
						if (next[name] !== "filed") {
							next[name] = "transfer";
						}
					}
				}
			}
			if (!cancel) {
				setWarns({ ...next });
			}
		})().catch(() => undefined);
		return () => {
			cancel = true;
		};
	}, [tenantId, yearId, fileKey]);

	useEffect(() => {
		if (!tenantId || !yearId || !rootStore) {
			return;
		}
		let cancel = false;
		let timer = 0;
		let inflight = false;
		const load = async () => {
			if (inflight || cancel) {
				return;
			}
			const store = rootStore.transferStore;
			const sameFolder = store.tenantId === tenantId && String(store.yearId || "") === String(yearId);
			if (!sameFolder || (store.isLoading && store.files.size === 0)) {
				timer = window.setTimeout(() => { void load(); }, 1000);
				return;
			}
			inflight = true;
			try {
				const xml = await api.getText(
					`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/transfer/intelligence-status`,
					true,
				);
				if (cancel) {
					return;
				}
				const names = new Set(store.files.keys());
				let localWaiting = 0;
				let localRunning = 0;
				for (const file of Array.from(store.files.values())) {
					if (file.intelStatus === "running") {
						localRunning += 1;
					} else if (file.intelStatus === "pending" || isQueuedError(file.intelStatus, file.intelMessage)) {
						localWaiting += 1;
					}
				}
				const next = names.size === 0 ? { waiting: 0, running: 0, listed: 0 } : readFolderQueue(xml, tenantId, String(yearId), names);
				if (!next) {
					timer = window.setTimeout(() => { void load(); }, 30000);
					return;
				}
				if (cancel) {
					return;
				}
				const unmatched = next.listed > 0 && next.waiting === 0 && next.running === 0 && (localWaiting > 0 || localRunning > 0);
				setFolderQueue(unmatched ? null : { waiting: next.waiting, running: next.running });
				if (next.waiting > 0 || next.running > 0 || localWaiting > 0 || localRunning > 0 || next.listed > 0) {
					timer = window.setTimeout(() => { void load(); }, 15000);
				}
			} catch {
				if (!cancel) {
					timer = window.setTimeout(() => { void load(); }, 30000);
				}
			} finally {
				inflight = false;
			}
		};
		void load();
		return () => {
			cancel = true;
			window.clearTimeout(timer);
		};
	}, [tenantId, yearId, queueTick, fileKey, rootStore]);

	const reload = async () => {
		await rootStore!.transferStore.load(tenantId!, Number(yearId));
	};

	const uploadFiles = async (incoming: File[]) => {
		if (!tenantId || !yearId || incoming.length === 0 || uploading.current) {
			return;
		}
		const accepted: File[] = [];
		const skipped: string[] = [];
		for (const file of incoming) {
			const name = fileBaseName(file.webkitRelativePath || file.name);
			if (!name || name.startsWith(".")) {
				continue;
			}
			if (!UPLOAD_EXT.has(fileExtension(name))) {
				skipped.push(name);
				continue;
			}
			accepted.push(file);
		}
		skipped.forEach((name) => reportError(`${name}: Dateityp wird nicht übernommen.`));
		if (accepted.length === 0) {
			if (skipped.length === 0) {
				reportError("Keine Datei zum Hochladen.");
			}
			return;
		}
		uploading.current = true;
		const previous = new Set(Array.from(rootStore!.transferStore.files.keys()));
		let stored = 0;
		try {
		const postOne = async (file: File): Promise<boolean> => {
			const name = fileBaseName(file.webkitRelativePath || file.name);
			const url = `/xml/tenants/${tenantId}/years/${yearId}/transfer/batch/notes`;
			const text = await api.postRawXml(url, `<upload name="${xmlText(name).replace(/"/g, "&quot;")}">${await fileBase64(file)}</upload>`);
			if (uploadWasStored(text)) {
				return true;
			}
			const doc = new DOMParser().parseFromString(text, "application/xml");
			const error = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "error");
			const detail = error?.textContent?.replace(/\s+/g, " ").trim();
			reportError(detail ? `${name}: ${detail}` : `${name}: nicht gespeichert.`);
			return false;
		};
		setUploadProgress({ done: 0, total: accepted.length, name: fileBaseName(accepted[0].webkitRelativePath || accepted[0].name) });
		for (let index = 0; index < accepted.length; index += 1) {
			const file = accepted[index];
			const name = fileBaseName(file.webkitRelativePath || file.name);
			setUploadProgress({ done: index, total: accepted.length, name });
			try {
				if (await postOne(file)) {
					stored += 1;
				}
			} catch (error) {
				reportError(errorText(error, `${name}: Hochladen fehlgeschlagen.`));
			}
		}
		setUploadProgress({ done: accepted.length, total: accepted.length, name: "Upload läuft…" });
		} finally {
			uploading.current = false;
		}
		try {
			await reload();
			const added = Array.from(rootStore!.transferStore.files.keys()).filter((name) => !previous.has(name));
			if (added.length > 0) {
				replace(added);
			}
		} finally {
			setUploadProgress(null);
		}
		if (stored > 0) {
			rootStore?.uiStore.setLastMessage(`${stored} von ${accepted.length} Dateien hochgeladen.`);
		}
	};

	const download = (name: string) => {
		api.getBlob(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}`).then((blob) => {
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = name;
			link.click();
			URL.revokeObjectURL(url);
		});
	};

	const rename = async (name: string) => {
		await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}/rename?name=${encodeURIComponent(nextName)}`);
		setRenameFor("");
		await reload();
	};

	const remove = async (name: string) => {
		await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}/trash`);
		await reload();
	};

	useEffect(() => {
		if (!tenantId || !rootStore) {
			return;
		}
		const years = rootStore.yearListStore;
		if (years.years.size === 0 || years.isCacheExpired()) {
			void years.load(tenantId);
		}
	}, [tenantId, rootStore]);

	const otherYears = Array.from(rootStore!.yearListStore.years.keys())
		.map((id) => Number(id))
		.filter((id) => Number.isFinite(id) && String(id) !== String(yearId))
		.sort((a, b) => b - a);

	const moveToYear = async (name: string) => {
		if (!tenantId || !yearId || !moveYearTo) {
			return;
		}
		await api.postEmpty(
			`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/transfer/${encodeURIComponent(name)}/move-year?year=${encodeURIComponent(moveYearTo)}`,
		);
		setMoveYearFor("");
		setMoveYearTo("");
		await reload();
	};

	const noteOf = (name: string, stored: string) => notes[name] ?? stored;

	const saveNote = async (name: string, stored: string) => {
		const text = noteOf(name, stored);
		if (text === (committedNotes[name] ?? stored) || !tenantId || !yearId) {
			return;
		}
		setNoteMessage("");
		try {
			await api.postRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}/notes`,
				`<Notes>${xmlText(text)}</Notes>`
			);
			setCommittedNotes((current) => ({ ...current, [name]: text }));
		} catch (error) {
			setNoteMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const metadataOf = (name: string) => rootStore?.transferStore.files.get(name)?.metadata || "";

	const showIntel = async (name: string, refresh: boolean) => {
		if (!tenantId || !yearId) {
			return;
		}
		setIntelFor(name);
		setIntelError("");
		intelDialog.current?.showModal();
		if (!refresh) {
			const xml = metadataOf(name);
			setIntelXml(xml ? prettyBody(xml) : "");
			if (!xml) {
				setIntelError("Keine Metadaten.");
			}
			return;
		}
		setIntelBusy(true);
		try {
			await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(name)}/intelligence`);
			await rootStore!.transferStore.load(tenantId, Number(yearId));
			const xml = rootStore!.transferStore.files.get(name)?.metadata || "";
			setIntelXml(xml ? prettyBody(xml) : "");
			setIntelError(xml ? "" : "Keine Metadaten.");
		} catch (error) {
			setIntelError(error instanceof Error ? error.message : String(error));
		} finally {
			setIntelBusy(false);
		}
	};

	const copyIntel = async () => {
		try {
			await navigator.clipboard.writeText(intelXml);
		} catch {
			setIntelError("Kopieren fehlgeschlagen.");
		}
	};


	const storedFiles = Array.from(rootStore!.transferStore.files.values());
	if (rootStore!.transferStore.isLoading && storedFiles.length === 0) {
		return <div>{langtext("general.loading")}</div>;
	}

	const fileHref = (name: string) => `/${lang}/${tenantId}/${yearId}/binders/enter?ref=${encodeURIComponent(name)}`;
	const needle = query.trim().toLowerCase();
	const visible = storedFiles
		.map((file, index) => ({ file, number: index + 1 }))
		.filter(({ file }) => {
			if (!needle) {
				return true;
			}
			const haystack = `${file.name} ${HINT_TEXT[warns[file.name] || ""]} ${noteOf(file.name, file.note)} ${file.metadata}`.toLowerCase();
			return haystack.includes(needle);
		})
		.sort((left, right) => {
			const direction = sortDesc ? -1 : 1;
			if (sortKey === "number") {
				return (left.number - right.number) * direction;
			}
			if (sortKey === "size") {
				return (left.file.size - right.file.size) * direction;
			}
			if (sortKey === "created") {
				return (left.file.created.getTime() - right.file.created.getTime()) * direction;
			}
			if (sortKey === "metadata") {
				return (INTEL_TONE_RANK[intelTone(left.file.metadata)] - INTEL_TONE_RANK[intelTone(right.file.metadata)]) * direction;
			}
			if (sortKey === "hint") {
				return (HINT_RANK[warns[left.file.name] || ""] - HINT_RANK[warns[right.file.name] || ""]) * direction;
			}
			const textOf = (entry: typeof left) => sortKey === "name" ? entry.file.name : noteOf(entry.file.name, entry.file.note);
			return textOf(left).localeCompare(textOf(right), "de") * direction;
		});
	const localWaiting = storedFiles.filter((file) => file.intelStatus === "pending" || isQueuedError(file.intelStatus, file.intelMessage)).length;
	const localRunning = storedFiles.filter((file) => file.intelStatus === "running").length;
	const waiting = folderQueue ? folderQueue.waiting : localWaiting;
	const running = folderQueue ? folderQueue.running : localRunning;
	const pickedFiles = () => visible.map(({ file }) => file).filter((file) => selected(file.name));
	const refreshSelected = async () => {
		const picked = pickedFiles();
		if (!tenantId || !yearId || picked.length === 0) {
			return;
		}
		setBatching(true);
		setNoteMessage("");
		const notes: string[] = [];
		for (const file of picked) {
			try {
				await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(file.name)}/intelligence`);
			} catch (error) {
				notes.push(error instanceof Error ? error.message : String(error));
			}
		}
		await reload();
		setFolderQueue(null);
		setQueueTick((current) => current + 1);
		setNoteMessage(notes.join(" "));
		setBatching(false);
		if (notes.length === 0) {
			clear();
		}
	};
	const removeSelected = async () => {
		const picked = pickedFiles();
		if (!tenantId || !yearId || picked.length === 0) {
			return;
		}
		if (!window.confirm(`${picked.length} Dateien aus dem Ordner entfernen?`)) {
			return;
		}
		setBatching(true);
		setNoteMessage("");
		const notes: string[] = [];
		for (const file of picked) {
			try {
				await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(file.name)}/trash`);
			} catch (error) {
				notes.push(error instanceof Error ? error.message : String(error));
			}
		}
		await reload();
		setNoteMessage(notes.join(" "));
		setBatching(false);
		clear();
	};
	const chooseSort = (key: SortKey) => {
		if (sortKey === key) {
			setSortDesc((current) => !current);
			return;
		}
		setSortKey(key);
		setSortDesc(key === "size" || key === "created" || key === "metadata");
	};

	return (
		<Fragment>
			{tenantId && yearId ? (
				<ResourceSearch
					tenantId={tenantId}
					yearId={yearId}
					scope="transfer"
					title="Transfer-Volltextsuche"
				/>
			) : null}
			<div
				className={over ? "transfer-drop over" : "transfer-drop"}
				onDragOver={(event) => {
					event.preventDefault();
					event.dataTransfer.dropEffect = "copy";
					setOver(true);
				}}
				onDragLeave={() => setOver(false)}
				onDrop={(event) => {
					event.preventDefault();
					setOver(false);
					setChosen([]);
					void filesFromDrop(event.dataTransfer).then((files) => uploadFiles(files));
				}}
			>
			<UploadOutlined className="transfer-upload-icon" aria-hidden />
			<p>{langtext("general.transfer_drop")}</p>
			<label className="transfer-pick">
				Dateien
				<input
					type="file"
					multiple
					accept=".pdf,.tif,.tiff,.png,.gif,.jpg,.jpeg,.txt,.csv,.xml"
					disabled={uploadProgress != null}
					onChange={(event) => {
						const files = Array.from(event.target.files || []);
						event.target.value = "";
						setChosen(files);
					}}
				/>
			</label>
			<label className="transfer-pick">
				Verzeichnis
				<input
					type="file"
					multiple
					disabled={uploadProgress != null}
					{...{ webkitdirectory: "", directory: "" }}
					onChange={(event) => {
						const files = Array.from(event.target.files || []);
						event.target.value = "";
						setChosen(files);
					}}
				/>
			</label>
			{chosen.length > 0 && uploadProgress == null ? (
				<div className="transfer-activity">
					<p>{chosen.length === 1 ? "1 Datei ausgewählt." : `${chosen.length} Dateien ausgewählt.`}</p>
					<button type="button" onClick={() => {
						const files = chosen;
						setChosen([]);
						void uploadFiles(files);
					}}>Upload</button>
				</div>
			) : null}
			{uploadProgress ? (
				<div className="transfer-activity" role="status" aria-live="polite">
					<p>Upload läuft… {uploadProgress.done} von {uploadProgress.total}{uploadProgress.name && uploadProgress.name !== "Upload läuft…" ? ` · ${uploadProgress.name}` : ""}</p>
					<div
						className="mail-batch-progress"
						role="progressbar"
						aria-valuenow={uploadProgress.done}
						aria-valuemin={0}
						aria-valuemax={uploadProgress.total}
					>
						<span style={{ width: `${uploadProgress.total ? (100 * uploadProgress.done) / uploadProgress.total : 0}%` }} />
					</div>
				</div>
			) : null}
			</div>
			<h2>Liste der Dateien</h2>
			<div className="mail-filter">
				<label>
					Suche in Dateiname oder Metadaten
					<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
				</label>
			</div>
			{noteMessage ? <p>{noteMessage}</p> : null}
			<table className="transfer-files">
				<thead>
					<tr>
						<th className="col-select">
							<input
								type="checkbox"
								aria-label="Alle sichtbaren Zeilen"
								checked={visible.length > 0 && visible.every(({ file }) => selected(file.name))}
								onChange={(event) => setVisible(visible.map(({ file }) => file.name), event.target.checked)}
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
					{visible.length === 0 ? (
						<tr className="mail-status">
							<td colSpan={SORT_COLUMNS.length + 2}>{storedFiles.length > 0 ? "Keine Dateien für diese Suche." : "Keine Dateien."}</td>
						</tr>
					) : null}
					{visible.map(({ file, number }, index) => (
						<tr key={file.name} className={`${index % 2 === 0 ? "even" : "odd"}${selected(file.name) ? " row-selected" : ""}`}>
							<td className="col-select">
								<input type="checkbox" aria-label={`${file.name} auswählen`} checked={selected(file.name)} onChange={() => toggle(file.name)} />
							</td>
							<td><a href={fileHref(file.name)}>{number}</a></td>
							<td>
								{renameFor === file.name ? (
									<span className="transfer-rename">
										<input
											value={nextName}
											autoFocus
											aria-label={langtext("general.transfer_rename")}
											onChange={(event) => setNextName(event.target.value)}
											onKeyDown={(event) => {
												if (event.key === "Enter") {
													event.preventDefault();
													void rename(file.name);
												}
												if (event.key === "Escape") {
													setRenameFor("");
												}
											}}
										/>
										<button type="button" onClick={() => void rename(file.name)}>{langtext("general.edit_store")}</button>
									</span>
								) : (
									<>
										<a href={fileHref(file.name)}>{file.name}</a>
										{" "}
										<button type="button" className="icon-button" title={langtext("general.transfer_download")} onClick={() => download(file.name)}>
											<img src="/download.svg" alt={langtext("general.transfer_download")} height={20} />
										</button>
									</>
								)}
							</td>
							<td className="col-hints"><FileDuplicateMark warn={warns[file.name] || ""} /></td>
							<td>
								<textarea
									className="transfer-notes note-slip"
									rows={3}
									value={noteOf(file.name, file.note)}
									onChange={(event) => setNotes((current) => ({ ...current, [file.name]: event.target.value }))}
									onBlur={() => saveNote(file.name, file.note)}
								/>
							</td>
							<td className="col-size">{transferSize(file.size)}</td>
							<td>{file.created instanceof Date && !Number.isNaN(file.created.getTime()) ? formatJsDate(file.created) : ""}</td>
							<td className="col-metadata">
								<button type="button" className="icon-button" title="Document-Intelligence Details" aria-label="Document-Intelligence Details" onClick={() => showIntel(file.name, false)}>
									<IntelIcon tone={intelTone(file.metadata)} />
								</button>
								{file.intelStatus ? (
									<span className={`transfer-intel-status transfer-intel-${file.intelStatus}`} title={file.intelMessage || file.intelStatus}>
										{file.intelStatus === "running" ? <LoadingOutlined spin /> : null}
										{" "}
										{intelLabel(file.intelStatus, file.intelMessage)}
										{file.intelStatus === "done" && documentTypeLabel(file.intelDoctype) ? ` · ${documentTypeLabel(file.intelDoctype)}` : ""}
										{file.intelStatus === "done" && originLabel(file.intelOrigin) ? ` · ${originLabel(file.intelOrigin)}` : ""}
										{file.intelStatus === "done" && file.intelNumber ? ` · ${file.intelNumber}` : ""}
										{file.intelStatus === "done" && file.intelAccount ? ` · Konto ${file.intelAccount}` : ""}
									</span>
								) : null}
							</td>
							<td className="col-activity">
								<div className="transfer-actions">
								<a className="action-button" href={fileHref(file.name)}>{langtext("general.transfer_file")}</a>
								<a className="action-button" href={`/${lang}/${tenantId}/${yearId}/binders/attach?ref=${encodeURIComponent(file.name)}`}>{langtext("general.transfer_attach")}</a>
								<button type="button" onClick={() => {
									setRenameFor(file.name);
									setNextName(file.name);
									setMoveYearFor("");
								}}>{langtext("general.transfer_rename")}</button>
								<button type="button" onClick={() => {
									setMoveYearFor(file.name);
									setMoveYearTo(otherYears[0] ? String(otherYears[0]) : "");
									setRenameFor("");
								}}>In anderes Jahr verschieben</button>
								<button type="button" onClick={() => remove(file.name)}>Aus Ordner entfernen</button>
								{moveYearFor === file.name && (
									<span>
										{" "}
										<select value={moveYearTo} onChange={(event) => setMoveYearTo(event.target.value)}>
											<option value="">Jahr wählen…</option>
											{otherYears.map((year) => (
												<option key={year} value={year}>{year}</option>
											))}
										</select>
										<button type="button" disabled={!moveYearTo} onClick={() => { void moveToYear(file.name); }}>Verschieben</button>
										<button type="button" onClick={() => { setMoveYearFor(""); setMoveYearTo(""); }}>Abbrechen</button>
									</span>
								)}
								</div>
							</td>
						</tr>
					))}
				</tbody>
			</table>
			<WorkerBatchBar
				count={selectedIds.length}
				busy={batching}
				actions={[
					{
						label: "Dokumentenintelligenz aktivieren",
						title: "Stellt die ausgewählten Dateien in die Auftragsqueue. Der Scheduler liest sie nacheinander.",
						detail: `Wartend: ${waiting} · Gerade in Arbeit: ${running}`,
						onClick: () => { void refreshSelected(); },
					},
					{ label: "Aus Ordner entfernen", onClick: () => { void removeSelected(); } },
				]}
			/>
			<TableLegend>
				<p>Angehakte Zeilen werden blau umrandet hervorgehoben.</p>
			</TableLegend>
			<dialog ref={intelDialog} className="move-dialog transfer-intel-dialog" onClose={() => setIntelFor("")}>
				<div className="transfer-intel-head">
					<h2>Document-Intelligence Details</h2>
					<span className="transfer-intel-tools">
						<button type="button" className="icon-button" title={langtext("general.rest_copy")} aria-label={langtext("general.rest_copy")} disabled={!intelXml} onClick={() => copyIntel()}>
							<CopyOutlined />
						</button>
						<button type="button" className="icon-button" title="Schließen" aria-label="Schließen" onClick={() => intelDialog.current?.close()}>
							<CloseOutlined />
						</button>
					</span>
				</div>
				{intelError ? <p>{intelError}</p> : null}
				{intelXml ? <IntelMetaPanel metadata={intelXml} showRaw /> : null}
				{intelBusy ? <p className="transfer-intel-loading"><LoadingOutlined spin /> Metadaten werden geladen …</p> : null}
				<div className="move-dialog-actions">
					<button type="button" disabled={intelBusy || !intelFor} onClick={() => showIntel(intelFor, true)}>Aktualisieren</button>
					<button type="button" onClick={() => intelDialog.current?.close()}>Schließen</button>
				</div>
			</dialog>
		</Fragment>
	);
});


export default TransferOverview;