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

import React, { useEffect, useContext, useMemo, useState } from "react";
import { useSearchParams, useNavigate, useParams } from "react-router-dom";
import { observer } from "mobx-react";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import api from "../../lib/api";
import { useTableRowSelection } from "../../lib/tableRowSelection";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";

const AccountList: React.FC = observer(() => {
	const langtext = useLangtext();
	const { formatMoney } = useTenantDisplay();
	const navigate = useNavigate();
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId, lang } = useParams();
	const [searchParams] = useSearchParams();
	const typeFromUrl = searchParams.get("type");
	const classesFromUrl = searchParams.get("classes");

	const [selectedType, setSelectedType] = useState<string>(typeFromUrl || "");
	const [selectedClass, setSelectedClass] = useState<string>(classesFromUrl || "");
	useEffect(() => {
		setSelectedType(typeFromUrl || "");
		setSelectedClass(classesFromUrl || "");
	}, [typeFromUrl, classesFromUrl]);
	const [removing, setRemoving] = useState(false);
	const [chart, setChart] = useState("");
	const [personNumbers, setPersonNumbers] = useState("");
	const [savingNumbering, setSavingNumbering] = useState(false);
	const [numberingNotice, setNumberingNotice] = useState("");
	const [numberingSaved, setNumberingSaved] = useState(false);
	const loadedChart = rootStore?.accountListStore.chart || "";
	const loadedCircles = rootStore?.accountListStore.personNumbers || "";
	const loadedKey = `${rootStore?.accountListStore.tenantId || ""}:${rootStore?.accountListStore.yearId ?? ""}`;
	useEffect(() => {
		if (!tenantId || !yearId || loadedKey !== `${tenantId}:${Number(yearId)}`) {
			return;
		}
		setChart(loadedChart);
		setPersonNumbers(loadedCircles);
	}, [loadedKey, loadedChart, loadedCircles, tenantId, yearId]);
	useEffect(() => {
		setNumberingNotice("");
		setNumberingSaved(false);
	}, [loadedKey]);
	const { rowProps } = useTableRowSelection();
	const { selectedIds, selected, toggle, setVisible, clear } = useMultiRowSelection();
	const sharedDelete = true;

	// Immer die Hooks aufrufen, auch wenn tenantId oder yearId fehlen
	const accounts = tenantId && yearId ? Array.from(rootStore!.accountListStore.accounts.values()) : [];

	// Extrahiere die eindeutigen Account-Typen
	const accountTypes = useMemo(() => {
		const types = new Set<string>();

		accounts.forEach((account) => {
			if (account.type) {
				types.add(account.type);
			}
		});

		return Array.from(types);
	}, [accounts]);

	// Extrahiere die eindeutigen Klassen
	const accountClasses = useMemo(() => {
		const classesSet = new Set<string>();

		accounts.forEach((account) => {
			if (account.classes) {
				account.classes.split(" ").forEach((cls) => {
					classesSet.add(cls);
				});
			}
		});

		return Array.from(classesSet);
	}, [accounts]);

	// Filtere die Accounts basierend auf dem `type` und `class`
	const filteredAccounts = useMemo(() => {
		let filtered = accounts;
		const type = selectedType;
		const accountClass = selectedClass;

		if (type) {
			filtered = filtered.filter((account) => account.type === type);
		}

		if (accountClass) {
			filtered = filtered.filter((account) =>
				account.classes?.split(" ").includes(accountClass)
			);
		}

		return filtered;
	}, [selectedType, selectedClass, accounts]);

	// Funktion zum Ändern des `type`-Filters
	const handleTypeChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
		const selectedValue = event.target.value;
		setSelectedType(selectedValue);

		const newSearchParams = new URLSearchParams(searchParams);
		if (selectedValue) {
			newSearchParams.set("type", selectedValue);
		} else {
			newSearchParams.delete("type");
		}

		navigate({
			search: newSearchParams.toString(),
		});
	};

	// Funktion zum Ändern des `class`-Filters
	const handleClassChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
		const selectedValue = event.target.value;
		setSelectedClass(selectedValue);

		const newSearchParams = new URLSearchParams(searchParams);
		if (selectedValue) {
			newSearchParams.set("classes", selectedValue);
		} else {
			newSearchParams.delete("classes");
		}

		navigate({
			search: newSearchParams.toString(),
		});
	};

	// Hier werden die Rückgaben erst am Ende gemacht, nachdem alle Hooks aufgerufen wurden
	if (!tenantId) {
		return <div>Tenant is missing.</div>;
	}
	if (!yearId) {
		return <div>Year is missing.</div>;
	}
	if (rootStore!.accountListStore.isLoading) {
		return <div>{langtext("general.loading")}</div>;
	}

	const hrefFor = (id: string) => `/${lang}/${tenantId}/${yearId}/accounts/${id}`;
	const remove = async (id: string) => {
		const chosen = filteredAccounts.find((account) => account.id === id);
		if (chosen?.ktoRaw === "1") {
			return;
		}
		const question = `Buchungskonto „${chosen?.Name || id}“ aus diesem Jahr entfernen?`;
		if (!window.confirm(question)) {
			return;
		}
		await api.deleteRaw(`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(id)}`);
		rootStore!.accountListStore.clearData();
		await rootStore!.accountListStore.load(tenantId, Number(yearId));
	};
	const visibleIds = filteredAccounts.map((account) => account.id);
	const chosenIds = visibleIds.filter((id) => selectedIds.includes(id));
	const removeSelected = async () => {
		if (!tenantId || !yearId || chosenIds.length === 0) {
			return;
		}
		const label = chosenIds.length === 1 ? `Buchungskonto „${chosenIds[0]}“ aus diesem Jahr entfernen?` : `${chosenIds.length} Buchungskonten aus diesem Jahr entfernen?`;
		if (!window.confirm(label)) {
			return;
		}
		setRemoving(true);
		try {
			for (const id of chosenIds) {
				const chosen = filteredAccounts.find((account) => account.id === id);
				if (chosen?.ktoRaw === "1") {
					continue;
				}
				await api.deleteRaw(`/xml/tenants/${tenantId}/years/${yearId}/accounts/${encodeURIComponent(id)}`);
			}
			clear();
			rootStore!.accountListStore.clearData();
			await rootStore!.accountListStore.load(tenantId, Number(yearId));
		} finally {
			setRemoving(false);
		}
	};

	const saveNumbering = async () => {
		setSavingNumbering(true);
		setNumberingNotice("");
		setNumberingSaved(false);
		const chartValue = chart === "SKR03" || chart === "SKR04" ? chart : "";
		const circles = personNumbers === "A-Z" ? "A-Z" : "";
		try {
			await api.putRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/accounts`,
				`<Accounts chart="${chartValue}" personNumbers="${circles}"/>`,
			);
			rootStore!.accountListStore.setNumbering(chartValue, circles);
			setNumberingNotice("Gespeichert.");
			setNumberingSaved(true);
		} catch (error) {
			setNumberingNotice(error instanceof Error ? error.message : String(error));
		} finally {
			setSavingNumbering(false);
		}
	};

	return (
		<div>
			<section className="tenant-display">
				<label>
					Kontorahmen
					<select value={chart} disabled={savingNumbering} onChange={(event) => { setChart(event.target.value); setNumberingSaved(false); }}>
						<option value="">keiner</option>
						<option value="SKR03">SKR03</option>
						<option value="SKR04">SKR04</option>
					</select>
				</label>
				<label>
					Nummernkreise Debitoren/Kreditoren
					<select value={personNumbers} disabled={savingNumbering} onChange={(event) => { setPersonNumbers(event.target.value); setNumberingSaved(false); }}>
						<option value="">keine</option>
						<option value="A-Z">A–Z, 100er-Blöcke</option>
					</select>
				</label>
				<div className="tenant-actions">
					<button type="button" disabled={savingNumbering} onClick={() => { void saveNumbering(); }}>Speichern</button>
					{numberingNotice ? <p className={`tenant-display-note${numberingSaved ? " is-ok" : ""}`}>{numberingNotice}</p> : <p className="tenant-display-note">Die Blöcke A–Z schlagen Kontonummern nur in diesem Jahr vor, und nur zusammen mit SKR04.</p>}
				</div>
			</section>
			<div>
					<select id="typeFilter" value={selectedType} onChange={handleTypeChange}>
						<option value="">{langtext("general.booking_accounts_type_any")}</option>
						{accountTypes.map((type) => (
							<option key={type} value={type}>{langtext(`general.booking_accounts_type_${type}`)}</option>
						))}
					</select>
					<select id="classFilter" value={selectedClass} onChange={handleClassChange}>
						<option value="">{langtext("general.booking_accounts_class_any")}</option>
						{accountClasses.map((cls) => (
							<option key={cls} value={cls}>{langtext(`general.booking_accounts_class_${cls}`)}</option>
						))}
					</select>
				</div>
			<table className={sharedDelete ? "account-rows" : undefined} style={sharedDelete ? undefined : { width: "100%" }}>
				<thead>
					<tr>
						{sharedDelete ? (
							<th className="col-select">
								<input
									type="checkbox"
									aria-label="Alle sichtbaren Zeilen"
									checked={visibleIds.length > 0 && visibleIds.every((id) => selected(id))}
									onChange={(event) => setVisible(visibleIds, event.target.checked)}
								/>
							</th>
						) : null}
						<th>#</th>
						<th>Kurzname</th>
						<th>Verweis</th>
						<th>Notizen</th>
						<th>Konto Nr</th>
						<th>Buchungsart</th>
						<th>Bilanzart</th>
						<th>
							Buchungskonto
							<br/>
							<a className="header-action" href={`/app/${tenantId}/${yearId}/bookings/refresh.html`}>Werte aktualisieren...</a>
						</th>
						<th>Funktion</th>
					</tr>
				</thead>
				<tbody>
					{filteredAccounts.map((account, index) => {
						const duplicate = accounts.filter((item) => item.id === account.id || item.kto === account.kto).length > 1;
						const rowClass = `${index % 2 === 0 ? "even" : "odd"}${duplicate ? " error" : ""}${selected(account.id) ? " row-selected" : ""}`;
						return (
							<tr key={account.id} {...rowProps(account.id, rowClass)}>
								{sharedDelete ? (
									<td className="col-select">
										<input type="checkbox" aria-label={`${account.Name || account.id} auswählen`} checked={selected(account.id)} onChange={() => toggle(account.id)} />
									</td>
								) : null}
								<td>{index + 1}</td>
								<td><a href={hrefFor(account.id)}>{account.Name}</a></td>
								<td>
									{(() => {
										const contactId = account.contactsRef || (/\b(creditor|debitor|self)\b/.test(account.classes || "") ? account.id : "");
										const bankId = account.banksRef || (/\bbank\b/.test(account.classes || "") ? String(account.kto) : "");
										return (
											<>
												{contactId ? <div><a href={`/${lang}/${tenantId}/${yearId}/contacts/${contactId}`}>Kontakt</a></div> : null}
												{bankId ? <div><a href={`/${lang}/${tenantId}/${yearId}/banks/${bankId}/connection`}>Bankverbindung</a></div> : null}
											</>
										);
									})()}
								</td>
								<td>{account.Notes}</td>
								<td><a href={hrefFor(account.id)}>{account.kto}</a></td>
								<td>{langtext(`general.booking_accounts_type_${account.type}`)}</td>
								<td>
									{account.classes.split(/\s+/).filter(Boolean).map((cls) => (
										<div key={cls}>{langtext(`general.booking_accounts_class_${cls}`)}</div>
									))}
								</td>
								<td className="account-figures-cell">
									<table className="account-figures">
										<tbody>
											<tr>
												<td>AB</td>
												<td>{formatMoney(account.Accounting.openingBalance)}</td>
											</tr>
											<tr>
												<td>EB</td>
												<td>{formatMoney(account.Accounting.closingBalance)}</td>
											</tr>
											<tr>
												<td>Soll</td>
												<td>{formatMoney(account.Accounting.creditSum)}</td>
											</tr>
											<tr>
												<td>Haben</td>
												<td>{formatMoney(account.Accounting.debitSum)}</td>
											</tr>
										</tbody>
									</table>
								</td>
								<td className={sharedDelete ? "col-activity" : undefined}>
									<a className="action-button" href={hrefFor(account.id)}>Anzeigen...</a>
									<a className="action-button" href={hrefFor(account.id)}>Bearbeiten...</a>
									{account.ktoRaw === "1" ? null : <button type="button" onClick={() => remove(account.id)}>Löschen...</button>}
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			{sharedDelete ? (
				<WorkerBatchBar
					count={chosenIds.length}
					busy={removing}
					actions={[{ label: "löschen...", onClick: () => { void removeSelected(); } }]}
				/>
			) : null}
			<p>
				<a className="action-button" href={`/${lang}/${tenantId}/${yearId}/accounts/neu`}>{langtext("general.account_new")}</a>
			</p>
		</div>
	);
});

export default AccountList;

