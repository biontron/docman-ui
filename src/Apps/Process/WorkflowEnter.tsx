import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useLangtext } from "../../lib/common";
import api from "../../lib/api";
import Dateianzeige from "../../Components/Process/Dateianzeige";
import { FileDuplicateMark, FileWarn } from "../../Components/Process/FileDuplicateMark";
import { bankingPdfRequestPath, parseBankDocumentRef } from "../../lib/bankProcess";
import { filedMatch, hashTransferFile, loadFiledCopies } from "../../lib/filedCopies";
import { RootStoreContext } from "../../Stores/Root.StoreContext";

type Tile = { title: string; href: string; enabled: boolean; needsBinder?: boolean };

const WorkflowEnter: React.FC = () => {
	const langtext = useLangtext();
	const navigate = useNavigate();
	const rootStore = useContext(RootStoreContext);
	const { lang, tenantId, yearId } = useParams();
	const [search] = useSearchParams();
	const ref = search.get("ref") || "";
	const bankRef = parseBankDocumentRef(ref);
	const fileName = ref.split("/").filter(Boolean).pop() || "";
	const banking = Boolean(bankRef);
	const [warn, setWarn] = useState<FileWarn>("");
	const [binder, setBinder] = useState("");

	useEffect(() => {
		if (!tenantId || !yearId || !rootStore) {
			return;
		}
		void rootStore.binderListStore.load(tenantId, Number(yearId));
	}, [tenantId, yearId, rootStore]);

	const binderChoices = useMemo(() => {
		const binders = Array.from(rootStore?.binderListStore.binders.values() || []);
		const months = binders
			.filter((item) => item.type === "MONTH")
			.map((item) => item.name)
			.sort();
		const archives = binders
			.filter((item) => item.type === "ARCHIVE")
			.map((item) => item.name)
			.sort((left, right) => left.localeCompare(right, "de"));
		return [...months, ...archives];
	}, [rootStore?.binderListStore.binders]);

	useEffect(() => {
		if (!binder && binderChoices.length > 0) {
			const month = String(new Date().getMonth() + 1).padStart(2, "0");
			setBinder(binderChoices.includes(month) ? month : binderChoices[0]);
		}
	}, [binder, binderChoices]);

	useEffect(() => {
		if (!tenantId || !yearId || !fileName || banking) {
			setWarn("");
			return;
		}
		let cancel = false;
		(async () => {
			const copies = await loadFiledCopies(tenantId, yearId);
			if (cancel) {
				return;
			}
			if (filedMatch(copies, fileName)) {
				setWarn("filed");
				return;
			}
			try {
				const hash = await hashTransferFile(tenantId, yearId, fileName);
				if (!cancel) {
					setWarn(filedMatch(copies, "", hash) ? "filed" : "");
				}
			} catch {
				if (!cancel) {
					setWarn("");
				}
			}
		})().catch(() => {
			if (!cancel) {
				setWarn("");
			}
		});
		return () => {
			cancel = true;
		};
	}, [tenantId, yearId, fileName, banking]);

	const previewUrl = bankRef
		? bankingPdfRequestPath(bankRef.src)
		: `/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(fileName)}`;
	const target = (task: string, type = "", needsBinder = false) => {
		const query = new URLSearchParams({ task, ref });
		if (type) {
			query.set("type", type);
		}
		if (needsBinder && binder) {
			query.set("binder", binder);
		}
		return `/${lang}/${tenantId}/${yearId}/processes/new?${query.toString()}`;
	};
	const groups: { title: string; tiles: Tile[] }[] = [
		{
			title: "Rechnungen:",
			tiles: [
				{ title: "Rechnung (eingehend)", href: target("InvoiceIn"), enabled: true },
				{ title: "Rechnung (eingehend) <STORNO>", href: target("InvoiceIn", "STORNO"), enabled: true },
				{ title: "Rechnung (ausgehend)", href: target("InvoiceOut"), enabled: true },
				{ title: "Rechnung (ausgehend) <STORNO>", href: target("InvoiceOut", "STORNO"), enabled: true },
				{ title: "Steuer-Zahlung", href: target("Tax"), enabled: false },
				{ title: "Steuer-Zahlung <STORNO>", href: target("Tax", "STORNO"), enabled: false },
				{ title: "Lohn / Gehalt", href: target("EmployeeSalary"), enabled: false },
			],
		},
		{
			title: "Ablage / Archiv:",
			tiles: [
				{ title: "Beliebig", href: target("Document", "undefined", true), enabled: true, needsBinder: true },
				{ title: "Antrag / Vertrag / Bestätigung", href: target("Document", "contract", true), enabled: true, needsBinder: true },
				{ title: "Steuer-Meldungen", href: target("Document", "tax", true), enabled: true, needsBinder: true },
			],
		},
		{
			title: "Bank:",
			tiles: [
				{ title: "SEPA-Überweisung", href: target("SepaTransfer"), enabled: true },
				{ title: "Kontogebühren", href: target("InvoiceIn", "bank-fee"), enabled: false },
				{ title: "Kontoausgleich", href: target("BankBalancing"), enabled: true },
				{ title: "Kontoauszug", href: target("Document", "bank-statement", true), enabled: true, needsBinder: true },
			],
		},
		{
			title: "Spezial:",
			tiles: [
				{ title: "Shopping", href: `/${lang}/${tenantId}/${yearId}/shopping`, enabled: true },
				{ title: "Universalbuchung", href: target("Simple"), enabled: false },
				{ title: "Termin / Erinnerung", href: target("Reminder"), enabled: true },
			],
		},
	];
	const remove = async () => {
		if (!fileName || !tenantId || !yearId || !window.confirm(fileName)) {
			return;
		}
		await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/transfer/${encodeURIComponent(fileName)}/trash`);
		navigate(`/${lang}/${tenantId}/${yearId}/transfer`);
	};

	return (
		<div>
			<h1>{langtext("general.workflow_title")}</h1>
			<section>
				<div className="tiles-header">Ablageort (Monate und erweiterte Ordner):</div>
				<p>
					<select value={binder} onChange={(event) => setBinder(event.target.value)}>
						<option value="">Ordner wählen…</option>
						{binderChoices.map((name) => (
							<option key={name} value={name}>{name}</option>
						))}
					</select>
				</p>
			</section>
			{groups.map((group) => (
				<section key={group.title}>
					<div className="tiles-header">{group.title}</div>
					<ul className="tiles">
						{group.tiles.map((tile) => (
							<li key={tile.title}>
								{tile.enabled && (!tile.needsBinder || binder)
									? <a href={tile.href}>{tile.title}</a>
									: <span className="disabled">{tile.title}</span>}
							</li>
						))}
					</ul>
				</section>
			))}
			{fileName && (
				<div className="document-preview">
					{warn ? <p className="file-warn-banner"><FileDuplicateMark warn={warn} /></p> : null}
					{banking ? null : <button type="button" onClick={remove}>Dokument löschen...</button>}
					<Dateianzeige
						title={banking ? "Kontobewegung" : "Transfer"}
						name={fileName}
						url={previewUrl}
						onChange={() => undefined}
					/>
				</div>
			)}
		</div>
	);
};

export default WorkflowEnter;
