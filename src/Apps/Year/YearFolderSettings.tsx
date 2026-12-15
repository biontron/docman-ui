import React, { useContext, useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { reportFailure } from "../../lib/statusMessage";

const FOLDER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

type ArchiveFile = {
	name: string;
	folder: string;
	size: number;
	created: string;
	intelStatus: string;
};

function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) {
		return "0 kB";
	}
	const kb = bytes / 1000;
	if (kb < 1000) {
		return `${kb.toLocaleString("de-DE", { maximumFractionDigits: 1 })} kB`;
	}
	return `${(kb / 1000).toLocaleString("de-DE", { maximumFractionDigits: 2 })} MB`;
}

function parseArchiveFiles(xml: string): ArchiveFile[] {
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

const YearFolderSettings: React.FC = observer(() => {
	const rootStore = useContext(RootStoreContext);
	const { formatStamp } = useTenantDisplay();
	const { tenantId, yearId } = useParams();
	const [newName, setNewName] = useState("");
	const [renaming, setRenaming] = useState<string | null>(null);
	const [renameValue, setRenameValue] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [openFolder, setOpenFolder] = useState<string | null>(null);
	const [files, setFiles] = useState<ArchiveFile[]>([]);
	const [filesLoading, setFilesLoading] = useState(false);
	const [renameFileFor, setRenameFileFor] = useState("");
	const [renameFileValue, setRenameFileValue] = useState("");

	useEffect(() => {
		if (!tenantId || !yearId || !rootStore) {
			return;
		}
		void rootStore.binderListStore.load(tenantId, Number(yearId));
	}, [rootStore, tenantId, yearId]);

	if (!tenantId || !yearId) {
		return <div>Jahr fehlt.</div>;
	}

	const archives = Array.from(rootStore!.binderListStore.binders.values())
		.filter((binder) => binder.type === "ARCHIVE")
		.sort((a, b) => a.name.localeCompare(b.name, "de"));

	const reload = async () => {
		await rootStore!.binderListStore.load(tenantId, Number(yearId));
	};

	const loadFiles = async (folder: string) => {
		setFilesLoading(true);
		try {
			const xml = await api.getText(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(folder)}/files`,
			);
			setFiles(parseArchiveFiles(xml));
		} catch (error) {
			setFiles([]);
			setNotice(reportFailure(error));
		} finally {
			setFilesLoading(false);
		}
	};

	const toggleFolder = async (folder: string) => {
		if (openFolder === folder) {
			setOpenFolder(null);
			setFiles([]);
			return;
		}
		setOpenFolder(folder);
		setNotice("");
		await loadFiles(folder);
	};

	const addFolder = async () => {
		const name = newName.trim();
		if (!FOLDER_NAME.test(name) || name === "transfer" || /^[0-9]{4}$/.test(name)) {
			setNotice(`Ungültiger Ordnername: ${name || "(leer)"}`);
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postRawXml(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders`,
				`<Binder name="${name}" type="ARCHIVE"/>`,
			);
			setNewName("");
			await reload();
			setNotice("Ordner angelegt.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const renameFolder = async (from: string) => {
		const to = renameValue.trim();
		if (!FOLDER_NAME.test(to) || to === "transfer" || /^[0-9]{4}$/.test(to)) {
			setNotice(`Ungültiger Ordnername: ${to || "(leer)"}`);
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.putRawXml(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(from)}?name=${encodeURIComponent(to)}`,
				`<Binder name="${to}" type="ARCHIVE"/>`,
			);
			setRenaming(null);
			setRenameValue("");
			if (openFolder === from) {
				setOpenFolder(to);
			}
			await reload();
			if (openFolder === from || openFolder === to) {
				await loadFiles(to);
			}
			setNotice("Ordner umbenannt.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const deleteFolder = async (name: string) => {
		if (!window.confirm(`Ordner „${name}“ wirklich löschen? (nur wenn leer)`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.deleteRaw(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(name)}`,
			);
			if (openFolder === name) {
				setOpenFolder(null);
				setFiles([]);
			}
			await reload();
			setNotice("Ordner gelöscht.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const filesBase = (folder: string) =>
		`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(folder)}/files`;

	const moveFile = async (folder: string, fileName: string) => {
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(`${filesBase(folder)}/${encodeURIComponent(fileName)}/transfer`);
			await Promise.all([loadFiles(folder), reload()]);
			setNotice(`„${fileName}“ nach Transfer verschoben.`);
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const renameFile = async (folder: string, fileName: string) => {
		const next = renameFileValue.trim();
		if (!next || next === fileName) {
			setRenameFileFor("");
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(`${filesBase(folder)}/${encodeURIComponent(fileName)}/rename?name=${encodeURIComponent(next)}`);
			setRenameFileFor("");
			setRenameFileValue("");
			await Promise.all([loadFiles(folder), reload()]);
			setNotice(`„${fileName}“ umbenannt in „${next}“.`);
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const trashFile = async (folder: string, fileName: string) => {
		if (!window.confirm(`„${fileName}“ in den Papierkorb verschieben?`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(`${filesBase(folder)}/${encodeURIComponent(fileName)}/trash`);
			await Promise.all([loadFiles(folder), reload()]);
			setNotice(`„${fileName}“ in den Papierkorb verschoben.`);
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const openFile = async (folder: string, fileName: string) => {
		try {
			const blob = await api.getBlob(`${filesBase(folder)}/${encodeURIComponent(fileName)}`);
			const url = URL.createObjectURL(blob);
			window.open(url, "_blank", "noopener,noreferrer");
			window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch (error) {
			setNotice(reportFailure(error));
		}
	};

	const moveAll = async (folder: string) => {
		if (!window.confirm(`Alle Dateien aus „${folder}“ nach Transfer verschieben? Zugehörige .dm.xml werden gelöscht.`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/binders/${encodeURIComponent(folder)}/move-to-transfer`,
			);
			await Promise.all([loadFiles(folder), reload()]);
			setNotice(`Alle Dateien aus „${folder}“ nach Transfer verschoben.`);
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	return (
		<section className="tenant-display year-folder-settings">
			<h2>Ordnerverwaltung</h2>
			<p className="tenant-display-note">
				Archivordner des Jahres (früher Company-Paper-Files). Löschen geht nur bei leerem Ordner.
				Dateien werden auch ohne Sidecar angezeigt und können umbenannt, in den Papierkorb oder nach Transfer verschoben werden.
			</p>
			{rootStore!.binderListStore.isLoading && archives.length === 0 ? (
				<p className="tenant-display-note">Ordner werden geladen.</p>
			) : null}
			<table className="folder-admin-table">
				<thead>
					<tr>
						<th>Name</th>
						<th>Dateien</th>
						<th>Größe</th>
						<th>Status</th>
						<th>Aktionen</th>
					</tr>
				</thead>
				<tbody>
					{archives.map((binder) => (
						<React.Fragment key={binder.name}>
							<tr>
								<td>
									{renaming === binder.name ? (
										<input
											value={renameValue}
											disabled={busy}
											autoFocus
											onChange={(event) => setRenameValue(event.target.value)}
											onKeyDown={(event) => {
												if (event.key === "Enter") {
													void renameFolder(binder.name);
												}
											}}
										/>
									) : (
										<button
											type="button"
											className="folder-admin-name"
											disabled={busy}
											onClick={() => { void toggleFolder(binder.name); }}
										>
											{openFolder === binder.name ? "▼ " : "▶ "}
											{binder.name}
										</button>
									)}
								</td>
								<td>{binder.files}</td>
								<td>{formatBytes(binder.size)}</td>
								<td>{binder.empty ? "leer" : (binder.files > 0 ? `${binder.files} Datei(en)` : "nicht leer")}</td>
								<td className="folder-admin-actions">
									{renaming === binder.name ? (
										<>
											<button type="button" disabled={busy} onClick={() => { void renameFolder(binder.name); }}>Übernehmen</button>
											<button type="button" disabled={busy} onClick={() => { setRenaming(null); setRenameValue(""); }}>Abbrechen</button>
										</>
									) : (
										<>
											<button type="button" disabled={busy} onClick={() => { setRenaming(binder.name); setRenameValue(binder.name); }}>Umbenennen</button>
											<button type="button" disabled={busy || binder.files === 0} onClick={() => { void moveAll(binder.name); }}>Alles → Transfer</button>
											<button type="button" disabled={busy || !binder.empty} onClick={() => { void deleteFolder(binder.name); }}>Löschen</button>
										</>
									)}
								</td>
							</tr>
							{openFolder === binder.name ? (
								<tr className="folder-admin-files-row">
									<td colSpan={5}>
										{filesLoading ? (
											<p className="tenant-display-note">Dateien werden geladen.</p>
										) : files.length === 0 ? (
											<p className="tenant-display-note">Keine Dateien in diesem Ordner.</p>
										) : (
											<table className="folder-admin-files">
												<thead>
													<tr>
														<th>Datei</th>
														<th>Intelligence</th>
														<th>Unterordner</th>
														<th>Größe</th>
														<th>Erstellt</th>
														<th>Aktion</th>
													</tr>
												</thead>
												<tbody>
													{files.map((file) => (
														<tr key={`${file.folder}/${file.name}`}>
															<td>
																<button
																	type="button"
																	className="linkish"
																	disabled={busy}
																	onClick={() => { void openFile(binder.name, file.name); }}
																>
																	{file.name}
																</button>
															</td>
															<td>{file.intelStatus || "—"}</td>
															<td>{file.folder || "—"}</td>
															<td>{formatBytes(file.size)}</td>
															<td>{file.created ? formatStamp(file.created) : "—"}</td>
															<td>
																<button
																	type="button"
																	disabled={busy}
																	onClick={() => {
																		setRenameFileFor(file.name);
																		setRenameFileValue(file.name);
																	}}
																>
																	Umbenennen
																</button>
																{" "}
																<button
																	type="button"
																	disabled={busy}
																	onClick={() => { void trashFile(binder.name, file.name); }}
																>
																	Papierkorb
																</button>
																{" "}
																<button
																	type="button"
																	disabled={busy}
																	onClick={() => { void moveFile(binder.name, file.name); }}
																>
																	→ Transfer
																</button>
																{renameFileFor === file.name ? (
																	<span>
																		{" "}
																		<input
																			value={renameFileValue}
																			disabled={busy}
																			onChange={(event) => setRenameFileValue(event.target.value)}
																			onKeyDown={(event) => {
																				if (event.key === "Enter") {
																					void renameFile(binder.name, file.name);
																				}
																			}}
																		/>
																		<button type="button" disabled={busy} onClick={() => { void renameFile(binder.name, file.name); }}>Speichern</button>
																		<button type="button" disabled={busy} onClick={() => { setRenameFileFor(""); setRenameFileValue(""); }}>Abbrechen</button>
																	</span>
																) : null}
															</td>
														</tr>
													))}
												</tbody>
											</table>
										)}
									</td>
								</tr>
							) : null}
						</React.Fragment>
					))}
					{archives.length === 0 && !rootStore!.binderListStore.isLoading ? (
						<tr>
							<td colSpan={5}>Keine Archivordner vorhanden.</td>
						</tr>
					) : null}
				</tbody>
			</table>
			<div className="folder-admin-add">
				<label>
					Neuer Ordner
					<input
						value={newName}
						disabled={busy}
						placeholder="z.B. Vertraege"
						onChange={(event) => setNewName(event.target.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") {
								void addFolder();
							}
						}}
					/>
				</label>
				<button type="button" disabled={busy || !newName.trim()} onClick={() => { void addFolder(); }}>Hinzufügen</button>
			</div>
			{notice ? <p className="tenant-display-note">{notice}</p> : null}
		</section>
	);
});

export default YearFolderSettings;
