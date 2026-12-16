import React, { useContext, useEffect, useState } from "react";
import { observer } from "mobx-react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../../lib/api";
import HibiscusImportDialog from "../../Components/Bank/HibiscusImportDialog";
import PayPalCsvImportDialog from "../../Components/Bank/PayPalCsvImportDialog";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useTenantPermissions } from "../../lib/useTenantPermissions";
import { reportError, reportFailure } from "../../lib/statusMessage";

const KTO_NAME = /^[A-Za-z0-9]{5,15}$/;

type AccountKind = "Bank" | "Kasse" | "PayPal";

function suggestLedger(kind: AccountKind, taken: Set<string>): string {
	if (kind === "Kasse" && !taken.has("1600")) {
		return "1600";
	}
	let number = 1800;
	while (taken.has(String(number)) && number < 9990) {
		number += 10;
	}
	return String(number);
}

function shownKind(bank: { kind?: string; kto: string }): AccountKind {
	if (bank.kind === "Kasse" || bank.kind === "PayPal" || bank.kind === "Bank") {
		return bank.kind;
	}
	if (/^paypal$/i.test(bank.kto)) {
		return "PayPal";
	}
	if (/^kasse$/i.test(bank.kto)) {
		return "Kasse";
	}
	return "Bank";
}


function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

