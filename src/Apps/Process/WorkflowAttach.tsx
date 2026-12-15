import React, { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import api from "../../lib/api";
import { useLangtext } from "../../lib/common";
import { attachIntelligenceToFile } from "../../lib/documentIntelligence";
import { transferIntelligenceXml } from "../../lib/refreshIntelligence";
import authStore from "../../Stores/Auth.Store";

type ProcessRow = { id: string; name: string; binder: string };

function readProcesses(xml: string): ProcessRow[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("Process")).map((process) => ({
		id: process.getAttribute("id") || "",
		name: process.getAttribute("name") || "",
		binder: process.getAttribute("binder") || "",
	}));
}

function attachmentTask(fileName: string, tenantId: string, yearId: string): string {
	const dot = fileName.lastIndexOf(".");
	const base = (dot > 0 ? fileName.slice(0, dot) : fileName).replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 40) || "anhang";
	const ext = dot > 0 ? fileName.slice(dot).toLowerCase() : ".pdf";
	const upload = `/${tenantId}/${yearId}/transfer/${fileName}`;
	const user = authStore.getUsername() || "user";
	return `<AttachmentTask type="doc-undefined" id="ACC${crypto.randomUUID()}" date="" created="${new Date().toISOString()}" isMaster="false" user="${user}">
  <Notes/>
  <Files>
    <File archived="false" doctype="undefined" fileExtension="${ext}" fileName="${base}" mimeType="application/pdf" src="${upload}" type="doc-undefined" uploadName="${fileName}" uploadSrc="${upload}"/>
  </Files>
  <Bookings/>
  <Amount value="" unit="EUR"/>
  <Description>Anhang</Description>
</AttachmentTask>`;
}

const WorkflowAttach: React.FC = () => {
	const langtext = useLangtext();
	const { lang, tenantId, yearId } = useParams();
	const [search] = useSearchParams();
	const ref = search.get("ref") || "";
	const [owner, setOwner] = useState("");
	const [rows, setRows] = useState<ProcessRow[]>([]);
	const [message, setMessage] = useState("");

	const load = async (kto: string) => {
		setOwner(kto);
		if (!kto) {
			setRows([]);
			return;
		}
		const xml = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(kto)}/documents`);
		setRows(readProcesses(xml));
	};

	const attach = async (row: ProcessRow) => {
		if (!ref || !tenantId || !yearId) {
			return;
		}
		try {
			const taskXml = attachmentTask(ref, tenantId, yearId);
			const parsed = new DOMParser().parseFromString(taskXml, "application/xml");
			const file = parsed.getElementsByTagName("File")[0];
			if (file) {
				try {
					const intelXml = await transferIntelligenceXml(tenantId, yearId, ref);
					if (intelXml) {
						attachIntelligenceToFile(file, intelXml);
					}
				} catch {
					// Ohne Sidecar bleibt der Anhang ohne eingebettete Metadaten.
				}
			}
			await api.postRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/binders/${row.binder}/documents/${row.id}`,
				new XMLSerializer().serializeToString(parsed.documentElement)
			);
			setMessage(langtext("general.edit_store"));
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	return (
		<div>
			<h1>{langtext("general.transfer_attach")}</h1>
			{ref && <p>{ref}</p>}
			{message && <p>{message}</p>}
			<ul className="tiles">
				<li><a href={`/${lang}/${tenantId}/${yearId}/binders/attach?ref=${encodeURIComponent(ref)}`}>Dokument Anhang</a></li>
				<li><a href={`/${lang}/${tenantId}/${yearId}/binders/attach?ref=${encodeURIComponent(ref)}&kind=DeliveryNote`}>Lieferschein</a></li>
				<li><a href={`/${lang}/${tenantId}/${yearId}/binders/attach?ref=${encodeURIComponent(ref)}&kind=DunningFee`}>Mahngebühr</a></li>
				<li><a className={ref ? "" : "disabled"} href={ref ? `/${lang}/${tenantId}/${yearId}/binders/attach?ref=${encodeURIComponent(ref)}&kind=TransferVoucher` : undefined}>Überweisungsbeleg / Zahlbeleg</a></li>
			</ul>
			<label>
				Konto
				<input value={owner} onChange={(event) => setOwner(event.target.value)} onBlur={() => load(owner)} />
			</label>
			<ul>
				{rows.map((row) => (
					<li key={row.id}>
						<button type="button" onClick={() => attach(row)}>{row.name || row.id}</button>
					</li>
				))}
			</ul>
		</div>
	);
};

export default WorkflowAttach;
