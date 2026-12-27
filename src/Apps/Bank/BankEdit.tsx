import React, { useContext, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { observer } from "mobx-react-lite";
import api from "../../lib/api";
import { parseDisplayDate } from "../../lib/displayFormat";
import { AmountTextInput, DateTextInput } from "../../Components/Schema/FormattedInputs";
import {
	accountKind,
	appendAccounting,
	assembleBankDocument,
	AUTH_TYPES,
	calculateSaldo,
	child,
	clearMaskedPinInDocument,
	OnlineFields,
	prepareBankAccount,
	readOnline,
	SALES_TYPES,
	setText,
	textOf,
} from "../../lib/bankEditXml";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import { useTableRowSelection } from "../../lib/tableRowSelection";
import { fintsProcedureLabel, fintsProcedureVersion } from "../../lib/fintsProcedures";
import { HbciPollMessage, normalizeHbciMessages } from "../../lib/hbciChallenge";
import ScaChallengePanel from "../../Components/Bank/ScaChallengePanel";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";
import { RootStoreContext } from "../../Stores/Root.StoreContext";

const paypalCredentialHint = [
	"Die Client-ID und das Secret kommen nicht aus dem normalen PayPal-Login. Jemand mit Zugang zum Geschäftskonto legt sie einmal im Entwicklerbereich an und trägt sie danach in Docman ein.",
	"1. Mit dem PayPal-Geschäftskonto bei https://developer.paypal.com anmelden.",
	"2. Apps & Credentials öffnen und oben auf Live wechseln. Sandbox ist nur eine Testumgebung und liefert für das echte Konto keine Umsätze.",
	"3. Create App wählen und der App einen Namen geben.",
	"4. Auf der App-Seite stehen Client ID und Secret. Das Secret über Show einblenden und beide Werte kopieren.",
	"5. Bei derselben App Transaction Search aktivieren. Ohne diese Freigabe kommt die Anmeldung durch, der Umsatzabruf danach nicht.",
	"Ein Privatkonto kann keine Live-App anlegen. Die Umsätze kommen dann als CSV: Aktivitäten, Download-Symbol, Benutzerdefiniert, Aktivität herunterladen, Format CSV, Feld Transaction Event Code dazu. In der Bankliste PayPal-CSV importieren.",
].join("\n");

const BankEdit: React.FC<{ section?: "connection" | "movements" }> = observer(({ section = "movements" }) => {
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, bankId } = useParams();
	const { currencies } = useTenantDisplay(tenantId);
	const [doc, setDoc] = useState<Document | null>(null);
	const [online, setOnline] = useState<OnlineFields | null>(null);
	const [tick, setTick] = useState(0);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);
	const [probeXml, setProbeXml] = useState<Document | null>(null);
	const [probing, setProbing] = useState(false);
	const [probeMessages, setProbeMessages] = useState<HbciPollMessage[]>([]);
	const [probeStatus, setProbeStatus] = useState("");
	const [probeError, setProbeError] = useState("");
	const probeRunId = useRef(0);
	const { selectedIds, selected, toggle, setVisible, clear } = useMultiRowSelection();
	const { rowProps } = useTableRowSelection();
	void tick;

	useEffect(() => {
		if (!tenantId || !yearId || !bankId) {
			return;
		}
		let cancelled = false;
		const base = `/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bankId)}`;
		// /detail liefert BankAccount+BankAccountDetail; /banks/{id} liefert nur Accountings.
		// Accountings immer mitsenden, sonst würden sie beim Speichern der Connection gelöscht.
		Promise.all([
			api.getText(`${base}/detail`),
			api.getText(base).catch(() => ""),
		])
			.then(([detailXml, accountingsXml]) => {
				if (cancelled) {
					return;
				}
				const loaded = assembleBankDocument(detailXml, accountingsXml);
				if (!loaded.documentElement.getAttribute("kto")) {
					loaded.documentElement.setAttribute("kto", bankId);
				}
				const detail = loaded.getElementsByTagName("BankAccountDetail")[0];
				clearMaskedPinInDocument(detail);
				const fields = readOnline(detail, { tenant: tenantId, bankAccount: bankId });
				setDoc(loaded);
				setOnline(fields);
			})
			.catch((error: Error) => {
				if (!cancelled) {
					setMessage(error.message);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, bankId, section]);

	if (!doc || !online || !tenantId || !yearId || !bankId) {
		return <div>{message || (section === "connection" ? "Bankverbindung wird geladen" : "Kontoübersicht wird geladen")}</div>;
	}

	const detail = doc.getElementsByTagName("BankAccountDetail")[0];
	const kind = accountKind(doc.documentElement);
	const ledgerKto = doc.documentElement.getAttribute("ledgerKto") || "";
	const accountings = doc.getElementsByTagName("Accountings")[0];
	const rows = Array.from(accountings?.children || []).filter((node) => node.localName === "Accounting");
	const rowIds = rows.map((row, index) => row.getAttribute("id") || `zeile-${index}`);
	const currencyChoices = currencies.some((item) => item.unit === textOf(detail, "CurrencyUnit"))
		? currencies
		: [{ unit: textOf(detail, "CurrencyUnit"), mark: textOf(detail, "CurrencyUnit") }, ...currencies];

	const write = (name: string, value: string) => setText(detail, name, value);
	const refresh = () => setTick((value) => value + 1);

	const runPaypalProbe = async () => {
		if (!tenantId || !yearId || !bankId || !online) {
			return;
		}
		setProbing(true);
		setMessage("");
		setProbeXml(null);
		setProbeError("");
		setProbeStatus("PayPal-Verbindung wird geprüft…");
		try {
			const xml = await api.paypalProbe(tenantId, Number(yearId), bankId, online.clientId, online.secret, online.environment);
			const parsed = new DOMParser().parseFromString(xml, "application/xml");
			setProbeXml(parsed);
			const status = parsed.documentElement.getAttribute("status") || "";
			const err = parsed.documentElement.getElementsByTagName("Error")[0]?.textContent || "";
			if (status === "ok") {
				const count = parsed.documentElement.getAttribute("count") || "0";
				setProbeStatus(`PayPal-Verbindung steht. ${count} Umsätze im Prüfzeitraum.`);
				setMessage("PayPal-Verbindung steht.");
			} else {
				setProbeStatus("PayPal-Verbindung fehlgeschlagen.");
				setProbeError(err || "PayPal hat die Verbindung abgelehnt.");
			}
		} catch (error) {
			setProbeStatus("PayPal-Verbindung fehlgeschlagen.");
			setProbeError(error instanceof Error ? error.message : "PayPal-Probe fehlgeschlagen.");
		} finally {
			setProbing(false);
		}
	};

	const runProbe = async () => {
		if (!tenantId || !yearId || !bankId || !online) {
			return;
		}
		const run = ++probeRunId.current;
		setProbing(true);
		setMessage("");
		setProbeXml(null);
		setProbeMessages([]);
		setProbeError("");
		setProbeStatus(
			online.authType === "940"
				? "Probe läuft… Bitte in der Bank-App freigeben. Danach hier „In der App freigegeben“."
				: "Probe läuft… Bei TAN/photoTAN erscheint die Challenge und das Eingabefeld hier.",
		);

		const poll = async () => {
			try {
				const payload = await api.getHbciMessages(tenantId, bankId);
				if (probeRunId.current !== run) {
					return;
				}
				setProbeMessages(normalizeHbciMessages(payload));
			} catch (err) {
				if (probeRunId.current === run) {
					setProbeError(err instanceof Error ? err.message : String(err));
				}
			}
		};
		void poll();
		const timer = window.setInterval(() => { void poll(); }, 1000);

		try {
			const xml = await api.fintsProbe(tenantId, Number(yearId), bankId, online.pin, online.authType);
			if (probeRunId.current !== run) {
				return;
			}
			const parsed = new DOMParser().parseFromString(xml, "application/xml");
			setProbeXml(parsed);
			const status = parsed.documentElement.getAttribute("status") || "";
			const err = parsed.documentElement.getElementsByTagName("Error")[0];
			const sca = err?.getAttribute("code") === "SCA_REQUIRED" || /SCA_REQUIRED/i.test(xml);
			if (status === "ok") {
				setProbeStatus("FinTS-Probe erfolgreich.");
				setMessage("FinTS-Probe erfolgreich.");
			} else if (sca) {
				setProbeStatus("SCA erforderlich — in der App freigeben / TAN eingeben und Probe erneut starten.");
				setMessage("FinTS-Probe: starke Kundenauthentifizierung (SCA) erforderlich.");
			} else {
				setProbeStatus("FinTS-Probe mit Hinweisen/Fehlern.");
				setMessage("FinTS-Probe mit Hinweisen/Fehlern.");
			}
		} catch (error) {
			if (probeRunId.current === run) {
				const text = error instanceof Error ? error.message : "FinTS-Probe fehlgeschlagen.";
				setMessage(text);
				setProbeStatus("FinTS-Probe fehlgeschlagen.");
				setProbeError(text);
			}
		} finally {
			window.clearInterval(timer);
			if (probeRunId.current === run) {
				setProbing(false);
				void poll();
			}
		}
	};

	const submitProbeTan = async (tan: string) => {
		if (!tenantId || !bankId) {
			return;
		}
		setProbeError("");
		setProbeStatus("TAN wird an HBCI+/FinTS übermittelt…");
		await api.submitHbciTan(tenantId, bankId, tan);
		setProbeStatus("TAN gesendet. Warte auf Fortsetzung der Probe…");
	};

	const adoptText = (key: keyof OnlineFields, value: string) => {
		if (!online) {
			return;
		}
		const next = key === "hostname" ? value.trim().replace(/^https?:\/\//i, "") : value;
		setOnline({ ...online, [key]: next });
	};

	const adoptProcedures = (nodes: Element[]) => {
		if (!online) {
			return;
		}
		setOnline({
			...online,
			procedures: nodes.map((node) => ({
				code: node.getAttribute("code") || "",
				name: node.getAttribute("name") || "",
				// Default: alle freischalten; Abwahl weiter per Checkbox.
				enabled: true,
			})).filter((item) => item.code),
		});
	};

	const setAllProceduresEnabled = (enabled: boolean) => {
		if (!online) {
			return;
		}
		setOnline({
			...online,
			procedures: online.procedures.map((item) => ({ ...item, enabled })),
		});
	};

	const save = async () => {
		const prepared = prepareBankAccount(doc, online, { mode: section === "connection" ? "connection" : "movements" });
		if ("errors" in prepared) {
			setMessage(prepared.errors.slice(0, 8).join(" "));
			return;
		}
		setSaving(true);
		setMessage("");
		try {
			await api.putRawXml(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bankId)}/detail`, prepared.xml);
			rootStore?.bankAccountingsStore.clearData();
			// Nach Speichern neu laden — bestätigt PIN/OnlineBanking-Persistenz (sonst wirkt die PIN „vergessen“).
			const base = `/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bankId)}`;
			const [detailXml, accountingsXml] = await Promise.all([
				api.getText(`${base}/detail`),
				api.getText(base).catch(() => ""),
			]);
			const loaded = assembleBankDocument(detailXml, accountingsXml);
			if (!loaded.documentElement.getAttribute("kto")) {
				loaded.documentElement.setAttribute("kto", bankId);
			}
			const detailNode = loaded.getElementsByTagName("BankAccountDetail")[0];
			clearMaskedPinInDocument(detailNode);
			const fields = readOnline(detailNode, { tenant: tenantId, bankAccount: bankId });
			setDoc(loaded);
			setOnline(fields);
			const pinOk = Boolean(fields.pin.trim()) || !online.pin.trim() || /^\*+$/.test(online.pin.trim());
			setMessage(pinOk ? "Erfolgreich gespeichert." : "Gespeichert, aber PIN kommt leer zurück — bitte erneut setzen.");
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "Speichern ist fehlgeschlagen.");
		} finally {
			setSaving(false);
		}
	};

	return (
		<form onSubmit={(event) => { event.preventDefault(); void save(); }}>
			{section === "connection" ? <table className="bank-edit">
				<tbody>
					<tr>
						<th>Konto ID</th>
						<td>{bankId}</td>
					</tr>
					<tr>
						<th>Kontotyp</th>
						<td>
							{kind === "PayPal" ? "PayPal" : kind === "Kasse" ? "Kasse" : "Bank"}
							{ledgerKto ? (
								<>
									{" · "}
									<a href={`/${rootStore?.i18nStore.lang || "de"}/${tenantId}/${yearId}/accounts/${encodeURIComponent(ledgerKto)}`}>Buchungskonto {ledgerKto}</a>
								</>
							) : (
								<>
									{" · Buchungskonto "}
									<input
										defaultValue=""
										placeholder="leer oder 0"
										title="Leer oder 0 lässt das Konto ohne SKR-Buchungskonto."
										style={{ width: "7rem" }}
										onBlur={(event) => {
											const value = event.target.value.trim();
											if (/^[0-9]+$/.test(value) && Number(value) > 0) {
												doc.documentElement.setAttribute("ledgerKto", value);
											} else {
												doc.documentElement.removeAttribute("ledgerKto");
											}
										}}
									/>
								</>
							)}
						</td>
					</tr>
					<tr>
						<th>Lang-Name des Konto</th>
						<td><input defaultValue={textOf(detail, "AccountName")} onBlur={(event) => write("AccountName", event.target.value)} /></td>
					</tr>
					<tr>
						<th>Nickname des Konto</th>
						<td><input defaultValue={textOf(detail, "AccountNick")} onBlur={(event) => write("AccountNick", event.target.value)} /></td>
					</tr>
					<tr>
						<th>Bank Name</th>
						<td><input defaultValue={textOf(detail, "BankName")} onBlur={(event) => write("BankName", event.target.value)} /></td>
					</tr>
					<tr>
						<th>Account Number (Kontonummer)</th>
						<td>
							<input defaultValue={textOf(detail, "KTNR")} onBlur={(event) => write("KTNR", event.target.value)} />
							{" "}
							<span
								className="mark-hint"
								title="Bei der Deutschen Bank muss die Kontonummer immer 10-stellig mit führenden Nullen angegeben werden."
							>
								!
							</span>
						</td>
					</tr>
					<tr>
						<th>Bankleitzahl</th>
						<td><input defaultValue={textOf(detail, "BLZ")} onBlur={(event) => write("BLZ", event.target.value)} /></td>
					</tr>
					<tr>
						<th>IBAN</th>
						<td><input defaultValue={textOf(detail, "IBAN")} onBlur={(event) => write("IBAN", event.target.value)} /></td>
					</tr>
					<tr>
						<th>BIC</th>
						<td><input defaultValue={textOf(detail, "BIC")} onBlur={(event) => write("BIC", event.target.value)} /></td>
					</tr>
					<tr>
						<th>Währung</th>
						<td>
							<select value={textOf(detail, "CurrencyUnit")} onChange={(event) => { write("CurrencyUnit", event.target.value); refresh(); }}>
								{currencyChoices.filter((item) => item.unit).map((item) => (
									<option key={item.unit} value={item.unit}>{item.unit}</option>
								))}
							</select>
						</td>
					</tr>
					<tr>
						<th>Notizen</th>
						<td><textarea defaultValue={textOf(detail, "Notes")} onBlur={(event) => write("Notes", event.target.value)} /></td>
					</tr>
					<tr>
						<th>Gültig ab</th>
						<td><DateTextInput iso={detail.getAttribute("valid-from") || ""} onIso={(parsed) => { if (parsed) detail.setAttribute("valid-from", parsed); else detail.removeAttribute("valid-from"); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Gültig ab ist kein Datum.")} /></td>
					</tr>
					<tr>
						<th>Gültig bis</th>
						<td><DateTextInput iso={detail.getAttribute("valid-till") || ""} onIso={(parsed) => { if (parsed) detail.setAttribute("valid-till", parsed); else detail.removeAttribute("valid-till"); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Gültig bis ist kein Datum.")} /></td>
					</tr>
					<tr>
						<th>Konto Inhaber Name</th>
						<td>
							<input defaultValue={textOf(detail, "CustomerName")} onBlur={(event) => write("CustomerName", event.target.value)} />
							{" "}
							<span
								className="mark-hint"
								title="Name des Kontoinhabers, wie er für Online-Banking/HBCI geführt wird. Dient der Anzeige und Zuordnung, nicht als Login."
							>
								!
							</span>
						</td>
					</tr>
					{kind === "Kasse" ? (
						<tr>
							<td colSpan={2}>Dieses Konto führt nur manuelle Buchungen.</td>
						</tr>
					) : null}
					{kind === "PayPal" ? (
						<>
							<tr>
								<th colSpan={2}>Online Banking (PayPal)</th>
							</tr>
							<tr>
								<th>Online-Banking</th>
								<td>
									<label>
										<input type="checkbox" checked={online.enabled} onChange={(event) => setOnline({ ...online, enabled: event.target.checked })} />
										{" "}aktiv
									</label>
								</td>
							</tr>
							{online.enabled ? (
								<>
									<tr>
										<th>Client-ID</th>
										<td>
											<input value={online.clientId} onChange={(event) => setOnline({ ...online, clientId: event.target.value })} autoComplete="off" />
											{" "}
											<span className="mark-hint" title={paypalCredentialHint}>!</span>
										</td>
									</tr>
									<tr>
										<th>Secret</th>
										<td>
											<input type="password" value={online.secret} autoComplete="new-password" onChange={(event) => setOnline({ ...online, secret: event.target.value })} />
											{" "}
											<span className="mark-hint" title={paypalCredentialHint}>!</span>
										</td>
									</tr>
									<tr>
										<th>Umgebung</th>
										<td>
											<select value={online.environment === "sandbox" ? "sandbox" : "live"} onChange={(event) => setOnline({ ...online, environment: event.target.value })}>
												<option value="live">Live</option>
												<option value="sandbox">Sandbox</option>
											</select>
										</td>
									</tr>
									<tr>
										<th>Umsatzzeitraum (Tage)</th>
										<td><input type="number" min={1} value={online.historyDays} onChange={(event) => setOnline({ ...online, historyDays: event.target.value })} style={{ width: "6rem" }} /></td>
									</tr>
									<tr>
										<th>Auto-Update</th>
										<td>
											<label>
												<input type="checkbox" checked={online.updateIntervalEnabled} onChange={(event) => setOnline({ ...online, updateIntervalEnabled: event.target.checked })} />
												{" "}aktiv, alle
											</label>
											{" "}
											<input type="number" min={1} value={online.updateIntervalHours} onChange={(event) => setOnline({ ...online, updateIntervalHours: event.target.value })} style={{ width: "5rem" }} />
											{" "}Stunden
										</td>
									</tr>
									<tr>
										<th>Verbindung</th>
										<td>
											<button type="button" disabled={probing} onClick={() => { void runPaypalProbe(); }}>
												{probing ? "Prüfe…" : "Verbindung prüfen"}
											</button>
											{probeStatus ? <p className="tenant-display-note">{probeStatus}</p> : null}
											{probeError ? <p className="tenant-display-note">{probeError}</p> : null}
										</td>
									</tr>
								</>
							) : null}
						</>
					) : null}
					{kind === "Bank" ? <>
					<tr>
						<th colSpan={2}>Online Banking (HBCI+ / FinTS 3.0)</th>
					</tr>
					<tr>
						<th>Online-Banking</th>
						<td>
							<label>
								<input
									type="checkbox"
									checked={online.enabled}
									onChange={(event) => setOnline({ ...online, enabled: event.target.checked })}
								/>
								{" "}
								aktiv <code>enabled={online.enabled ? "true" : "false"}</code>
							</label>
							{" "}
							<span
								className="mark-hint"
								title="Deaktiviert pausiert FinTS (Update, Überweisungen, Auto-Update). Zugangsdaten bleiben gespeichert; Pflichtfelder gelten nur wenn aktiv."
							>
								!
							</span>
							{!online.enabled ? (
								<p className="tenant-display-note" style={{ margin: "0.4rem 0 0" }}>
									FinTS pausiert — Einstellungen eingeklappt. Zum Bearbeiten aktivieren.
								</p>
							) : null}
						</td>
					</tr>
					{online.enabled ? <>
					<tr>
						<th>HBCI-Modul</th>
						<td><code>{online.hbciModule || "—"}</code></td>
					</tr>
					<tr>
						<th>FinTS-Kontonummer</th>
						<td>
							<input
								value={online.accountNumber}
								onChange={(event) => setOnline({ ...online, accountNumber: event.target.value })}
								placeholder="Nur bei FinTS: exakte Kontonummer der Bank"
							/>
						</td>
					</tr>
					<tr>
						<th>Hostname</th>
						<td><input value={online.hostname} onChange={(event) => setOnline({ ...online, hostname: event.target.value })} /></td>
					</tr>
					<tr>
						<th>Port</th>
						<td><input value={online.port} onChange={(event) => setOnline({ ...online, port: event.target.value })} /></td>
					</tr>
					<tr>
						<th>Nachrichten (eingehend)</th>
						<td><input value={online.messageIn} onChange={(event) => setOnline({ ...online, messageIn: event.target.value })} /></td>
					</tr>
					<tr>
						<th>Nachrichten (ausgehend)</th>
						<td><input value={online.messageOut} onChange={(event) => setOnline({ ...online, messageOut: event.target.value })} /></td>
					</tr>
					<tr>
						<th>Passport URI</th>
						<td>
							<input
								value={online.passport}
								onChange={(event) => setOnline({ ...online, passport: event.target.value })}
								placeholder="leer = passport_BLZ_UserID unter EXIST_HOME/docman-passports"
							/>
						</td>
					</tr>
					<tr>
						<th colSpan={2}>Auth</th>
					</tr>
					<tr>
						<th>UserID (Banking-ID)</th>
						<td>
							<input
								value={online.userId}
								onChange={(event) => setOnline({ ...online, userId: event.target.value })}
							/>
						</td>
					</tr>
					<tr>
						<th>CustomerID</th>
						<td>
							<input
								value={online.customerId}
								onChange={(event) => setOnline({ ...online, customerId: event.target.value })}
							/>
						</td>
					</tr>
					<tr>
						<th>Authentifizierungsart</th>
						<td>
							<select value={online.authType} onChange={(event) => setOnline({ ...online, authType: event.target.value })}>
								{AUTH_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
								{online.authType && !AUTH_TYPES.some((item) => item.value === online.authType) ? (
									<option value={online.authType}>{online.authType} (von Bank)</option>
								) : null}
							</select>
							{" "}
							<input
								value={online.authType}
								onChange={(event) => setOnline({ ...online, authType: event.target.value })}
								placeholder="SecMech-Code z. B. 922"
								style={{ width: "8rem" }}
							/>
						</td>
					</tr>
					<tr>
						<th>PIN / Passwort</th>
						<td>
							<input
								type="password"
								value={online.pin}
								placeholder="Online-PIN"
								autoComplete="new-password"
								onChange={(event) => setOnline({ ...online, pin: event.target.value })}
							/>
						</td>
					</tr>
					<tr>
						<th>Umsatzzeitraum (Tage)</th>
						<td>
							<input
								type="number"
								min={1}
								max={3660}
								value={online.historyDays}
								placeholder="90"
								onChange={(event) => setOnline({ ...online, historyDays: event.target.value })}
								style={{ width: "6rem" }}
							/>
							{" "}
							<span
								className="mark-hint"
								title="Lookback für Online-Update (from = Till − Tage). Interactive max. 90 Tage (sonst Proxy-Timeout). Probe schlägt ≤90 vor; Bank-Maximum steht unter HistoryDiscovery."
							>
								!
							</span>
						</td>
					</tr>
					<tr>
						<th>Auto-Update</th>
						<td>
							<label>
								<input
									type="checkbox"
									checked={online.updateIntervalEnabled}
									onChange={(event) => setOnline({ ...online, updateIntervalEnabled: event.target.checked })}
								/>
								{" "}
								aktiv
							</label>
							{" "}
							<input
								type="number"
								min={1}
								max={8760}
								value={online.updateIntervalHours}
								placeholder="24"
								onChange={(event) => setOnline({ ...online, updateIntervalHours: event.target.value })}
								style={{ width: "5rem" }}
							/>
							{" "}
							Stunden (Standard 24, Ausführung ca. 06:00)
							{" "}
							<span
								className="mark-hint"
								title="Parameter updateIntervalHours mit enabled. Scheduler prüft stündlich; Lauf nur gegen 06:00 und wenn das Intervall seit dem letzten Auto-Update abgelaufen ist."
							>
								!
							</span>
						</td>
					</tr>
					<tr>
						<th>Geschäftsvorfälle</th>
						<td>
							{online.procedures.length === 0 ? (
								<em>noch keine Procedures</em>
							) : (
								<>
									<p className="tenant-display-note">
										<button type="button" onClick={() => setAllProceduresEnabled(true)}>Alle aktivieren</button>
										{" "}
										<button type="button" onClick={() => setAllProceduresEnabled(false)}>Alle deaktivieren</button>
									</p>
									<ul className="bank-procedures">
										{online.procedures.map((item, index) => {
											const version = fintsProcedureVersion(item.name);
											const label = fintsProcedureLabel(item.code, version ? "" : item.name);
											return (
												<li key={`${item.code}-${index}`}>
													<label>
														<input
															type="checkbox"
															checked={item.enabled}
															onChange={(event) => {
																const next = online.procedures.slice();
																next[index] = { ...item, enabled: event.target.checked };
																setOnline({ ...online, procedures: next });
															}}
														/>
														{" "}
														<strong>{label}</strong>
														{" "}
														<code>{item.code}</code>
														{version ? <> <span className="muted-text">(Seg. {version})</span></> : null}
													</label>
												</li>
											);
										})}
									</ul>
								</>
							)}
						</td>
					</tr>
					<tr>
						<th>FinTS-Probe</th>
						<td>
							<button type="button" disabled={probing} onClick={() => { void runProbe(); }}>
								{probing ? "Prüfe…" : "Verbindung prüfen / einrichten"}
							</button>
							{(probing || probeMessages.length > 0 || probeStatus) ? (
								<div className="fints-probe-sca" style={{ marginTop: "0.75rem" }}>
									<ScaChallengePanel
										messages={probeMessages}
										busy={probing}
										error={probeError || (!probing && probeStatus && probeStatus !== "FinTS-Probe erfolgreich." && !/Probe läuft|TAN wird|TAN gesendet/.test(probeStatus) ? probeStatus : "")}
										resultText={!probing && probeStatus === "FinTS-Probe erfolgreich." ? probeStatus : ""}
										onSubmitTan={submitProbeTan}
									/>
								</div>
							) : null}
						</td>
					</tr>
					</> : null}
					</> : null}
				</tbody>
			</table> : null}
			{section === "connection" && probeXml ? (() => {
				const root = probeXml.documentElement;
				const connection = root.getElementsByTagName("Connection")[0];
				const suggested = root.getElementsByTagName("SuggestedOnlineBanking")[0];
				const accounts = Array.from(root.getElementsByTagName("Accounts")[0]?.getElementsByTagName("Account") || []);
				const procedureNodes = Array.from((suggested || root).getElementsByTagName("Procedure"));
				// Fallback: DKB liefert oft nur Highlevel-GVs in BusinessTransactions, Procedures leer (Modul &lt; 0.6.12).
				const gvFallback = procedureNodes.length === 0
					? Array.from(root.getElementsByTagName("BusinessTransactions")[0]?.getElementsByTagName("GV") || [])
					: [];
				const procedures = procedureNodes.length > 0 ? procedureNodes : gvFallback;
				const secMechs = Array.from(root.getElementsByTagName("SecMech"));
				const selectedSec = root.getElementsByTagName("SelectedSecMech")[0]?.getAttribute("code") || "";
				const err = root.getElementsByTagName("Error")[0];
				const moduleStep = root.getAttribute("step") === "module";
				const textSuggest = (name: string) => suggested?.getElementsByTagName(name)[0]?.textContent?.trim() || "";
				const urlSuggest = (name: string) => suggested?.getElementsByTagName(name)[0]?.getAttribute("url") || "";
				const suggestedParams = Array.from(suggested?.getElementsByTagName("Parameter") || []);
				const historyParam = suggestedParams.find((node) => node.getAttribute("name") === "historyDays");
				const intervalParam = suggestedParams.find((node) => node.getAttribute("name") === "updateIntervalHours");
				const suggestedHistoryDays = historyParam?.textContent?.trim() || "";
				const suggestedIntervalHours = intervalParam?.textContent?.trim() || "24";
				const suggestedIntervalEnabled = intervalParam?.getAttribute("enabled") !== "false";
				const historyDiscovery = root.getElementsByTagName("HistoryDiscovery")[0];
				const proofXml = new XMLSerializer().serializeToString(root);
				return (
					<section className="fints-probe-result">
						<h3>FinTS Proof Report ({root.getAttribute("status") || "?"} / {root.getAttribute("step") || "?"}) Modul {root.getAttribute("hbci-module") || "—"}</h3>
						<p className="tenant-display-note">
							Strukturierte Werteauskunft der Probe (Connection, TAN-Verfahren, Konten, Geschäftsvorfälle). Das Status-Log darüber zeigt nur HBCI-Nachrichten / SCA.
						</p>
						{err ? <p className="error">{err.textContent}</p> : null}
						{moduleStep ? (
							<p className="tenant-display-note">
								Die Übernehmen-Buttons für Host, Konten und Verfahren erscheinen erst nach einer erfolgreichen Probe.
								Bitte „Verbindung prüfen“ erneut ausführen (Server steht auf hbci 0.6.11+).
							</p>
						) : null}
						{secMechs.length > 0 ? (
							<table className="bank-edit">
								<tbody>
									<tr>
										<th>TAN-Verfahren der Bank</th>
										<td>
											{selectedSec ? <p className="tenant-display-note">Für die Probe gewählt: <code>{selectedSec}</code></p> : null}
											<ul className="bank-procedures">
												{secMechs.map((node, index) => {
													const code = node.getAttribute("code") || "";
													const name = node.getAttribute("name") || code;
													return (
														<li key={`${code}-${index}`}>
															<strong>{name}</strong> <code>{code}</code>{" "}
															<button type="button" onClick={() => adoptText("authType", code)}>Als Authentifizierung übernehmen</button>
														</li>
													);
												})}
											</ul>
										</td>
									</tr>
								</tbody>
							</table>
						) : null}
						{connection ? (
							<table className="bank-edit">
								<tbody>
									<tr>
										<th>Connection</th>
										<td>
											host={connection.getAttribute("host")} hostResolved={connection.getAttribute("hostResolved")}{" "}
											port={connection.getAttribute("port")} connected={connection.getAttribute("connected")}{" "}
											blz={connection.getAttribute("blz")} fintsAvailable={connection.getAttribute("fintsAvailable")}
										</td>
									</tr>
								</tbody>
							</table>
						) : null}
						{suggested ? (
							<table className="bank-edit">
								<tbody>
									<tr>
										<th>Hostname</th>
										<td>
											<code>{textSuggest("Hostname")}</code>{" "}
											<button type="button" onClick={() => adoptText("hostname", textSuggest("Hostname"))}>Übernehmen</button>
										</td>
									</tr>
									<tr>
										<th>Port</th>
										<td>
											<code>{textSuggest("Port")}</code>{" "}
											<button type="button" onClick={() => adoptText("port", textSuggest("Port"))}>Übernehmen</button>
										</td>
									</tr>
									<tr>
										<th>AccountNumber</th>
										<td>
											<code>{textSuggest("AccountNumber")}</code>{" "}
											<button type="button" onClick={() => adoptText("accountNumber", textSuggest("AccountNumber"))}>Übernehmen</button>
										</td>
									</tr>
									<tr>
										<th>Passport</th>
										<td>
											<code>{urlSuggest("Passport")}</code>{" "}
											<button type="button" onClick={() => adoptText("passport", urlSuggest("Passport"))}>Übernehmen</button>
										</td>
									</tr>
									<tr>
										<th>Umsatzzeitraum (Tage)</th>
										<td>
											<code>{suggestedHistoryDays || "—"}</code>
											{historyDiscovery ? (
												<>
													{" "}
													<span className="muted-text">
														(ermittelt: {historyDiscovery.getAttribute("days") || "?"} Tage
														{historyDiscovery.getAttribute("source")
															? `, ${historyDiscovery.getAttribute("source")}`
															: ""}
														{historyDiscovery.getAttribute("months")
															? ` aus ${historyDiscovery.getAttribute("months")} Monaten`
															: ""}
														)
													</span>
												</>
											) : null}
											{" "}
											{suggestedHistoryDays ? (
												<button type="button" onClick={() => adoptText("historyDays", suggestedHistoryDays)}>Übernehmen</button>
											) : null}
										</td>
									</tr>
									<tr>
										<th>Auto-Update</th>
										<td>
											<code>{suggestedIntervalHours} h</code>
											{" "}
											<span className="muted-text">
												(enabled={suggestedIntervalEnabled ? "true" : "false"}, Ziel 06:00)
											</span>
											{" "}
											<button
												type="button"
												onClick={() => {
													if (!online) {
														return;
													}
													setOnline({
														...online,
														updateIntervalHours: suggestedIntervalHours,
														updateIntervalEnabled: suggestedIntervalEnabled,
													});
												}}
											>
												Übernehmen
											</button>
										</td>
									</tr>
									<tr>
										<th>MessageIn</th>
										<td>
											<code>{urlSuggest("MessageIn")}</code>{" "}
											<button type="button" onClick={() => adoptText("messageIn", urlSuggest("MessageIn"))}>Übernehmen</button>
										</td>
									</tr>
									<tr>
										<th>MessageOut</th>
										<td>
											<code>{urlSuggest("MessageOut")}</code>{" "}
											<button type="button" onClick={() => adoptText("messageOut", urlSuggest("MessageOut"))}>Übernehmen</button>
										</td>
									</tr>
									<tr>
										<th>Geschäftsvorfälle</th>
										<td>
											<button type="button" onClick={() => adoptProcedures(procedures)}>Liste übernehmen (alle aktiv)</button>
											{" "}
											<span className="mark-hint" title="Übernehmen schaltet alle Verfahren standardmäßig frei; Abwahl per Checkbox">!</span>
											{procedures.length > 0 ? (
												<ul className="bank-procedures">
													{procedures.map((node, index) => {
														const code = node.getAttribute("code") || "";
														const name = node.getAttribute("name") || "";
														const version = fintsProcedureVersion(name);
														const label = fintsProcedureLabel(code, version ? "" : name);
														return (
															<li key={`${code}-${index}`}>
																<strong>{label}</strong> <code>{code}</code>
																{version ? <> <span className="muted-text">(Seg. {version})</span></> : null}
															</li>
														);
													})}
												</ul>
											) : null}
										</td>
									</tr>
								</tbody>
							</table>
						) : null}
						{accounts.length > 0 ? (
							<table className="bank-edit">
								<thead>
									<tr>
										<th>Kontonummer</th>
										<th>Unterkonto</th>
										<th>IBAN</th>
										<th>Name</th>
										<th></th>
									</tr>
								</thead>
								<tbody>
									{accounts.map((account, index) => {
										const number = account.getAttribute("number") || "";
										const sub = account.getAttribute("subnumber") || "";
										return (
											<tr key={`${number}-${sub}-${index}`}>
												<td><code>{number}</code></td>
												<td><code>{sub}</code></td>
												<td><code>{account.getAttribute("iban") || ""}</code></td>
												<td>{account.getAttribute("name") || ""}</td>
												<td>
													<button type="button" onClick={() => adoptText("accountNumber", number)}>Übernehmen</button>
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						) : null}
						<details className="fints-proof-raw" style={{ marginTop: "1rem" }}>
							<summary>Proof Report (XML)</summary>
							<pre className="hbci-plain" style={{ whiteSpace: "pre-wrap", maxHeight: "24rem", overflow: "auto" }}>{proofXml}</pre>
						</details>
					</section>
				);
			})() : null}

			{section === "movements" ? <><table className="bank-movements bank-edit-rows">
				<thead>
					<tr>
						<th className="col-select">
							<input
								type="checkbox"
								aria-label="Alle sichtbaren Zeilen"
								checked={rowIds.length > 0 && rowIds.every((id) => selected(id))}
								onChange={(event) => setVisible(rowIds, event.target.checked)}
							/>
						</th>
						<th>#</th>
						<th className="col-activity">Aktivität</th>
						<th>ID <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th className="col-date">Wertstellung <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th className="col-date">Buchungsdatum <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th className="col-money">Zahlbetrag <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th>Zahlungsart <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th className="col-money">Externe Kosten</th>
						<th className="col-money">Orig.-Betrag</th>
						<th className="col-saldo">Saldo <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th>Umsatzart</th>
						<th>Key</th>
						<th>Begünstigter / Auftraggeber <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th>Verwendungszweck <span className="mark-required" title="Pflichtfeld">*</span></th>
						<th>IBAN</th>
						<th>BIC</th>
						<th>End-to-End Ref</th>
						<th>Customer Ref</th>
						<th>Mandatsreferenz</th>
						<th>Gläubiger ID</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row, index) => {
						const sales = child(row, "SalesType");
						const amount = child(row, "Amount");
						const amountType = amount?.getAttribute("type") || "";
						const amountRaw = amount?.textContent || "";
						const amountNumber = Number(amountRaw);
						const amountSignWrong = Number.isFinite(amountNumber) && amountRaw.trim() !== "" && ((amountType === "CREDIT" && amountNumber <= 0) || (amountType === "DEBIT" && amountNumber >= 0));
						const isoValue = (name: string) => textOf(row, name).slice(0, 10);
						const dateBad = (name: string) => parseDisplayDate(isoValue(name), "iso") === null || isoValue(name) === "";
						const moneyRaw = (name: string) => name === "saldo" ? row.getAttribute("saldoAmount") || "" : textOf(row, name);
						const moneyBad = (name: string, required: boolean) => {
							const raw = moneyRaw(name).trim();
							if (!raw) {
								return required;
							}
							return !Number.isFinite(Number(raw));
						};
						const id = row.getAttribute("id") || "";
						const idBad = !/^PAY([0-9a-f-]+|xxx)$/.test(id);
						const writeMoney = (name: string, parsed: string) => {
							if (name === "saldo") {
								if (!parsed) {
									return;
								}
								row.setAttribute("saldoAmount", parsed);
							} else {
								setText(row, name, parsed);
							}
							setMessage("");
						};
						const writeDate = (name: string, parsed: string) => {
							setText(row, name, parsed);
							setMessage("");
						};
						return (
							<tr key={id || index} {...rowProps(rowIds[index], `${index % 2 === 0 ? "even" : "odd"}${selected(rowIds[index]) ? " row-selected" : ""}`)}>
								<td className="col-select">
									<input type="checkbox" aria-label={`Zeile ${index + 1} auswählen`} checked={selected(rowIds[index])} onChange={() => toggle(rowIds[index])} />
								</td>
								<td>{index + 1}</td>
								<td className="col-activity">
									<button type="button" disabled={!row.nextElementSibling} onClick={() => { const next = row.nextElementSibling; if (next) { accountings.insertBefore(next, row); refresh(); } }}>↓</button>
									<button type="button" disabled={!row.previousElementSibling} onClick={() => { const previous = row.previousElementSibling; if (previous) { accountings.insertBefore(row, previous); refresh(); } }}>↑</button>
								</td>
								<td className={idBad ? "req bad" : "req"}><input aria-required="true" defaultValue={id} onBlur={(event) => { row.setAttribute("id", event.target.value.trim()); refresh(); }} /></td>
								<td className={`col-date req${dateBad("ValueDate") ? " bad" : ""}`}>
									<DateTextInput iso={isoValue("ValueDate")} onIso={(parsed) => { writeDate("ValueDate", parsed); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Die Wertstellung ist kein Datum.")} />
								</td>
								<td className={`col-date req${dateBad("BookingDate") ? " bad" : ""}`}>
									<DateTextInput iso={isoValue("BookingDate")} onIso={(parsed) => { writeDate("BookingDate", parsed); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Das Buchungsdatum ist kein Datum.")} />
								</td>
								<td className={`col-money Money req${moneyBad("Amount", true) || amountSignWrong || (amountType !== "DEBIT" && amountType !== "CREDIT") ? " bad" : ""}`}>
									<AmountTextInput value={amountRaw} onChange={(parsed) => {
										writeMoney("Amount", parsed);
										const number = Number(parsed);
										if (parsed && ((amountType === "CREDIT" && number <= 0) || (amountType === "DEBIT" && number >= 0))) {
											setMessage("Ausgang muss positiv und Eingang negativ sein.");
										}
										refresh();
									}} onInvalid={(invalid) => invalid && setMessage("Der Zahlbetrag hat nicht das erwartete Format.")} />
								</td>
								<td className={amountType === "DEBIT" || amountType === "CREDIT" ? "req" : "req bad"}>
									<select aria-required="true" value={amountType || "DEBIT"} onChange={(event) => { amount?.setAttribute("type", event.target.value); refresh(); }}>
										<option value="CREDIT">Ausgang</option>
										<option value="DEBIT">Eingang</option>
									</select>
								</td>
								<td className={`col-money Money${moneyBad("ExternalCosts", false) ? " bad" : ""}`}>
									<AmountTextInput value={textOf(row, "ExternalCosts")} onChange={(parsed) => { writeMoney("ExternalCosts", parsed); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Die externen Kosten haben nicht das erwartete Format.")} />
								</td>
								<td className={`col-money Money${moneyBad("OriginalAmount", false) ? " bad" : ""}`}>
									<AmountTextInput value={textOf(row, "OriginalAmount")} onChange={(parsed) => { writeMoney("OriginalAmount", parsed); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Der Originalbetrag hat nicht das erwartete Format.")} />
								</td>
								<td className={`col-saldo Money req${moneyBad("saldo", true) ? " bad" : ""}`}>
									<AmountTextInput value={row.getAttribute("saldoAmount") || ""} onChange={(parsed) => { writeMoney("saldo", parsed); refresh(); }} onInvalid={(invalid) => invalid && setMessage("Der Saldo hat nicht das erwartete Format.")} />
									<span className="bank-calc">
										<button type="button" onClick={() => { calculateSaldo(accountings, row); refresh(); }}>Berechnen</button>
										<span className="mark-hint" title="Setzt den Saldo dieser Zeile auf den Saldo der vorherigen Zeile plus Zahlbetrag plus externe Kosten. In der ersten Zeile wird statt des vorherigen Saldos der Startsaldo verwendet. Eine fehlende oder ungültige Zahl zählt als 0.">!</span>
									</span>
								</td>
								<td>
									<input list="sales-type-names" defaultValue={sales?.textContent || ""} onBlur={(event) => {
										const node = sales || row.ownerDocument.createElement("SalesType");
										if (!sales) { row.appendChild(node); }
										node.textContent = event.target.value;
										const known = SALES_TYPES.find((item) => item.name === event.target.value);
										if (known) { node.setAttribute("key", known.key); refresh(); }
										else if (!SALES_TYPES.some((item) => item.key === node.getAttribute("key"))) { node.setAttribute("key", "0"); }
									}} />
								</td>
								<td>
									<input list="sales-type-keys" defaultValue={sales?.getAttribute("key") || ""} onBlur={(event) => {
										const node = sales || row.ownerDocument.createElement("SalesType");
										if (!sales) { row.appendChild(node); }
										node.setAttribute("key", event.target.value);
										const known = SALES_TYPES.find((item) => item.key === event.target.value);
										if (known) { node.textContent = known.name; refresh(); }
									}} />
								</td>
								<td className={textOf(row, "Recipient").trim() ? "req" : "req bad"}><input aria-required="true" defaultValue={textOf(row, "Recipient")} onBlur={(event) => { setText(row, "Recipient", event.target.value); refresh(); }} /></td>
								<td className={textOf(row, "PaymentDetail").trim() ? "req" : "req bad"}>
									<input aria-required="true" defaultValue={textOf(row, "PaymentDetail")} onBlur={(event) => { setText(row, "PaymentDetail", event.target.value); refresh(); }} />
									<input defaultValue={textOf(row, "Usage")} onBlur={(event) => setText(row, "Usage", event.target.value)} />
								</td>
								<td><input defaultValue={textOf(row, "IBAN")} onBlur={(event) => setText(row, "IBAN", event.target.value)} /></td>
								<td><input defaultValue={textOf(row, "BIC")} onBlur={(event) => setText(row, "BIC", event.target.value)} /></td>
								<td><input defaultValue={textOf(row, "EndToEndRef")} onBlur={(event) => setText(row, "EndToEndRef", event.target.value)} /></td>
								<td><input defaultValue={textOf(row, "CustomerRef")} onBlur={(event) => setText(row, "CustomerRef", event.target.value)} /></td>
								<td><input defaultValue={textOf(row, "MandantRef")} onBlur={(event) => setText(row, "MandantRef", event.target.value)} /></td>
								<td><input defaultValue={textOf(row, "CreditorID")} onBlur={(event) => setText(row, "CreditorID", event.target.value)} /></td>
							</tr>
						);
					})}
				</tbody>
			</table>
			<WorkerBatchBar
				count={selectedIds.length}
				actions={[{
					label: "löschen",
					onClick: () => {
						const doomed = rows.filter((row, index) => selected(rowIds[index]));
						if (doomed.length === 0 || rows.length - doomed.length < 1) {
							setMessage("Mindestens eine Kontobewegung muss bleiben.");
							return;
						}
						doomed.forEach((row) => row.remove());
						clear();
						refresh();
					},
				}]}
			/>
			<datalist id="sales-type-names">
				{SALES_TYPES.map((item) => <option key={`${item.key}-name`} value={item.name} />)}
			</datalist>
			<datalist id="sales-type-keys">
				{SALES_TYPES.map((item) => <option key={`${item.key}-key`} value={item.key} />)}
			</datalist></> : null}
			<p className="form-actions">
				{section === "movements" ? <button type="button" onClick={() => { appendAccounting(accountings, textOf(detail, "CurrencyUnit"), "Manual"); refresh(); }}>Kontobewegung hinzufügen</button> : null}
				<button type="submit" disabled={saving}>Speichern</button>
				{message ? <span className="form-action-message">{message}</span> : null}
			</p>
		</form>
	);
});

export default BankEdit;