const YearBankSettings: React.FC = observer(() => {
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();
	const { tenantId, yearId } = useParams();
	const { can } = useTenantPermissions(tenantId);
	const [kto, setKto] = useState("");
	const [nick, setNick] = useState("");
	const [kind, setKind] = useState<AccountKind>("Bank");
	const [ledger, setLedger] = useState("");
	const [chart, setChart] = useState<string[] | null>(null);
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [importFor, setImportFor] = useState<{ kto: string; label: string; format: "hibiscus" | "mt940" | "paypal" } | null>(null);

	if (!tenantId || !yearId) {
		return <div>Jahr fehlt.</div>;
	}

	const lang = rootStore!.i18nStore.lang;
	const banks = Array.from(rootStore!.bankListStore.banks.values()).sort((a, b) => a.kto.localeCompare(b.kto, "de"));
	const pending = rootStore!.bankListStore.isLoading && banks.length === 0;
	const base = `/${lang}/${tenantId}/${yearId}/banks`;
	const canCreate = can("year_settings", "ADD") || can("year_settings", "CHANGE");

	useEffect(() => {
		let cancelled = false;
		api.getAccounts(tenantId, Number(yearId))
			.then((data) => {
				if (!cancelled) {
					setChart((data.Account || []).map((account) => String(account.ktoRaw || account.kto || "")).filter(Boolean));
				}
			})
			.catch(() => {
				if (!cancelled) {
					setChart([]);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId]);

	useEffect(() => {
		if (!chart || chart.length === 0) {
			return;
		}
		setLedger(suggestLedger(kind, new Set(chart)));
	}, [kind, chart]);

	const reload = async () => {
		await rootStore!.bankListStore.load(tenantId, Number(yearId));
	};

	const addBank = async () => {
		const id = kto.trim();
		const label = nick.trim() || id;
		if (!KTO_NAME.test(id)) {
			const text = "Konto-ID: 5–15 Zeichen, nur Buchstaben und Ziffern.";
			reportError(text);
			setNotice(text);
			return;
		}
		const needsLedger = Boolean(chart && chart.length > 0);
		const ledgerNumber = ledger.trim();
		const skipLedger = ledgerNumber === "" || ledgerNumber === "0";
		if (needsLedger && !skipLedger && !/^[0-9]+$/.test(ledgerNumber)) {
			const text = "Buchungskontonummer: nur Ziffern, oder leer bzw. 0 ohne Buchungsrahmen.";
			reportError(text);
			setNotice(text);
			return;
		}
		if (needsLedger && !skipLedger && chart!.includes(ledgerNumber)) {
			const text = `Buchungskonto ${ledgerNumber} ist schon vergeben.`;
			reportError(text);
			setNotice(text);
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			const ledgerAttr = needsLedger && !skipLedger ? ` ledgerKto="${escapeXml(ledgerNumber)}"` : "";
			await api.postRawXml(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/banks`,
				`<BankAccount kto="${escapeXml(id)}" kind="${kind}"${ledgerAttr}><BankAccountDetail><BankName>${escapeXml(label)}</BankName><AccountName>${escapeXml(label)}</AccountName><AccountNick>${escapeXml(label)}</AccountNick><KTNR/><BLZ/><IBAN/><BIC/><CurrencyUnit>EUR</CurrencyUnit><Notes/></BankAccountDetail><Accountings saldoInitAmount="0"/></BankAccount>`,
			);
			setKto("");
			setNick("");
			await reload();
			setNotice("Bankkonto angelegt.");
			navigate(`${base}/${encodeURIComponent(id)}/connection`);
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const deleteBank = async (bankKto: string) => {
		if (!window.confirm(`Bankkonto „${bankKto}“ wirklich löschen? Nur möglich, wenn keine Bewegungen vorhanden sind.`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.deleteRaw(
				`/xml/tenants/${encodeURIComponent(tenantId)}/years/${yearId}/banks/${encodeURIComponent(bankKto)}`,
			);
			await reload();
			setNotice("Bankkonto gelöscht.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	return (
		<section className="tenant-display year-bank-settings">
			<h2>Bankverbindungen</h2>
			<p className="tenant-display-note">Stammdaten und Onlinebanking der Bankkonten bearbeiten, anlegen oder löschen.</p>
			{pending ? <p className="tenant-display-note">Bankkonten werden geladen.</p> : null}
			<table className="folder-admin-table">
				<thead>
					<tr>
						<th>Konto</th>
						<th>Typ</th>
						<th>Name</th>
						<th>IBAN</th>
						<th>Aktionen</th>
					</tr>
				</thead>
				<tbody>
					{banks.map((bank) => {
						const detail = bank.BankAccountDetail;
						const label = detail.AccountNick || detail.AccountName || bank.kto;
						const type = shownKind(bank);
						const accountHref = `${base}/${encodeURIComponent(bank.kto)}`;
						return (
							<tr key={bank.kto}>
								<td><a href={accountHref}>{bank.kto}</a></td>
								<td>{type}</td>
								<td><a href={accountHref}>{label}</a></td>
								<td>{detail.IBAN ? <a href={accountHref}>{detail.IBAN}</a> : ""}</td>
								<td className="folder-admin-actions">
									{can("bankdetails", "CHANGE", bank.kto) || can("bankdetails", "SEE", bank.kto) ? (
										<a className="action-button" href={`${accountHref}/connection`}>Stammdaten bearbeiten</a>
									) : null}
									{can("bankmovements", "CHANGE", bank.kto) || can("bankmovements", "SEE", bank.kto) ? (
										<a className="action-button" href={`${accountHref}/edit`}>Kontobewegungen bearbeiten</a>
									) : null}
									{can("bankmovements", "CHANGE", bank.kto) && type === "Bank" ? (
										<>
											<button
												type="button"
												className="action-button"
												onClick={() => setImportFor({ kto: bank.kto, label, format: "hibiscus" })}
											>
												Jamaica-Hibiscus importieren…
											</button>
											<button
												type="button"
												className="action-button"
												onClick={() => setImportFor({ kto: bank.kto, label, format: "mt940" })}
											>
												MT940 importieren…
											</button>
										</>
									) : null}
									{can("bankmovements", "CHANGE", bank.kto) && type === "PayPal" ? (
										<button
											type="button"
											className="action-button"
											onClick={() => setImportFor({ kto: bank.kto, label, format: "paypal" })}
										>
											PayPal-CSV importieren…
										</button>
									) : null}
									{can("bankdetails", "DELETE", bank.kto) ? (
										<button type="button" disabled={busy} onClick={() => { void deleteBank(bank.kto); }}>Löschen</button>
									) : null}
								</td>
							</tr>
						);
					})}
					{!pending && banks.length === 0 ? (
						<tr>
							<td colSpan={5}>Keine Bankverbindungen vorhanden.</td>
						</tr>
					) : null}
				</tbody>
			</table>
			{canCreate ? (
				<div className="folder-admin-add">
					<label>
						Konto-ID
						<input
							value={kto}
							disabled={busy}
							placeholder="z.B. 1234567890"
							onChange={(event) => setKto(event.target.value)}
						/>
					</label>
					<label>
						Typ
						<select value={kind} disabled={busy} onChange={(event) => setKind(event.target.value as AccountKind)}>
							<option value="Bank">Bank</option>
							<option value="Kasse">Kasse</option>
							<option value="PayPal">PayPal</option>
						</select>
					</label>
					{chart && chart.length > 0 ? (
						<label>
							Buchungskonto
							<input
								value={ledger}
								disabled={busy}
								placeholder="leer oder 0 ohne Buchungsrahmen"
								title="Leer oder 0 legt kein SKR-Buchungskonto an."
								onChange={(event) => setLedger(event.target.value)}
							/>
						</label>
					) : null}
					<label>
						Kurzname
						<input
							value={nick}
							disabled={busy}
							placeholder="optional"
							onChange={(event) => setNick(event.target.value)}
							onKeyDown={(event) => {
								if (event.key === "Enter") {
									void addBank();
								}
							}}
						/>
					</label>
					<button type="button" disabled={busy || !kto.trim()} onClick={() => { void addBank(); }}>Hinzufügen</button>
				</div>
			) : null}
			{notice ? <p className="tenant-display-note">{notice}</p> : null}
			{importFor?.format === "paypal" ? (
				<PayPalCsvImportDialog
					open
					tenantId={tenantId || ""}
					yearId={yearId || ""}
					bankAccount={importFor.kto}
					bankLabel={importFor.label}
					onClose={() => setImportFor(null)}
					onFinished={(ok) => {
						if (ok) {
							void reload();
						}
					}}
				/>
			) : importFor ? (
				<HibiscusImportDialog
					open
					format={importFor.format}
					tenantId={tenantId}
					yearId={yearId}
					bankAccount={importFor.kto}
					bankLabel={importFor.label}
					onClose={() => setImportFor(null)}
					onFinished={(ok) => {
						if (ok) {
							void reload();
						}
					}}
				/>
			) : null}
		</section>
	);
});

export default YearBankSettings;
