import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react";
import { useNavigate, useParams } from "react-router-dom";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import api from "../../lib/api";
import { clearYearSignals } from "../../lib/yearSignals";
import { buildShoppingProcess, ShoppingFile } from "../../lib/processTemplate";
import { creditorHits, partyCatalog, PartyHit } from "../../lib/partyMatch";
import { ensureTseHint, findContactIdByTse, parseKassenQr } from "../../lib/kassenQr";

const binderKey = (tenantId: string, yearId: string) => `docman.shopping.binder.${tenantId}.${yearId}`;

function nextCreditorKto(accounts: { kto: number; classes: string; type: string }[]): string {
	const used = accounts
		.filter((account) => `${account.classes} ${account.type}`.split(/\s+/).includes("creditor"))
		.map((account) => account.kto)
		.filter((kto) => Number.isFinite(kto));
	const max = used.length > 0 ? Math.max(...used) : 70000;
	return String(max + 1);
}

function mimeForName(name: string): { ext: string; mime: string } {
	const lower = name.toLowerCase();
	if (lower.endsWith(".png")) return { ext: ".png", mime: "image/png" };
	if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return { ext: ".jpg", mime: "image/jpeg" };
	if (lower.endsWith(".gif")) return { ext: ".gif", mime: "image/gif" };
	if (lower.endsWith(".webp")) return { ext: ".webp", mime: "image/webp" };
	if (lower.endsWith(".pdf")) return { ext: ".pdf", mime: "application/pdf" };
	return { ext: ".jpg", mime: "image/jpeg" };
}

