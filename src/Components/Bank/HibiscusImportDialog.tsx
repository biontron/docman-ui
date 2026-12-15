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

import React, { useEffect, useRef, useState } from "react";
import api from "../../lib/api";

type Props = {
	open: boolean;
	tenantId: string;
	yearId: string;
	bankAccount: string;
	bankLabel?: string;
	format?: "hibiscus" | "mt940";
	onClose: () => void;
	onFinished?: (ok: boolean) => void;
};

type HibiscusAccount = {
	kto: string;
	iban: string;
	blz: string;
	name: string;
	holder: string;
	count: number;
	inRange: number;
	matched: boolean;
};

type HibiscusRow = {
	mode: "insert" | "kept";
	valueDate: string;
	amount: string;
	type: string;
	recipient: string;
};

type HibiscusPreview = {
	ready: boolean;
	inserted: number;
	kept: number;
	total: number;
	invalid: number;
	skipped: number;
	hibiscusAccount: string;
	imported: boolean;
	error: string;
	errorCode: string;
	accounts: HibiscusAccount[];
	rows: HibiscusRow[];
};

function emptyPreview(error: string): HibiscusPreview {
	return {
		ready: false,
		inserted: 0,
		kept: 0,
		total: 0,
		invalid: 0,
		skipped: 0,
		hibiscusAccount: "",
		imported: false,
		error,
		errorCode: "",
		accounts: [],
		rows: [],
	};
}

function attr(node: Element, name: string): string {
	return node.getAttribute(name) || "";
}

function readPreview(xml: string): HibiscusPreview {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	if (doc.querySelector("parsererror")) {
		return emptyPreview("Die Server-Antwort ist kein XML.");
	}
	const summary = doc.querySelector("Summary");
	const error = doc.querySelector("error");
	const accounts = Array.from(doc.querySelectorAll("HibiscusAccounts > Account")).map((node) => ({
		kto: attr(node, "kto"),
		iban: attr(node, "iban"),
		blz: attr(node, "blz"),
		name: attr(node, "name"),
		holder: attr(node, "holder"),
		count: Number(attr(node, "count") || 0),
		inRange: Number(attr(node, "inRange") || 0),
		matched: attr(node, "matched") === "true",
	}));
	const rowOf = (node: Element, mode: HibiscusRow["mode"]): HibiscusRow => ({
		mode,
		valueDate: attr(node, "valueDate"),
		amount: attr(node, "amount"),
		type: attr(node, "type"),
		recipient: attr(node, "recipient"),
	});
	return {
		ready: summary?.getAttribute("ready") === "true",
		inserted: Number(summary?.getAttribute("inserted") || 0),
		kept: Number(summary?.getAttribute("kept") || 0),
		total: Number(summary?.getAttribute("total") || 0),
		invalid: Number(summary?.getAttribute("invalid") || 0),
		skipped: Number(summary?.getAttribute("skipped") || 0),
		hibiscusAccount: summary?.getAttribute("hibiscus-account") || "",
		imported: doc.querySelector("import")?.getAttribute("status") === "fine",
		error: error?.textContent?.trim() || "",
		errorCode: error?.getAttribute("code") || "",
		accounts,
		rows: Array.from(doc.querySelectorAll("pending")).map((node) => rowOf(node, "insert")),
	};
}

function money(amount: string, type: string): string {
	const value = Number(amount);
	if (!Number.isFinite(value)) {
		return amount;
	}
	const formatted = Math.abs(value).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	return `${type === "CREDIT" && value >= 0 ? "+" : "−"}${formatted}`;
}

function deDate(iso: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
	return match ? `${match[3]}.${match[2]}.${match[1]}` : iso;
}

