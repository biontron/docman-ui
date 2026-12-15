import React, { useEffect, useRef, useState } from "react";
import { LoadingOutlined } from "@ant-design/icons";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { prettyBody } from "../../lib/prettyXml";

type FileRow = {
	name: string;
	size: string;
	created: string;
	intelStatus: string;
	intelMessage: string;
	intelDoctype: string;
	intelNumber: string;
	metadata: string;
};

function readFiles(xml: string): FileRow[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("File"))
		.map((file) => {
			const intel = Array.from(file.children).find((node) => node.localName === "Intelligence");
			const full = Array.from(file.children).find((node) => node.localName === "DocmanIntelligence");
			return {
				name: file.getAttribute("name") || "",
				size: file.getAttribute("size") || "",
				created: file.getAttribute("created") || "",
				intelStatus: intel?.getAttribute("status") || "",
				intelMessage: intel?.getAttribute("message") || "",
				intelDoctype: intel?.getAttribute("doctype") || "",
				intelNumber: intel?.getAttribute("number") || "",
				metadata: full ? new XMLSerializer().serializeToString(full) : "",
			};
		})
		.filter((file) => file.name && !file.name.startsWith("__") && file.name !== ".keep" && !file.name.endsWith(".dm.xml"));
}

const CompanyPaperOverview: React.FC = () => {
	const { formatStamp } = useTenantDisplay();
	const { tenantId, folderId } = useParams();
	const [rows, setRows] = useState<FileRow[]>([]);
	const [message, setMessage] = useState("");
	const [opening, setOpening] = useState("");
	const [renameFor, setRenameFor] = useState("");
	const [nextName, setNextName] = useState("");
	const [intelFor, setIntelFor] = useState("");
	const [intelXml, setIntelXml] = useState("");
	const [intelError, setIntelError] = useState("");
	const intelDialog = useRef<HTMLDialogElement>(null);

	const base = tenantId && folderId
		? `/xml/tenants/${encodeURIComponent(tenantId)}/papers/${encodeURIComponent(folderId)}`
		: "";

	const reload = async () => {
		if (!base) {
			return;
		}
		setMessage("");
		const xml = await api.getText(base);
		setRows(readFiles(xml));
	};

	useEffect(() => {
		if (!base) {
			return;
		}
		reload().catch((error: Error) => setMessage(error.message));
	}, [base]);

	const upload = async (list: FileList | null) => {
		if (!list || list.length === 0 || !base) {
			return;
		}
		const body = new FormData();
		Array.from(list).forEach((file) => body.append("files[]", file));
		await api.postMultipart(base, body);
		await reload();
	};

	const openFile = async (name: string) => {
		if (!base || opening) {
			return;
		}
		setOpening(name);
		try {
			const blob = await api.getBlob(`${base}/${encodeURIComponent(name)}`);
			const url = URL.createObjectURL(blob);
			window.open(url, "_blank", "noopener,noreferrer");
			window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "Datei konnte nicht geöffnet werden.");
		} finally {
			setOpening("");
		}
	};

	const download = async (name: string) => {
		if (!base) {
			return;
		}
		const blob = await api.getBlob(`${base}/${encodeURIComponent(name)}`);
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = name;
		link.click();
		URL.revokeObjectURL(url);
	};

	const rename = async (name: string) => {
		if (!base) {
			return;
		}
		await api.postEmpty(`${base}/${encodeURIComponent(name)}/rename?name=${encodeURIComponent(nextName)}`);
		setRenameFor("");
		await reload();
	};

	const remove = async (name: string) => {
		if (!base || !window.confirm(`„${name}“ in den Papierkorb (trash) verschieben?`)) {
			return;
		}
		await api.postEmpty(`${base}/${encodeURIComponent(name)}/trash`);
		await reload();
	};

	const showIntel = async (name: string, refresh: boolean) => {
		if (!base) {
			return;
		}
		setIntelFor(name);
		setIntelError("");
		intelDialog.current?.showModal();
		const row = rows.find((file) => file.name === name);
		if (!refresh) {
			setIntelXml(row?.metadata ? prettyBody(row.metadata) : "");
			if (!row?.metadata) {
				setIntelError("Keine Metadaten.");
			}
			return;
		}
		try {
			await api.postEmpty(`${base}/${encodeURIComponent(name)}/intelligence`);
			await reload();
			const xml = await api.getText(`${base}/${encodeURIComponent(name)}/intelligence`);
			setIntelXml(prettyBody(xml));
			setIntelError(xml.includes("<error") ? "Keine Metadaten." : "");
		} catch (error) {
			setIntelError(error instanceof Error ? error.message : String(error));
		}
	};

	return (
		<div>
			{folderId ? <h2>{folderId}</h2> : null}
			{message ? <p>{message}</p> : null}
			<p>
				<input
					type="file"
					multiple
					accept=".pdf,.tif,.tiff,.png,.gif,.jpg,.jpeg,.txt,.csv,.xml"
					onChange={(event) => {
						void upload(event.target.files);
						event.target.value = "";
					}}
				/>
			</p>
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
					{rows.map((file, index) => (
						<tr key={file.name} className={index % 2 === 0 ? "even" : "odd"}>
							<td>{index + 1}</td>
							<td>
								<button
									type="button"
									className="linkish"
									disabled={Boolean(opening)}
									onClick={() => void openFile(file.name)}
								>
									{file.name}
								</button>
							</td>
							<td>
								<button type="button" className="icon-button" title="Document-Intelligence" onClick={() => void showIntel(file.name, false)}>
									i
								</button>
								{file.intelStatus ? (
									<span title={file.intelMessage || file.intelStatus}>
										{file.intelStatus === "running" ? <LoadingOutlined spin /> : null}
										{" "}
										{file.intelStatus}
										{file.intelDoctype ? ` · ${file.intelDoctype}` : ""}
										{file.intelNumber ? ` · ${file.intelNumber}` : ""}
									</span>
								) : null}
							</td>
							<td>{Number(file.size).toLocaleString("de-DE")}</td>
							<td>{formatStamp(file.created)}</td>
							<td>
								<button type="button" onClick={() => void download(file.name)}>Download</button>
								{" "}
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
								<button type="button" onClick={() => void remove(file.name)}>In Papierkorb</button>
								{renameFor === file.name ? (
									<span>
										{" "}
										<input value={nextName} onChange={(event) => setNextName(event.target.value)} />
										<button type="button" onClick={() => void rename(file.name)}>Speichern</button>
									</span>
								) : null}
							</td>
						</tr>
					))}
				</tbody>
			</table>
			{rows.length === 0 && !message ? <p>Keine Dateien in diesem Ordner.</p> : null}
			<dialog ref={intelDialog} className="move-dialog transfer-intel-dialog" onClose={() => setIntelFor("")}>
				<h3>Document-Intelligence{intelFor ? `: ${intelFor}` : ""}</h3>
				{intelError ? <p>{intelError}</p> : null}
				<pre>{intelXml}</pre>
				<div className="move-dialog-actions">
					<button type="button" onClick={() => void showIntel(intelFor, true)}>Neu lesen</button>
					<button type="button" onClick={() => intelDialog.current?.close()}>Schließen</button>
				</div>
			</dialog>
		</div>
	);
};

export default CompanyPaperOverview;
