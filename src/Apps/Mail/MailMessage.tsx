import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../../lib/api";
import { rootStore } from "../../Stores/Root.Store";
import { useLangtext } from "../../lib/common";
import FilePreview from "../../Components/Process/FilePreview";
import { attachmentBytes, attachmentName, formatByteSize, isAuthFailure, legacyMailUrl, mailActionError, mailError, mailFolders, mailMessages, messageAttachments, messageBody, messageFlags, messageFrom, messageRecipients, messageServers, messageStatus, messageSubject, messageWhen, parseMailXml } from "./mailXml";
import { reportError, reportFailure } from "../../lib/statusMessage";

const MailMessage: React.FC = () => {
	const langtext = useLangtext();
	const navigate = useNavigate();
	const { tenantId, yearId, lang, messageId } = useParams();
	const [search] = useSearchParams();
	const folder = search.get("folder") || "INBOX";
	const [mail, setMail] = useState<Element | null>(null);
	const [message, setMessage] = useState("");
	const [attachmentError, setAttachmentError] = useState(search.get("attachments") === "error");
	const [filing, setFiling] = useState<Record<number, string>>({});
	const [sizes, setSizes] = useState<Record<number, number>>({});
	const [folders, setFolders] = useState<string[]>([]);
	const [target, setTarget] = useState("");
	const [moveError, setMoveError] = useState("");
	const moveDialog = useRef<HTMLDialogElement>(null);
	const [busy, setBusy] = useState(false);
	const [reloadKey, setReloadKey] = useState(0);

	useEffect(() => {
		if (!tenantId) {
			return;
		}
		api.getText(`/xml/tenants/${tenantId}/emails/folders`, true)
			.then((xml) => setFolders(mailFolders(parseMailXml(xml))))
			.catch(() => setFolders([]));
	}, [tenantId]);

	useEffect(() => {
		if (!tenantId || !messageId) {
			return;
		}
		const dispositionProblem = (text: string) => /nullpointer|content-disposition/i.test(text);
		setAttachmentError(search.get("attachments") === "error");
		const query = `?folder=${encodeURIComponent(folder)}`;
		const loadXml = yearId && folder === "INBOX"
			? api.getText(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}${query}`, true).catch((error) => {
				if (!isAuthFailure(error)) {
					throw error;
				}
				return api.getText(legacyMailUrl(tenantId, yearId, `${encodeURIComponent(messageId)}/index.xml`));
			})
			: api.getText(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}${query}`);
		loadXml
			.then((xml) => {
				rootStore.uiStore.setLastMessage("");
				const doc = parseMailXml(xml);
				if (doc.getElementsByTagName("parsererror").length > 0) {
					const text = "Die E-Mail konnte nicht gelesen werden.";
					reportError(text);
					setMessage(text);
					setMail(null);
					return;
				}
				const found = mailMessages(doc)[0] || null;
				const fachlich = found ? "" : mailError(doc) || "Die E-Mail wurde nicht gefunden.";
				if (dispositionProblem(fachlich) || found?.getAttribute("attachments") === "error") {
					reportError(`Nachricht ${messageId}: Anhang ohne Content-Disposition.`);
					setAttachmentError(true);
					setMail(found);
					setMessage("");
					return;
				}
				setMail(found);
				if (fachlich) {
					reportError(fachlich);
				}
				setMessage(fachlich);
			})
			.catch((error) => {
				const text = error instanceof Error ? error.message : String(error);
				if (dispositionProblem(text)) {
					reportError(`Nachricht ${messageId}: Anhang ohne Content-Disposition.`);
					setAttachmentError(true);
					setMail(null);
					setMessage("");
					return;
				}
				setMessage(reportFailure(error));
			});
	}, [tenantId, yearId, messageId, folder, reloadKey]);

	const attachmentsBroken = attachmentError || mail?.getAttribute("attachments") === "error";
	const attachments = mail && !attachmentsBroken ? messageAttachments(mail) : [];
	const flags = mail ? messageFlags(mail) : [];
	const attachmentUrl = (index: number) => `/tenants/${tenantId}/emails/${encodeURIComponent(messageId || "")}/attachments/${index + 1}?folder=${encodeURIComponent(folder)}`;
	const legacyAttachmentUrl = (index: number, name: string) => {
		if (!tenantId || !yearId || !messageId) {
			return "";
		}
		const extension = (name.match(/\.(pdf|png|jpe?g|gif|tiff?)$/i) || [".pdf"])[0].toLowerCase();
		const stem = name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]/g, "") || "datei";
		return legacyMailUrl(tenantId, yearId, `${encodeURIComponent(messageId)}/attachment/${index + 1}/${stem}${extension}`);
	};
	const canPreview = (name: string, mime: string) => /\.(pdf|png|gif|jpe?g|tiff?)$/i.test(name) || /pdf|image\//i.test(mime);

	const download = async (index: number, name: string) => {
		try {
			const blob = await api.getBlob(attachmentUrl(index)).catch(() => api.getBlob(legacyAttachmentUrl(index, name)));
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = name;
			link.click();
			URL.revokeObjectURL(url);
		} catch (error) {
			setMessage(reportFailure(error));
		}
	};

	const noticeFrom = (xml: string) => {
		const doc = parseMailXml(xml);
		const error = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "error")?.textContent?.replace(/\s+/g, " ").trim();
		if (error) {
			return error;
		}
		const stored = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "transfer");
		const documentName = stored?.getAttribute("document");
		return documentName ? `Im Transfer-Ordner abgelegt: ${documentName}` : "Im Transfer-Ordner abgelegt.";
	};

	const transferAttachment = async (index: number): Promise<string> => {
		if (!tenantId || !yearId || !messageId) {
			throw new Error("Tenant/Jahr/Nachricht fehlen.");
		}
		const path = `/xml/tenants/${tenantId}/years/${yearId}/mail/${encodeURIComponent(messageId)}/attachment/${index + 1}/transfer`;
		try {
			const xml = await api.postEmpty(path);
			const doc = parseMailXml(xml);
			const error = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "error")?.textContent?.replace(/\s+/g, " ").trim();
			if (error) {
				throw new Error(error);
			}
			const stored = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "transfer");
			return stored?.getAttribute("document") || "";
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			if (!/\b(404|405)\b/.test(text)) {
				throw error instanceof Error ? error : new Error(text);
			}
			const legacy = await api.getText(legacyMailUrl(tenantId, yearId, `${encodeURIComponent(messageId)}/attachment/${index + 1}/transfer.html`));
			const doc = parseMailXml(legacy);
			const stored = Array.from(doc.getElementsByTagName("*")).find((node) => node.localName === "transfer");
			return stored?.getAttribute("document") || "";
		}
	};

	const storeInTransfer = async (index: number) => {
		setFiling((current) => ({ ...current, [index]: "Wird abgelegt …" }));
		try {
			const documentName = await transferAttachment(index);
			setFiling((current) => ({ ...current, [index]: documentName ? `Im Transfer-Ordner abgelegt: ${documentName}` : "Im Transfer-Ordner abgelegt." }));
		} catch (error) {
			const detail = reportFailure(error);
			setFiling((current) => ({ ...current, [index]: detail }));
		}
	};

	const verbuchen = async (index: number) => {
		setFiling((current) => ({ ...current, [index]: "Wird verbucht …" }));
		try {
			const documentName = await transferAttachment(index);
			if (!documentName) {
				const text = "Transfer ohne Dateiname.";
				reportError(text);
				setFiling((current) => ({ ...current, [index]: text }));
				return;
			}
			setFiling((current) => ({ ...current, [index]: `Document Intelligence: ${documentName}` }));
			navigate(`/${lang}/${tenantId}/${yearId}/binders/enter?ref=${encodeURIComponent(documentName)}`);
		} catch (error) {
			const detail = reportFailure(error);
			setFiling((current) => ({ ...current, [index]: detail }));
		}
	};

	const setFlag = async (name: "seen" | "flagged" | "erledigt", value: boolean) => {
		if (!tenantId || !messageId) {
			return;
		}
		setBusy(true);
		setMessage("");
		try {
			const query = new URLSearchParams({ folder, [name]: String(value) });
			const problem = mailActionError(await api.putEmpty(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}?${query}`));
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
			setBusy(false);
		}
	};

	const openMove = () => {
		setTarget("");
		setMoveError("");
		moveDialog.current?.showModal();
	};

	const moveMessage = async () => {
		const destination = target;
		if (!tenantId || !messageId || !destination || destination === folder) {
			setMoveError(destination === folder ? "Quell- und Zielordner sind identisch." : "Zuerst einen Zielordner wählen.");
			return;
		}
		moveDialog.current?.close();
		setBusy(true);
		setMessage("");
		try {
			const query = new URLSearchParams({ folder, to: destination });
			const problem = mailActionError(await api.postEmpty(`/xml/tenants/${tenantId}/emails/${encodeURIComponent(messageId)}/move?${query}`));
			if (problem) {
				reportError(problem);
				setMessage(problem);
				return;
			}
			rootStore.uiStore.setLastMessage("");
			const back = new URLSearchParams();
			if (folder !== "INBOX") {
				back.set("folder", folder);
			}
			navigate(`/${lang}/${tenantId}/${yearId}/mail${back.toString() ? `?${back}` : ""}`);
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const servers = mail ? messageServers(mail) : [];

	return (
		<div>
			{!mail && <h1>{langtext("general.section_mail")}</h1>}
			{message && <p>{message}</p>}
			{!mail && attachmentsBroken ? (
				<div>
					<label>Nachricht:</label>
					<pre className="mail-body">Kein Text</pre>
					<div>
						<label>Anhänge:</label>
						<p className="mail-attach-error">ERROR</p>
					</div>
				</div>
			) : null}
			{mail && (
				<>
					<div className="mail-header">
						<h1>{messageSubject(mail)}</h1>
						<div><label>Empfangen: </label>{messageWhen(mail, "received")}</div>
						<div><label>Gesendet: </label>{messageWhen(mail, "sent")}</div>
						<div><label>Absender: </label>{messageFrom(mail)}</div>
						<div><label>Empfänger: </label>{messageRecipients(mail)}</div>
						<div><label>Ordner: </label>{folder}</div>
						<div><label>Status: </label>{messageStatus(mail)}</div>
						<div className="mail-actions">
							<button type="button" disabled={busy} onClick={() => setFlag("seen", !flags.includes("seen"))}>{flags.includes("seen") ? "ungelesen" : "gelesen"}</button>
							<button type="button" disabled={busy} onClick={() => setFlag("flagged", !flags.includes("flagged"))}>{flags.includes("flagged") ? "unmarkiert" : "markiert"}</button>
							<button type="button" disabled={busy} onClick={() => setFlag("erledigt", !flags.includes("erledigt"))}>{flags.includes("erledigt") ? "kein Flag" : "erledigt"}</button>
							<button type="button" disabled={busy} onClick={openMove}>Verschieben nach…</button>
						</div>
						{servers.length > 0 ? <div><label>Server: </label>{servers.join(", ")}</div> : null}
					</div>
					<div>
						<label>Nachricht:</label>
						<pre className="mail-body">{messageBody(mail).trim() || "Kein Text"}</pre>
					</div>
					<div>
						<label>Anhänge:</label>
						{attachmentsBroken ? <p className="mail-attach-error">ERROR</p> : attachments.length === 0 ? <p>Nicht vorhanden</p> : (
							<>
								<table className="mail-attachments">
									<thead>
										<tr>
											<th>Dateiname</th>
											<th>Größe</th>
											<th className="col-activity">Aktivität</th>
										</tr>
									</thead>
									<tbody>
										{attachments.map((attachment, index) => {
											const name = attachmentName(attachment, index);
											const bytes = sizes[index] ?? attachmentBytes(attachment);
											const filingRef = `/${tenantId}/${yearId}/mail/${messageId}/attachment/${index + 1}/${name}`;
											return (
												<tr key={`${name}-${index}`}>
													<td>{name}</td>
													<td>{bytes !== null ? formatByteSize(bytes) : ""}</td>
													<td className="col-activity">
														<div className="mail-actions">
															<a className="action-button" href={`/${lang}/${tenantId}/${yearId}/binders/enter?ref=${encodeURIComponent(filingRef)}`}>Abheften</a>
															<button type="button" onClick={() => verbuchen(index)}>Verbuchen</button>
															<button type="button" onClick={() => storeInTransfer(index)}>Im Transfer-Ordner ablegen</button>
														</div>
														{filing[index] ? <p>{filing[index]}</p> : null}
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
								{attachments.map((attachment, index) => {
									const name = attachmentName(attachment, index);
									const mime = attachment.getAttribute("mime-type") || "";
									if (!canPreview(name, mime)) {
										return null;
									}
									return (
										<section className="mail-attachment" key={`preview-${name}-${index}`}>
											<p className="mail-attachment-line">
												<span>{name}</span>
												<button type="button" className="icon-button" aria-label="Herunterladen" title="Herunterladen" onClick={() => download(index, name)}>
													<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
														<path d="M8 1.5v8M4.5 6.5 8 10l3.5-3.5M3 13.5h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
													</svg>
												</button>
											</p>
											<FilePreview name={name} url={attachmentUrl(index)} fallbackUrl={legacyAttachmentUrl(index, name)} minHeight="24rem" quiet onSize={(bytes) => setSizes((current) => current[index] === bytes ? current : { ...current, [index]: bytes })} />
										</section>
									);
								})}
							</>
						)}
					</div>
				</>
			)}
			<dialog ref={moveDialog} className="move-dialog">
				<form onSubmit={(event) => { event.preventDefault(); void moveMessage(); }}>
					<h2>Verschieben nach…</h2>
					{moveError ? <p>{moveError}</p> : null}
					<label>
						Ordner
						<select value={target} onChange={(event) => setTarget(event.target.value)}>
							<option value="">Ordner…</option>
							{folders.filter((name) => name !== folder).map((name) => <option key={name} value={name}>{name}</option>)}
						</select>
					</label>
					<div className="move-dialog-actions">
						<button type="submit" disabled={busy}>Verschieben</button>
						<button type="button" onClick={() => moveDialog.current?.close()}>Abbrechen</button>
					</div>
				</form>
			</dialog>
		</div>
	);
};

export default MailMessage;