const HibiscusImportDialog: React.FC<Props> = ({
	open,
	tenantId,
	yearId,
	bankAccount,
	bankLabel,
	format = "hibiscus",
	onClose,
	onFinished,
}) => {
	const mt940 = format === "mt940";
	const dialog = useRef<HTMLDialogElement>(null);
	const [from, setFrom] = useState(`${yearId}-01-01`);
	const [till, setTill] = useState(`${yearId}-12-31`);
	const [fileName, setFileName] = useState("");
	const [fileText, setFileText] = useState("");
	const [account, setAccount] = useState("");
	const [preview, setPreview] = useState<HibiscusPreview | null>(null);
	const [previewKey, setPreviewKey] = useState("");
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState("");
	const busyRef = useRef(false);
	busyRef.current = busy;

	useEffect(() => {
		const node = dialog.current;
		if (!node) {
			return;
		}
		if (open && !node.open) {
			node.showModal();
		} else if (!open && node.open) {
			node.close();
		}
	}, [open]);

	useEffect(() => {
		if (!open) {
			return;
		}
		setFrom(`${yearId}-01-01`);
		setTill(`${yearId}-12-31`);
		setFileName("");
		setFileText("");
		setAccount("");
		setPreview(null);
		setPreviewKey("");
		setStatus("");
		setBusy(false);
	}, [open, yearId, bankAccount, format]);

	const currentKey = `${fileName}|${from}|${till}|${account}`;
	const previewMatches = preview != null && previewKey === currentKey;

	const run = async (importTransactions: boolean) => {
		if (!fileText) {
			setStatus(mt940 ? "Bitte eine MT940-Datei wählen." : "Bitte eine Hibiscus-XML-Datei wählen.");
			return;
		}
		setBusy(true);
		setStatus(importTransactions ? "Umsätze werden ergänzt…" : "Datei wird geprüft…");
		try {
			const xml = mt940
				? await api.importMt940(tenantId, Number(yearId), bankAccount, fileText, {
					from,
					till,
					importTransactions,
				})
				: await api.importHibiscus(tenantId, Number(yearId), bankAccount, fileText, {
					from,
					till,
					hibiscusAccount: account,
					importTransactions,
				});
			const parsed = readPreview(xml);
			const chosen = parsed.hibiscusAccount || account;
			setAccount(chosen);
			setPreview(parsed);
			setPreviewKey(`${fileName}|${from}|${till}|${chosen}`);
			if (parsed.error) {
				setStatus(parsed.error);
			} else if (parsed.imported) {
				setStatus(`${parsed.inserted} Umsätze ergänzt, ${parsed.kept} vorhandene unverändert gelassen.`);
				onFinished?.(true);
			} else if (parsed.ready) {
				const skipped = parsed.skipped > 0 ? `, ${parsed.skipped} in stimmigen Abschnitten ausgelassen` : "";
				setStatus(`${parsed.inserted} Umsätze würden ergänzt, ${parsed.kept} vorhandene bleiben unverändert${skipped}.`);
			} else {
				setStatus(mt940 ? "Die Datei konnte nicht zugeordnet werden." : "Bitte das Hibiscus-Konto wählen und erneut prüfen.");
			}
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			const parsed = text.trim().startsWith("<") ? readPreview(text) : emptyPreview(text);
			setPreview(parsed.error ? parsed : emptyPreview(text));
			setPreviewKey("");
			setStatus(parsed.error || text);
		} finally {
			setBusy(false);
		}
	};

	const accounts = preview?.accounts || [];

	return (
		<dialog
			ref={dialog}
			className="move-dialog sca-dialog"
			onCancel={(event) => {
				if (busyRef.current) {
					event.preventDefault();
				}
			}}
			onClose={() => {
				if (!busyRef.current) {
					onClose();
				} else {
					dialog.current?.showModal();
				}
			}}
		>
			<h2>{mt940 ? "MT940 importieren" : "Jamaica-Hibiscus importieren"}</h2>
			<p className="sca-account">Konto {bankLabel || bankAccount}</p>
			<p className="sca-hint">
				{mt940
					? "MT940-Kontoauszug. Vorhandene Buchungen bleiben unverändert. Ergänzt wird nur, wenn das Valuta in einer unstimmigen Lücke liegt oder nach der letzten Buchung. Der Saldo aus der Datei bleibt stehen."
					: "XML-Export aus Jameica Hibiscus (Willuhn). Diese Daten sind ungenauer als HBCI/FinTS. Der Saldo aus Hibiscus bleibt stehen. Gelesen wird nach der Hibiscus-Id, beginnend beim neuesten Eintrag. Ergänzt wird nur, wenn das Valuta in einer unstimmigen Lücke liegt oder nach der letzten Buchung."}
			</p>
			<label>
				{mt940 ? "MT940-Datei" : "Hibiscus-XML"}
				<input
					type="file"
					accept={mt940 ? ".sta,.mt940,.txt,text/plain" : ".xml,text/xml,application/xml"}
					disabled={busy}
					onChange={(event) => {
						const file = event.target.files?.[0];
						setPreview(null);
						setPreviewKey("");
						setAccount("");
						setStatus("");
						if (!file) {
							setFileName("");
							setFileText("");
							return;
						}
						setFileName(file.name);
						void file.text().then((text) => {
							setFileText(text.replace(/^\uFEFF/, ""));
						}).catch(() => {
							setFileText("");
							setStatus("Die Datei konnte nicht gelesen werden.");
						});
					}}
				/>
			</label>
			<label>
				Von
				<input type="date" value={from} min={`${yearId}-01-01`} max={`${yearId}-12-31`} disabled={busy} onChange={(event) => setFrom(event.target.value)} />
			</label>
			<label>
				Bis
				<input type="date" value={till} min={`${yearId}-01-01`} max={`${yearId}-12-31`} disabled={busy} onChange={(event) => setTill(event.target.value)} />
			</label>
			{!mt940 && accounts.length > 1 ? (
				<fieldset className="bank-map-mode" disabled={busy}>
					<legend>Hibiscus-Konto in der Datei</legend>
					{accounts.map((item) => (
						<label key={item.kto} className="choice">
							<input
								type="radio"
								name="hibiscus-account"
								value={item.kto}
								checked={account === item.kto}
								onChange={() => setAccount(item.kto)}
							/>
							<span>
								{item.name || item.holder || item.kto}
								{" · "}
								{item.iban || item.kto}
								{item.blz ? ` · BLZ ${item.blz}` : ""}
								{" · "}
								{item.inRange} im Zeitraum / {item.count} in der Datei
								{item.matched ? " · passt zum Konto" : ""}
							</span>
						</label>
					))}
				</fieldset>
			) : null}
			{!mt940 && accounts.length === 1 ? (
				<p className="sca-status">
					Hibiscus-Konto {accounts[0].name || accounts[0].kto}
					{accounts[0].iban ? ` · ${accounts[0].iban}` : ""}
					{" · "}
					{accounts[0].inRange} Umsätze im Zeitraum
				</p>
			) : null}
			{status ? <p className={preview?.error ? "sca-error" : "sca-status"}>{status}</p> : null}
			{preview && fileText && !previewMatches ? (
				<p className="sca-hint">Auswahl oder Zeitraum geändert. Bitte erneut prüfen.</p>
			) : null}
			{preview && preview.invalid > 0 ? (
				<p className="sca-hint">{preview.invalid} Zeilen ohne Datum oder Betrag wurden ausgelassen.</p>
			) : null}
			{previewMatches && preview && preview.rows.length > 0 ? (
				<div className="bank-map-movements">
					<ul>
						{preview.rows.map((row, index) => (
							<li key={`${row.mode}-${row.valueDate}-${row.amount}-${index}`}>
								{row.mode === "insert" ? "Neu" : "Vorhanden"}
								{" · "}
								{deDate(row.valueDate)}
								{" · "}
								{money(row.amount, row.type)}
								{row.recipient ? ` · ${row.recipient}` : ""}
							</li>
						))}
					</ul>
				</div>
			) : null}
			<div className="move-dialog-actions">
				<button type="button" disabled={busy || !fileText} onClick={() => { void run(false); }}>
					Prüfen
				</button>
				<button
					type="button"
					disabled={busy || !previewMatches || !preview?.ready || Boolean(preview?.error)}
					onClick={() => { void run(true); }}
				>
					Auswahl importieren
				</button>
				<button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
					{busy ? "Bitte warten…" : "Schließen"}
				</button>
			</div>
		</dialog>
	);
};

export default HibiscusImportDialog;
