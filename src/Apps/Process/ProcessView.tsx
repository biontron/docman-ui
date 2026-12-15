import React, { useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { observer } from "mobx-react";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import api from "../../lib/api";
import { FormSchema, loadFormSchema } from "../../forms/loadFormSchema";
import SchemaEditor, { missingRequired } from "../../Components/Schema/SchemaEditor";
import { accountKtoById, choicesFromAccounts, creditorByIban } from "../../lib/accountChoices";
import { clearBinderDocuments, loadProcessXml } from "../../lib/binderDocuments";
import config from "../../lib/config";
import { applyFilingDate, bindTransferFiles, buildBankBalancingProcess, buildDocumentProcess, buildInvoiceInProcess, buildReminderProcess, buildSepaTransferProcess, conformProcess, syncInvoiceDerived, syncProcessName } from "../../lib/processTemplate";
import { applyBankMovement, bankingPdfRequestPath, parseBankDocumentRef } from "../../lib/bankProcess";
import { transferIntelligenceXml } from "../../lib/refreshIntelligence";
import { applyInvoiceSuggestions, attachIntelligenceToFile, formSuggestionsFromIntel, intelligenceFromFile, IntelApplyTarget, isInvoiceDocumentType, recognizeFile, suggestionsFromSidecar, taxMismatchWarning } from "../../lib/documentIntelligence";
import { IntelMetaPanel } from "../../Components/Process/IntelMeta";
import { TaskContent, addableTasks, appendTask, applyBookingTemplate, ensureCommodity, missingBookingTax, missingFileType, missingTaskFields, taskFiles, taskTitle } from "./processModules";
import Dateianzeige from "../../Components/Process/Dateianzeige";
import { FileDuplicateMark, binderWarn, useFiledCopies } from "../../Components/Process/FileDuplicateMark";
import { filedMatch } from "../../lib/filedCopies";
import { useLangtext } from "../../lib/common";
import { writePath } from "../../lib/xmlPath";

function documentPreviewUrl(file: { place: "transfer" | "ablage"; transferName: string; src: string }, tenantId: string, yearId: string): string {
	if (file.place === "transfer" && file.transferName) {
		return `/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(file.transferName)}`;
	}
	const bank = parseBankDocumentRef(file.src);
	if (bank) {
		return bankingPdfRequestPath(bank.src);
	}
	if (file.src.startsWith("/api/xml/") || file.src.startsWith("/xml/")) {
		return bankingPdfRequestPath(file.src);
	}
	if (!file.src.startsWith("/")) {
		return "";
	}
	const root = config.apiRoot.replace(/\/api\/?$/, "").replace(/^https:\/(?!\/)/, "https://");
	return `${root}/app${file.src}`;
}

const ProcessView: React.FC = observer(() => {
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();
	const location = useLocation();
	const { lang, tenantId, yearId, binderId, processId } = useParams();
	const [search] = useSearchParams();
	const [processSchema, setProcessSchema] = useState<FormSchema | null>(null);
	const [invoiceSchema, setInvoiceSchema] = useState<FormSchema | null>(null);
	const [doc, setDoc] = useState<Document | null>(null);
	const [version, setVersion] = useState(0);
	const [message, setMessage] = useState("");
	const [saveMessage, setSaveMessage] = useState("");
	const [saveOk, setSaveOk] = useState(false);
	const saveNoticeRef = useRef<HTMLParagraphElement>(null);
	const [suggestions, setSuggestions] = useState<{ process: Record<string, string>; invoice: Record<string, string>; tax: string }>({ process: {}, invoice: {}, tax: "" });
	const [nextTask, setNextTask] = useState(addableTasks[0].type);
	const [selectedTaskId, setSelectedTaskId] = useState("");
	const filedCopies = useFiledCopies(tenantId, yearId);

	useEffect(() => {
		if (!tenantId || !yearId) {
			return;
		}
		let cancelled = false;
		const load = async () => {
			const [processForm, invoiceForm] = await Promise.all([
				loadFormSchema("Process"),
				loadFormSchema("InvoiceIn"),
			]);
			let xml: string;
			if (processId && binderId) {
				xml = await loadProcessXml(tenantId, yearId, binderId, processId);
			} else {
				const fileName = search.get("ref") || "beleg.pdf";
				const taskKind = search.get("task") || "InvoiceIn";
				const bankRef = parseBankDocumentRef(fileName);
				xml = taskKind === "SepaTransfer"
					? buildSepaTransferProcess(search.get("ref") || "", tenantId, yearId)
					: taskKind === "BankBalancing"
						? buildBankBalancingProcess(tenantId, yearId)
						: taskKind === "Reminder"
							? buildReminderProcess(search.get("text") || "", search.get("when") || "", tenantId, yearId)
							: taskKind === "Document"
								? buildDocumentProcess(fileName, search.get("type") || "undefined", search.get("binder") || "", tenantId, yearId)
								: buildInvoiceInProcess(fileName, search.get("type") === "STORNO", tenantId, yearId);
				const prepared = new DOMParser().parseFromString(xml, "application/xml");
				if (taskKind !== "SepaTransfer" && taskKind !== "BankBalancing") {
					const kurz = (prepared.documentElement.getAttribute("name") || "").toLowerCase();
					const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
					const known = Array.from(rootStore!.accountListStore.accounts.values()).find((account) =>
						account.classes.split(/\s+/).includes("creditor") &&
						(compact(account.Name) === kurz || compact(account.id) === kurz)
					);
					if (known) {
						const owner = prepared.getElementsByTagName("Owner")[0];
						if (owner && !owner.textContent) {
							owner.textContent = String(known.kto);
						}
					}
				}
				if (!prepared.documentElement.getAttribute("date")) {
					try {
						const transfers = await api.getTransfers(tenantId, Number(yearId));
						const uploaded = transfers.Files.find((file: { name: string; created: string }) => file.name === fileName);
						const created = (uploaded?.created || "").slice(0, 10);
						if (/^\d{4}-\d{2}-\d{2}$/.test(created)) {
							applyFilingDate(prepared.documentElement, created);
						}
					} catch {
						setMessage(fileName);
					}
				}
				if (bankRef && taskKind !== "SepaTransfer" && taskKind !== "BankBalancing" && taskKind !== "Reminder") {
					try {
						const loaded = await api.getBankAccountings(tenantId, Number(yearId), bankRef.bankId);
						const row = loaded.Accountings.Accounting.find((item) => item.id === bankRef.accountingId);
						if (row) {
							const accounts = Array.from(rootStore!.accountListStore.accounts.values());
							const date = String(row.ValueDate || "").slice(0, 10);
							applyBankMovement(prepared.documentElement, {
								id: row.id,
								date,
								amount: Number(row.Amount?.value || 0),
								unit: row.CurrencyUnit || "EUR",
								recipient: row.Recipient || "",
								iban: row.IBAN || "",
								bic: row.BIC || "",
								detail: [row.PaymentDetail, row.Usage].filter(Boolean).join(" "),
								endToEnd: row.EndToEndRef || "",
								creditorKto: creditorByIban(accounts, row.IBAN || ""),
							}, bankRef.src, tenantId, yearId, bankRef.bankId);
						}
					} catch {
						setMessage(fileName);
					}
				}
				xml = new XMLSerializer().serializeToString(prepared);
				if (search.get("ref") && !bankRef) {
					try {
						const accounts = Array.from(rootStore!.accountListStore.accounts.values());
						let suggestions = null as ReturnType<typeof suggestionsFromSidecar>;
						let intelXml = "";
						try {
							const transferName = fileName.split("/").filter(Boolean).pop() || fileName;
							intelXml = await transferIntelligenceXml(tenantId, yearId, transferName);
							suggestions = intelXml ? suggestionsFromSidecar(intelXml) : null;
						} catch {
							suggestions = null;
							intelXml = "";
						}
						if (!suggestions && !fileName.startsWith("/")) {
							const blob = await api.getBlob(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(fileName)}`);
							suggestions = await recognizeFile(new File([blob], fileName));
						}
						const intel = suggestions!;
						const parsed = new DOMParser().parseFromString(xml, "application/xml");
						const taskFileNode = parsed.getElementsByTagName("File")[0];
						if (taskFileNode && intelXml) {
							attachIntelligenceToFile(taskFileNode, intelXml);
						}
						ensureCommodity(parsed.documentElement);
						const asInvoice = !intel.documentType || isInvoiceDocumentType(intel.documentType);
						let creditor = "";
						if (asInvoice) {
							creditor =
								accountKtoById(accounts, intel.accountId || "") ||
								creditorByIban(accounts, intel.iban || "");
							if (!creditor && intel.customerNumber) {
								const customerNumber = intel.customerNumber;
								const byCustomer = accounts.find((item) => (item.CustomerID || "").trim() === customerNumber);
								if (byCustomer) {
									creditor = String(byCustomer.kto);
								}
							}
							applyInvoiceSuggestions(parsed.documentElement, intel, creditor);
						}
						const written = formSuggestionsFromIntel(intel, {
							creditorKto: creditor,
							storno: search.get("type") === "STORNO",
						});
						if (asInvoice) {
							const account = accounts.find((item) => String(item.kto) === creditor);
							if (account && intel.customerNumber) {
								const stored = (account.CustomerID || "").trim();
								if (stored && stored !== intel.customerNumber) {
									const warn = `Kundennummer Beleg ${intel.customerNumber} ≠ Konto ${stored}`;
									written.tax = written.tax ? `${written.tax} — ${warn}` : warn;
									setMessage(warn);
								}
							}
							const templates = account ? Array.from(account.ProcessTemplates) : [];
							const commodity = parsed.getElementsByTagName("CommodityTask")[0];
							if (commodity && templates.length === 1) {
								const template = templates[0];
								applyBookingTemplate(commodity, template, { keepAmount: true, keepDescription: true });
								const warn = taxMismatchWarning(template.taxKey || "", intel.tax || intel.articles?.[0]?.taxRate || "");
								if (warn) {
									written.tax = written.tax ? `${written.tax} — ${warn}` : warn;
									setMessage(warn);
								}
							}
						}
						setSuggestions(written);
						xml = new XMLSerializer().serializeToString(parsed);
					} catch {
						setMessage(fileName);
					}
				}
			}
			if (!cancelled) {
				const parsed = new DOMParser().parseFromString(xml, "application/xml");
				ensureCommodity(parsed.documentElement);
				syncInvoiceDerived(parsed.documentElement);
				const accounts = Array.from(rootStore!.accountListStore.accounts.values());
				const kto = parsed.getElementsByTagName("Owner")[0]?.textContent || "";
				const account = accounts.find((item) => String(item.kto) === kto.trim());
				syncProcessName(parsed.documentElement, account?.id || "");
				setProcessSchema(processForm);
				setInvoiceSchema(invoiceForm);
				setDoc(parsed);
				if (processId) {
					const embedded = intelligenceFromFile(parsed.getElementsByTagName("File")[0]);
					const intel = embedded ? suggestionsFromSidecar(embedded) : null;
					if (intel) {
						const creditor =
							accountKtoById(accounts, intel.accountId || "") ||
							creditorByIban(accounts, intel.iban || "") ||
							kto.trim();
						setSuggestions(formSuggestionsFromIntel(intel, {
							creditorKto: creditor,
							storno: parsed.getElementsByTagName("InvoiceInTask")[0]?.getAttribute("isStorno") === "true",
						}));
					}
				}
			}
		};
		load().catch((error: Error) => setMessage(error.message));
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, binderId, processId, search, rootStore]);

	useEffect(() => {
		const state = location.state as { saved?: boolean; notice?: string } | null;
		if (state?.notice) {
			setSaveOk(false);
			setSaveMessage(state.notice);
		} else if (state?.saved) {
			setSaveOk(true);
			setSaveMessage("Gespeichert.");
		}
	}, [location.state]);

	useEffect(() => {
		if (saveMessage) {
			saveNoticeRef.current?.scrollIntoView({ block: "nearest" });
		}
	}, [saveMessage]);

	useEffect(() => {
		if (!selectedTaskId) {
			return;
		}
		document.querySelector(`.dateianzeige[data-task="${CSS.escape(selectedTaskId)}"].is-selected`)?.scrollIntoView({ block: "nearest" });
	}, [selectedTaskId]);

	if (!doc || !processSchema || !tenantId || !yearId) {
		return <div>{message || langtext("general.loading")}</div>;
	}
	const process = doc.documentElement;
	const invoiceTask = process.getElementsByTagName("InvoiceInTask")[0];
	const sepaTask = process.getElementsByTagName("SepaTransferTask")[0];
	const derivedFields = new Set(["@date", "@binder", "TotalAmount/@value"]);
	const visibleProcessSchema = {
		...processSchema,
		groups: processSchema.groups.map((group) => ({
			...group,
			fields: group.fields
				.filter((field) => processId || field.xpath !== "@name")
				.map((field) => invoiceTask && derivedFields.has(field.xpath) ? {
					...field,
					readonly: true,
					derived: true,
					breakAfter: field.xpath === "TotalAmount/@value",
				} : field),
		})),
	};
	const tasks = Array.from(process.getElementsByTagName("Tasks")[0]?.children || []);
	const activeTask = tasks.find((task) => task.getAttribute("id") === selectedTaskId) || invoiceTask || sepaTask || tasks[0];
	const accounts = Array.from(rootStore!.accountListStore.accounts.values());
	const choices = choicesFromAccounts(accounts, Array.from(rootStore!.binderListStore.binders.values()));
	const bump = () => {
		syncInvoiceDerived(process);
		const kto = process.getElementsByTagName("Owner")[0]?.textContent || "";
		const account = accounts.find((item) => String(item.kto) === kto.trim());
		syncProcessName(process, account?.id || "");
		setSaveMessage("");
		setVersion(version + 1);
	};
	const save = async () => {
		try {
			const problems = new Map<string, string>();
			const remember = (label: string, reason: string, overwrite = false) => {
				const name = label.trim();
				if (name && (overwrite || !problems.has(name))) {
					problems.set(name, reason);
				}
			};
			const shoppingOnly = tasks.some((task) => task.tagName === "ShoppingTask");
			const sepaOnly = tasks.some((task) => task.tagName === "SepaTransferTask") && !tasks.some((task) => task.tagName === "InvoiceInTask");
			const lightProcess = sepaOnly || shoppingOnly;
			for (const label of [
				...missingRequired(processSchema, process),
				...tasks.filter((task) => task.tagName === "InvoiceInTask" && invoiceSchema).flatMap((task) => missingRequired(invoiceSchema!, task)),
				...(lightProcess ? [] : missingFileType(process)),
				...(lightProcess ? [] : missingBookingTax(process)),
				...missingTaskFields(process),
			]) {
				remember(label, "Pflichtfeld ohne Wert.");
			}
			document.querySelectorAll(".schema-field .field-error").forEach((mark) => {
				const field = mark.closest(".schema-field");
				const span = field?.querySelector(":scope > span")?.textContent;
				const text = Array.from(field?.childNodes || []).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
				const label = (span || text?.textContent || "Feld").trim();
				remember(label, mark.getAttribute("title") || "Pflichtfeld ohne Wert.", true);
			});
			if (problems.size > 0) {
				setSaveOk(false);
				setSaveMessage(`Noch nicht oder falsch ausgefüllt: ${Array.from(problems, ([label, reason]) => `${label} — ${reason}`).join("; ")}`);
				return;
			}
			const binder = process.getAttribute("binder") || "";
			const name = processId && processId.startsWith("PRO") ? processId : process.getAttribute("name") || "";
			if (!processId) {
				bindTransferFiles(process, tenantId, yearId, search.get("ref") || "");
			}
			conformProcess(process);
			const xml = new XMLSerializer().serializeToString(process);
			const response = await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/binders/${binder}/documents/${encodeURIComponent(name)}`, xml);
			const stored = new DOMParser().parseFromString(response, "application/xml");
			const receipt = stored.getElementsByTagName("created")[0] || stored.getElementsByTagName("updated")[0];
			const fileError = Array.from(stored.getElementsByTagName("error")).map((node) => (node.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
			const documentId = receipt?.getAttribute("document-id") || (processId?.startsWith("PRO") ? processId : "");
			clearBinderDocuments();
			if (documentId && binder && lang && documentId !== processId) {
				navigate(`/${lang}/${tenantId}/${yearId}/binders/${encodeURIComponent(binder)}/processes/${encodeURIComponent(documentId)}`, { replace: true, state: fileError ? { notice: `Gespeichert. Die Datei wurde nicht aus dem Transfer übernommen: ${fileError}` } : { saved: true } });
				return;
			}
			if (documentId && binder) {
				const savedXml = await loadProcessXml(tenantId, yearId, binder, documentId);
				const parsed = new DOMParser().parseFromString(savedXml, "application/xml");
				ensureCommodity(parsed.documentElement);
				syncInvoiceDerived(parsed.documentElement);
				const accounts = Array.from(rootStore!.accountListStore.accounts.values());
				const kto = parsed.getElementsByTagName("Owner")[0]?.textContent || "";
				const account = accounts.find((item) => String(item.kto) === kto.trim());
				syncProcessName(parsed.documentElement, account?.id || "");
				setDoc(parsed);
				const embedded = intelligenceFromFile(parsed.getElementsByTagName("File")[0]);
				const intel = embedded ? suggestionsFromSidecar(embedded) : null;
				if (intel) {
					const creditor =
						accountKtoById(accounts, intel.accountId || "") ||
						creditorByIban(accounts, intel.iban || "") ||
						kto.trim();
					setSuggestions(formSuggestionsFromIntel(intel, {
						creditorKto: creditor,
						storno: parsed.getElementsByTagName("InvoiceInTask")[0]?.getAttribute("isStorno") === "true",
					}));
				} else {
					setSuggestions({ process: {}, invoice: {}, tax: "" });
				}
			}
			setSaveOk(!fileError);
			setSaveMessage(fileError ? `Gespeichert. Die Datei wurde nicht aus dem Transfer übernommen: ${fileError}` : "Gespeichert.");
		} catch (error) {
			setSaveOk(false);
			setSaveMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const removeProcess = async () => {
		const binder = binderId || process.getAttribute("binder") || "";
		const label = process.getAttribute("name") || processId || "";
		if (!processId || !binder || !window.confirm(`Vorgang „${label}“ wirklich löschen?`)) {
			return;
		}
		try {
			await api.deleteRaw(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(processId)}`);
			clearBinderDocuments();
			navigate(`/${lang}/${tenantId}/${yearId}/binders/${encodeURIComponent(binder)}`);
		} catch (error) {
			setSaveOk(false);
			setSaveMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const previewGroups = tasks.flatMap((task) => {
		const files = taskFiles(task);
		if (files.length === 0) {
			return [];
		}
		const storno = task.getAttribute("isStorno") === "true";
		return [{
			id: task.getAttribute("id") || "",
			task,
			title: `${taskTitle(task.tagName)}${storno ? " STORNO" : ""}`,
			selected: task === activeTask,
			files,
		}];
	});
	const fallbackName = search.get("ref")?.split("/").pop() || "";
	const fallbackFile = previewGroups.length === 0 && fallbackName
		? { name: fallbackName, transferName: fallbackName, src: "", place: "transfer" as const }
		: null;
	const previewFile = activeTask?.getElementsByTagName("File")[0];
	const previewMeta = intelligenceFromFile(previewFile);
	const previewIntel = previewMeta ? suggestionsFromSidecar(previewMeta) : null;
	const previewCreditor = previewIntel
		? accountKtoById(accounts, previewIntel.accountId || "") || creditorByIban(accounts, previewIntel.iban || "") || ""
		: "";
	const previewStorno = invoiceTask?.getAttribute("isStorno") === "true";
	const applyIntelValue = (target: IntelApplyTarget, value: string) => {
		if (target.scope === "process") {
			writePath(process, target.xpath, value);
			setSuggestions((current) => ({
				...current,
				process: { ...current.process, [target.xpath]: value },
			}));
		} else if (target.xpath.startsWith("CommodityTask/")) {
			const commodity = process.getElementsByTagName("CommodityTask")[0];
			if (commodity) {
				const relative = target.xpath.replace(/^CommodityTask\//, "");
				writePath(commodity, relative, value);
				if (relative === "Amount/@value") {
					const amount = commodity.getElementsByTagName("Amount")[0];
					if (amount && !amount.getAttribute("unit")) {
						amount.setAttribute("unit", "EUR");
					}
				}
				setSuggestions((current) => ({
					...current,
					invoice: { ...current.invoice, [target.xpath]: value },
				}));
			}
		} else if (invoiceTask) {
			writePath(invoiceTask, target.xpath, value);
			setSuggestions((current) => ({
				...current,
				invoice: { ...current.invoice, [target.xpath]: value },
				...(target.xpath === "@date" ? { process: { ...current.process, "@date": value } } : {}),
			}));
		}
		bump();
	};

	return (
		<div>
			<h1>{process.getAttribute("name")}</h1>
			<details className="mark-legend">
				<summary>Zeichen an den Feldern</summary>
				<dl>
					<dt><span className="mark-required">*</span></dt>
					<dd>Pflichtfeld. Das Feld ist sanft gelb und muss einen Wert haben, bevor der Vorgang gespeichert werden kann. Fehlt der Wert oder stimmt das Format nicht, wird das Feld rosa.</dd>
					<dt>Optional</dt>
					<dd>Weißes Feld. Ein Wert ist nicht nötig.</dd>
					<dt>Autofill</dt>
					<dd>Hellblau. Der Wert wird aus anderen Angaben übernommen und steht am !.</dd>
					<dt>Notiz</dt>
					<dd>Großes weißes Textfeld für Kommentare und Hinweise.</dd>
					<dt><span className="mark-hint">?</span></dt>
					<dd>Hinweis zum Feld.</dd>
					<dt><span className="mark-suggestion">!</span></dt>
					<dd>Der aktuelle Wert ist ein Vorschlag, zum Beispiel aus der Belegerkennung oder einer Buchungsvorlage.</dd>
				</dl>
			</details>
			{message ? <p>{message}</p> : null}
			<div className="process-columns">
				<div className="process-form">
					<SchemaEditor schema={visibleProcessSchema} context={process} choices={choices} onChange={bump} suggestions={suggestions.process} />
					{tasks.map((task, index) => (
						<TaskContent
							key={`${task.tagName}-${task.getAttribute("id") || index}`}
							task={task}
							schema={invoiceSchema}
							choices={choices}
							accounts={accounts}
							suggestions={suggestions.invoice}
							taxNote={suggestions.tax}
							onChange={bump}
							selected={task === activeTask}
							onSelect={() => setSelectedTaskId(task.getAttribute("id") || "")}
						/>
					))}
					<div className="add-element">
						<label>
							Neues Element{" "}
							<select value={nextTask} onChange={(event) => setNextTask(event.target.value)}>
								{addableTasks.map((item) => (
									<option key={item.type} value={item.type}>{item.label}</option>
								))}
							</select>
						</label>
						<button type="button" onClick={() => {
							appendTask(process, nextTask);
							bump();
						}}>hinzufügen</button>
					</div>
					{saveMessage ? <p ref={saveNoticeRef} className={saveOk ? "save-notice ok" : "save-notice"} role="alert">{saveMessage}</p> : null}
					<button type="button" onClick={save}>Speichern</button>
					{processId ? <button type="button" onClick={removeProcess}>Löschen</button> : null}
				</div>
				<div className="process-preview">
					{previewGroups.map((group) => group.files.map((file, index) => {
						const hash = (file.node.getAttribute("hashcode") || "").toLowerCase();
						const upload = file.node.getAttribute("uploadName") || file.transferName;
						const warn = file.place === "transfer"
							? (filedCopies && filedMatch(filedCopies, upload, hash) ? "filed" as const : "")
							: binderWarn(filedCopies, hash);
						return (
							<div key={`${group.id}-${index}-${file.src}`}>
								{warn ? <p className="file-warn-banner"><FileDuplicateMark warn={warn} /></p> : null}
								<Dateianzeige
									title={group.title}
									name={file.name}
									url={documentPreviewUrl(file, tenantId, yearId)}
									file={file.node}
									taskId={group.id}
									selected={group.selected}
									onSelect={() => setSelectedTaskId(group.id)}
									onChange={bump}
								/>
							</div>
						);
					}))}
					{fallbackFile && activeTask ? (
						<Dateianzeige
							title={taskTitle(activeTask.tagName)}
							name={fallbackFile.name}
							url={documentPreviewUrl(fallbackFile, tenantId, yearId)}
							taskId={activeTask.getAttribute("id") || ""}
							selected
							onChange={bump}
						/>
					) : null}
					<IntelMetaPanel
						metadata={previewMeta}
						creditorKto={previewCreditor}
						storno={previewStorno}
						onApply={applyIntelValue}
					/>
				</div>
			</div>
		</div>
	);
});

export default ProcessView;