function escapeXml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const Shopping: React.FC = observer(() => {
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();
	const { lang, tenantId, yearId } = useParams();
	const [contactsXml, setContactsXml] = useState("");
	const [query, setQuery] = useState("");
	const [picked, setPicked] = useState<PartyHit | null>(null);
	const [amount, setAmount] = useState("");
	const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
	const [note, setNote] = useState("");
	const [refId, setRefId] = useState("#");
	const [binder, setBinder] = useState("");
	const [files, setFiles] = useState<ShoppingFile[]>([]);
	const [pendingNames, setPendingNames] = useState<string[]>([]);
	const [qrRaw, setQrRaw] = useState("");
	const [tseSerial, setTseSerial] = useState("");
	const [scanning, setScanning] = useState(false);
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState("");
	const videoRef = useRef<HTMLVideoElement>(null);
	const scanStopRef = useRef<(() => void) | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!tenantId || !yearId || !rootStore) {
			return;
		}
		if (rootStore.accountListStore.isCacheExpired()) {
			void rootStore.accountListStore.load(tenantId, Number(yearId));
		}
		if (rootStore.binderListStore.isCacheExpired()) {
			void rootStore.binderListStore.load(tenantId, Number(yearId));
		}
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/contacts?ended=true`).then(setContactsXml).catch(() => setContactsXml(""));
		const stored = localStorage.getItem(binderKey(tenantId, yearId)) || "";
		const month = new Date().toISOString().slice(5, 7);
		setBinder(stored || (/^(0[1-9]|1[0-2])$/.test(month) ? month : "dokumente"));
	}, [tenantId, yearId, rootStore]);

	const accounts = Array.from(rootStore!.accountListStore.accounts.values());
	const catalog = useMemo(() => partyCatalog(accounts, contactsXml), [accounts, contactsXml]);
	const hits = useMemo(() => (picked ? [] : creditorHits(query, catalog)), [picked, query, catalog]);
	const binders = Array.from(rootStore!.binderListStore.binders.values());

	const stopScan = useCallback(() => {
		setScanning(false);
		scanStopRef.current?.();
		scanStopRef.current = null;
		const stream = videoRef.current?.srcObject as MediaStream | null;
		stream?.getTracks().forEach((track) => track.stop());
		if (videoRef.current) {
			videoRef.current.srcObject = null;
		}
	}, []);

	useEffect(() => () => stopScan(), [stopScan]);

	const applyQr = useCallback((raw: string) => {
		try {
			const parsed = parseKassenQr(raw);
			setQrRaw(parsed.raw);
			setTseSerial(parsed.tseSerial);
			setAmount(String(parsed.amount).replace(".", ","));
			setDate(parsed.date);
			setRefId(parsed.txNr || "#");
			if (!note.trim()) {
				setNote(`Kassenbon Tx ${parsed.txNr}`);
			}
			const contactId = findContactIdByTse(contactsXml, parsed.tseSerial);
			if (contactId) {
				const hit = catalog.find((row) => row.id.toLowerCase() === contactId.toLowerCase() && row.kind === "Kreditor" && row.kto);
				if (hit) {
					setPicked(hit);
					setQuery(hit.name);
				}
			}
			setMessage("QR übernommen.");
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	}, [catalog, contactsXml, note]);

	const startScan = async () => {
		setMessage("");
		setScanning(true);
		try {
			const reader = new BrowserMultiFormatReader();
			const controls = await reader.decodeFromVideoDevice(undefined, videoRef.current!, (result) => {
				if (result) {
					scanStopRef.current?.();
					scanStopRef.current = null;
					stopScan();
					applyQr(result.getText());
				}
			});
			scanStopRef.current = () => controls.stop();
		} catch (error) {
			stopScan();
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const uploadPhotos = async (list: FileList | null) => {
		if (!list || list.length === 0 || !tenantId || !yearId) {
			return;
		}
		setMessage("");
		const body = new FormData();
		Array.from(list).forEach((file) => body.append("files[]", file));
		try {
			await api.postMultipart(`/xml/tenants/${tenantId}/years/${yearId}/transfer`, body);
			const added: ShoppingFile[] = Array.from(list).map((file) => {
				const { ext, mime } = mimeForName(file.name);
				const place = `/${tenantId}/${yearId}/transfer/${file.name}`;
				return {
					uploadName: file.name,
					place,
					uploadSrc: `/app${place}`,
					ext,
					mime,
				};
			});
			setFiles((prev) => [...prev, ...added]);
			setPendingNames((prev) => [...prev, ...added.map((file) => file.uploadName)]);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		}
	};

	const ensureCreditor = async (): Promise<PartyHit> => {
		if (picked && picked.kto) {
			return picked;
		}
		const name = query.trim();
		if (!name) {
			throw new Error("Kreditor fehlt.");
		}
		const kto = nextCreditorKto(accounts);
		const id = crypto.randomUUID();
		const year = yearId!;
		const contactXml = `<?xml version="1.0" encoding="UTF-8"?>
<Contact id="${id}" valid-from="${year}-01-01">
  <Name>${escapeXml(name)}</Name>
  <Notes/>
  <BankAccounts/>
  <PeriodicPayments/>
  <FieldHints/>
</Contact>`;
		const accountXml = `<?xml version="1.0" encoding="UTF-8"?>
<Account id="${id}" kto="${kto}" type="ledger_account" classes="creditor" contactsRef="${id}">
  <Name>${escapeXml(name)}</Name>
  <Notes/>
  <BudgetCategories/>
  <Accounting openingBalance="0" closingBalance="0" debitSum="0" creditSum="0"/>
</Account>`;
		await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(id)}`, contactXml);
		await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(id)}`, accountXml);
		rootStore!.accountListStore.clearData();
		clearYearSignals(tenantId!, yearId!);
		await rootStore!.accountListStore.load(tenantId!, Number(yearId));
		const hit: PartyHit = { id, name, alias: "", kto, kind: "Kreditor" };
		setPicked(hit);
		setContactsXml((prev) => prev || contactXml);
		return hit;
	};

	const rememberTse = async (contactId: string, serial: string) => {
		if (!serial || !contactId || !tenantId || !yearId) {
			return;
		}
		try {
			const current = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(contactId)}`);
			const next = ensureTseHint(current, serial);
			if (next !== current) {
				await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/contacts/${encodeURIComponent(contactId)}`, next);
			}
		} catch {
			/* optional */
		}
	};

	const save = async () => {
		if (!tenantId || !yearId || !lang) {
			return;
		}
		const amountNumber = Number(amount.replace(",", ".").replace(/[^\d.\-]/g, ""));
		if (!(amountNumber > 0)) {
			setMessage("Betrag fehlt.");
			return;
		}
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
			setMessage("Datum fehlt.");
			return;
		}
		if (!binder.trim()) {
			setMessage("Ordner fehlt.");
			return;
		}
		setSaving(true);
		setMessage("");
		try {
			const creditor = await ensureCreditor();
			if (tseSerial) {
				await rememberTse(creditor.id, tseSerial);
			}
			const xml = buildShoppingProcess({
				date,
				binder: binder.trim(),
				ownerKto: creditor.kto,
				ownerId: creditor.id,
				amount: amountNumber,
				description: note.trim() || "Shopping",
				refId: refId.trim() || "#",
				notes: qrRaw ? `KassenSichV:\n${qrRaw}` : "",
				files,
			});
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			const processId = doc.documentElement.getAttribute("id") || "";
			const response = await api.putRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binder.trim())}/documents/${encodeURIComponent(processId)}`,
				xml
			);
			const stored = new DOMParser().parseFromString(response, "application/xml");
			const receipt = stored.getElementsByTagName("created")[0] || stored.getElementsByTagName("updated")[0];
			const documentId = receipt?.getAttribute("document-id") || processId;
			try {
				await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/binders/${encodeURIComponent(binder.trim())}/documents/${encodeURIComponent(documentId)}/evidence`);
			} catch {
				/* evidence optional */
			}
			localStorage.setItem(binderKey(tenantId, yearId), binder.trim());
			navigate(`/${lang}/${tenantId}/${yearId}/binders/${encodeURIComponent(binder.trim())}/processes/${encodeURIComponent(documentId)}`, {
				replace: true,
				state: { saved: true },
			});
		} catch (error) {
			setMessage(error instanceof Error ? error.message : String(error));
		} finally {
			setSaving(false);
		}
	};

	if (!tenantId || !yearId) {
		return <div>Mandant oder Jahr fehlt.</div>;
	}

	return (
		<div className="shopping-page">
			<h1>Shopping</h1>
			<p className="hint">Vormerkung mit Kreditor und Betrag — später mit der Bankzahlung korreliert.</p>

			<section className="shopping-block">
				<label>
					Kreditor
					<input
						type="text"
						value={picked ? picked.name : query}
						onChange={(event) => {
							setPicked(null);
							setQuery(event.target.value);
						}}
						placeholder="Name tippen oder wählen"
						autoComplete="off"
					/>
				</label>
				{picked ? (
					<p className="shopping-picked">
						{picked.name} · {picked.kto}
						{" "}
						<button type="button" className="linkish" onClick={() => { setPicked(null); setQuery(picked.name); }}>ändern</button>
					</p>
				) : null}
				{hits.length > 0 ? (
					<ul className="shopping-hits">
						{hits.map(({ hit, score }) => (
							<li key={hit.id}>
								<button type="button" onClick={() => { setPicked(hit); setQuery(hit.name); }}>
									{hit.name}{hit.alias ? ` (${hit.alias})` : ""} · {hit.kto}
									<span className="muted"> {score}%</span>
								</button>
							</li>
						))}
					</ul>
				) : null}
				{!picked && query.trim().length >= 2 && hits.length === 0 ? (
					<p className="hint">Kein Treffer — beim Speichern wird „{query.trim()}“ als neuer Kreditor angelegt.</p>
				) : null}
			</section>

			<section className="shopping-block shopping-row">
				<label>
					Betrag
					<input type="text" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="12,34" />
				</label>
				<label>
					Datum
					<input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
				</label>
			</section>

			<section className="shopping-block">
				<label>
					Notiz
					<input type="text" value={note} onChange={(event) => setNote(event.target.value)} placeholder="optional" />
				</label>
				<label>
					Ordner
					<select value={binder} onChange={(event) => setBinder(event.target.value)}>
						{binders.map((item) => (
							<option key={item.name} value={item.name}>{item.name}{item.month ? ` (${item.month})` : ""}</option>
						))}
						{!binders.some((item) => item.name === binder) && binder ? <option value={binder}>{binder}</option> : null}
					</select>
				</label>
			</section>

			<section className="shopping-block">
				<h2>Bon / Foto</h2>
				<div className="shopping-actions">
					<button type="button" onClick={() => fileInputRef.current?.click()}>Foto / Datei</button>
					<button type="button" onClick={scanning ? stopScan : startScan}>{scanning ? "Scan stoppen" : "QR scannen"}</button>
				</div>
				<input
					ref={fileInputRef}
					type="file"
					accept="image/*,application/pdf"
					capture="environment"
					multiple
					hidden
					onChange={(event) => {
						void uploadPhotos(event.target.files);
						event.target.value = "";
					}}
				/>
				{scanning ? <video ref={videoRef} className="shopping-video" muted playsInline /> : null}
				<label>
					QR-Text
					<textarea value={qrRaw} onChange={(event) => setQrRaw(event.target.value)} rows={3} placeholder="oder KassenSichV-Text einfügen" />
				</label>
				{qrRaw ? (
					<button type="button" onClick={() => applyQr(qrRaw)}>QR übernehmen</button>
				) : null}
				{pendingNames.length > 0 ? (
					<ul className="shopping-files">
						{pendingNames.map((name) => <li key={name}>{name}</li>)}
					</ul>
				) : null}
			</section>

			<div className="shopping-actions">
				<button type="button" className="action-button" disabled={saving} onClick={() => void save()}>
					{saving ? "Speichern …" : "Vormerken"}
				</button>
			</div>
			{message ? <p className="shopping-message">{message}</p> : null}
		</div>
	);
});

export default Shopping;
