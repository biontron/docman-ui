import React, { useEffect, useRef, useState } from "react";
import api from "../../lib/api";

type Props = {
	open: boolean;
	tenantId: string;
	yearId: string;
	bankAccount: string;
	bankLabel?: string;
	onClose: () => void;
	onFinished?: (ok: boolean) => void;
};

type Preview = {
	ready: boolean;
	inserted: number;
	skipped: number;
	total: number;
	outside: number;
	imported: boolean;
	error: string;
	rows: { valueDate: string; amount: string; type: string; recipient: string; label: string }[];
};

function emptyPreview(error: string): Preview {
	return { ready: false, inserted: 0, skipped: 0, total: 0, outside: 0, imported: false, error, rows: [] };
}

function readPreview(xml: string): Preview {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	if (doc.querySelector("parsererror")) {
		return emptyPreview("Die Server-Antwort ist kein XML.");
	}
	const summary = doc.querySelector("Summary");
	const error = doc.querySelector("error");
	return {
		ready: summary?.getAttribute("ready") === "true",
		inserted: Number(summary?.getAttribute("inserted") || 0),
		skipped: Number(summary?.getAttribute("skipped") || 0),
		total: Number(summary?.getAttribute("total") || 0),
		outside: Number(summary?.getAttribute("outside") || 0),
		imported: doc.querySelector("import")?.getAttribute("status") === "fine",
		error: error?.textContent?.trim() || "",
		rows: Array.from(doc.querySelectorAll("pending")).map((node) => ({
			valueDate: node.getAttribute("valueDate") || "",
			amount: node.getAttribute("amount") || "",
			type: node.getAttribute("type") || "",
			recipient: node.getAttribute("recipient") || "",
			label: node.getAttribute("label") || "",
		})),
	};
}

function deDate(iso: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
	return match ? `${match[3]}.${match[2]}.${match[1]}` : iso;
}

function money(amount: string, type: string): string {
	const value = Number(amount);
	if (!Number.isFinite(value)) {
		return amount;
	}
	const formatted = Math.abs(value).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	return `${type === "CREDIT" && value >= 0 ? "+" : "−"}${formatted}`;
}

const PayPalCsvImportDialog: React.FC<Props> = ({ open, tenantId, yearId, bankAccount, bankLabel, onClose, onFinished }) => {
	const dialog = useRef<HTMLDialogElement>(null);
	const [from, setFrom] = useState(`${yearId}-01-01`);
	const [till, setTill] = useState(`${yearId}-12-31`);
	const [fileName, setFileName] = useState("");
	const [fileText, setFileText] = useState("");
	const [preview, setPreview] = useState<Preview | null>(null);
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
		setPreview(null);
		setPreviewKey("");
		setStatus("");
		setBusy(false);
	}, [open, yearId, bankAccount]);

	const currentKey = `${fileName}|${from}|${till}`;
	const previewMatches = preview != null && previewKey === currentKey;

	const run = async (importTransactions: boolean) => {
		if (!fileText) {
			setStatus("Bitte eine PayPal-CSV wählen.");
			return;
		}
		setBusy(true);
		setStatus(importTransactions ? "Umsätze werden ergänzt…" : "Datei wird geprüft…");
		try {
			const xml = await api.importPayPalCsv(tenantId, Number(yearId), bankAccount, fileText, {
				from,
				till,
				importTransactions,
			});
			const parsed = readPreview(xml);
			setPreview(parsed);
			setPreviewKey(currentKey);
			const outside =
				parsed.outside > 0 ? ` ${parsed.outside} liegen außerhalb des Zeitraums.` : "";
			if (parsed.error) {
				setStatus(parsed.error);
			} else if (parsed.imported) {
				setStatus(`${parsed.inserted} Umsätze ergänzt, ${parsed.skipped} schon vorhanden.${outside}`);
				onFinished?.(true);
			} else {
				setStatus(
					`${parsed.inserted} Umsätze würden ergänzt, ${parsed.skipped} sind schon vorhanden.${outside}`,
				);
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
			<h2>PayPal-CSV importieren</h2>
			<p className="sca-account">Konto {bankLabel || bankAccount}</p>
			<p className="sca-hint">
				Aktivitäts-CSV aus PayPal: Aktivitäten, Download-Symbol, Benutzerdefiniert, Aktivität herunterladen, Format CSV.
				Ein Kontoauszug ohne Status-Spalte wird ebenfalls gelesen. Gebucht wird der Nettobetrag in der Kontowährung.
				Ein schon vorhandener Transaktionscode wird nicht ein zweites Mal angelegt.
			</p>
			<label>
				PayPal-CSV
				<input
					type="file"
					accept=".csv,text/csv,text/plain"
					disabled={busy}
					onChange={(event) => {
						const file = event.target.files?.[0];
						setPreview(null);
						setPreviewKey("");
						setStatus("");
						if (!file) {
							setFileName("");
							setFileText("");
							return;
						}
						setFileName(file.name);
						void file.text().then(setFileText);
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
			{status ? <p className={preview?.error ? "sca-error" : "sca-status"}>{status}</p> : null}
			{preview && fileText && !previewMatches ? <p className="sca-hint">Zeitraum geändert. Bitte erneut prüfen.</p> : null}
			{previewMatches && preview && preview.rows.length > 0 ? (
				<div className="bank-map-movements">
					<ul>
						{preview.rows.map((row, index) => (
							<li key={`${row.valueDate}-${row.amount}-${index}`}>
								Neu
								{" · "}
								{deDate(row.valueDate)}
								{" · "}
								{money(row.amount, row.type)}
								{row.recipient ? ` · ${row.recipient}` : ""}
								{row.label ? ` · ${row.label}` : ""}
							</li>
						))}
					</ul>
				</div>
			) : null}
			<div className="move-dialog-actions">
				<button type="button" disabled={busy || !fileText} onClick={() => { void run(false); }}>Prüfen</button>
				<button type="button" disabled={busy || !previewMatches || !preview?.ready || Boolean(preview?.error)} onClick={() => { void run(true); }}>
					Auswahl importieren
				</button>
				<button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{busy ? "Bitte warten…" : "Schließen"}</button>
			</div>
		</dialog>
	);
};

export default PayPalCsvImportDialog;
