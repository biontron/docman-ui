import React, { useContext, useEffect, useState } from "react";
import { CURRENCY_CHOICES, DateStyle } from "../../lib/displayFormat";
import { publishTenantDisplay } from "../../lib/tenantDisplay";
import api from "../../lib/api";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { reportFailure } from "../../lib/statusMessage";

const PAPER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function element(doc: Document, name: string): Element {
	const found = Array.from(doc.documentElement.children).find((node) => node.localName === name);
	if (found) {
		return found;
	}
	const created = doc.createElement(name);
	doc.documentElement.appendChild(created);
	return created;
}

function textOf(doc: Document, name: string): string {
	return Array.from(doc.documentElement.children).find((node) => node.localName === name)?.textContent?.trim() || "";
}


const TenantDisplaySettings: React.FC<{ tenantId: string }> = ({ tenantId }) => {
	const rootStore = useContext(RootStoreContext);
	const [name, setName] = useState("");
	const [priority, setPriority] = useState("");
	const [files, setFiles] = useState("");
	const [dateStyle, setDateStyle] = useState<DateStyle>("de");
	const [currency, setCurrency] = useState("€");
	const [allowed, setAllowed] = useState<string[]>(["EUR", "CHF", "USD"]);
	const [ready, setReady] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState("");
	const [saved, setSaved] = useState(false);

	useEffect(() => {
		localStorage.removeItem("docman.tenantDisplay");
	}, []);

	useEffect(() => {
		let cancelled = false;
		setReady(false);
		api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`).then((xml) => {
			if (cancelled) {
				return;
			}
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			const names = Array.from(doc.documentElement.children)
				.filter((node) => node.localName === "CompanyPaperFiles")
				.flatMap((node) => Array.from(node.children))
				.filter((node) => node.localName === "CompanyPaperFile")
				.map((node) => node.textContent?.trim() || "")
				.filter(Boolean);
			const style = textOf(doc, "dateFormat");
			const units = textOf(doc, "currencies").split(/\s+/).filter((unit) => CURRENCY_CHOICES.some((item) => item.unit === unit));
			setName(textOf(doc, "Name"));
			setPriority(doc.documentElement.getAttribute("priority") || "");
			setFiles(names.join("\n"));
			setDateStyle(style === "iso" || style === "us" ? style : "de");
			setCurrency(textOf(doc, "currency") || "€");
			setAllowed(units.length ? units : ["EUR", "CHF", "USD"]);
			setReady(true);
		}).catch((error: unknown) => {
			if (!cancelled) {
				setNotice(reportFailure(error));
				setSaved(false);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [tenantId]);

	const changeAllowed = (unit: string, checked: boolean) => {
		const next = CURRENCY_CHOICES.map((item) => item.unit).filter((item) => item === unit ? checked : allowed.includes(item));
		const kept = next.length ? next : allowed;
		const current = CURRENCY_CHOICES.find((item) => item.mark === currency);
		if (!current || !kept.includes(current.unit)) {
			const fallback = CURRENCY_CHOICES.find((item) => kept.includes(item.unit));
			if (fallback) {
				setCurrency(fallback.mark);
			}
		}
		setAllowed(kept);
		setSaved(false);
	};

	const save = async () => {
		const paper = files.split(/\n/).map((line) => line.trim()).filter(Boolean);
		const unique = paper.filter((item, index) => paper.indexOf(item) === index);
		const bad = unique.find((item) => !PAPER_NAME.test(item) || item === "transfer" || /^[0-9]{4}$/.test(item));
		const priorityNumber = Number(priority);
		const allowedUnits = CURRENCY_CHOICES.map((item) => item.unit).filter((unit) => allowed.includes(unit));
		const mark = CURRENCY_CHOICES.find((item) => item.mark === currency);
		if (!name.trim()) {
			setNotice("Der Name fehlt.");
			setSaved(false);
			return;
		}
		if (!Number.isInteger(priorityNumber)) {
			setNotice("Das Reihenfolgekennzeichen muss eine ganze Zahl sein.");
			setSaved(false);
			return;
		}
		if (!mark || !allowedUnits.includes(mark.unit)) {
			setNotice("Das Standard-Währungskennzeichen muss zugelassen sein.");
			setSaved(false);
			return;
		}
		if (bad) {
			setNotice(`Ungültiger Ordnername: ${bad}`);
			setSaved(false);
			return;
		}
		setSaving(true);
		setNotice("");
		try {
			const current = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`);
			const doc = new DOMParser().parseFromString(current, "application/xml");
			doc.documentElement.setAttribute("priority", String(priorityNumber));
			element(doc, "Name").textContent = name.trim();
			element(doc, "dateFormat").textContent = dateStyle;
			element(doc, "currency").textContent = mark.mark;
			element(doc, "currencies").textContent = allowedUnits.join(" ");
			const paperElement = element(doc, "CompanyPaperFiles");
			while (paperElement.firstChild) {
				paperElement.removeChild(paperElement.firstChild);
			}
			unique.forEach((item) => {
				const node = doc.createElement("CompanyPaperFile");
				node.textContent = item;
				paperElement.appendChild(node);
			});
			await api.putRawXml(`/xml/tenants/${encodeURIComponent(tenantId)}`, new XMLSerializer().serializeToString(doc));
			rootStore?.tenantListStore.applySettings(tenantId, {
				name: name.trim(),
				priority: priorityNumber,
				dateFormat: dateStyle,
				currency: mark.mark,
				currencies: allowedUnits.join(" "),
			});
			publishTenantDisplay();
			setNotice("Gespeichert.");
			setSaved(true);
		} catch (error) {
			setNotice(reportFailure(error));
			setSaved(false);
		} finally {
			setSaving(false);
		}
	};

	const marks = CURRENCY_CHOICES.filter((item) => allowed.includes(item.unit));
	return (
		<section className="tenant-display">
			<h2>Einstellungen</h2>
			{!ready && !notice ? <p className="tenant-display-note">Einstellungen werden geladen.</p> : null}
			<label className="tenant-wide">
				Name
				<input value={name} disabled={!ready || saving} onChange={(event) => { setName(event.target.value); setSaved(false); }} />
			</label>
			<label>
				Reihenfolgekennzeichen
				<input value={priority} inputMode="numeric" disabled={!ready || saving} onChange={(event) => { setPriority(event.target.value); setSaved(false); }} />
			</label>
			<label className="tenant-wide">
				Company-Paper-Files
				<textarea value={files} disabled={!ready || saving} onChange={(event) => { setFiles(event.target.value); setSaved(false); }} />
			</label>
			<label>
				Datumsformat
				<select value={dateStyle} disabled={!ready || saving} onChange={(event) => { setDateStyle(event.target.value as DateStyle); setSaved(false); }}>
					<option value="de">TT.MM.JJJJ (31.12.2016)</option>
					<option value="iso">JJJJ-MM-TT (2016-12-31)</option>
					<option value="us">MM/TT/JJJJ (12/31/2016)</option>
				</select>
			</label>
			<label>
				Standard-Währungskennzeichen
				<select value={currency} disabled={!ready || saving} onChange={(event) => { setCurrency(event.target.value); setSaved(false); }}>
					{marks.map((item) => (
						<option key={item.unit} value={item.mark}>{item.mark}</option>
					))}
				</select>
			</label>
			<fieldset className="currency-allow" disabled={!ready || saving}>
				<legend>Zugelassene Währungskennzeichen</legend>
				{CURRENCY_CHOICES.map((item) => (
					<label key={item.unit}>
						<input type="checkbox" checked={allowed.includes(item.unit)} onChange={(event) => changeAllowed(item.unit, event.target.checked)} />
						{item.mark}
					</label>
				))}
			</fieldset>
			<div className="tenant-actions">
				<button type="button" disabled={!ready || saving} onClick={() => void save()}>Speichern</button>
				{notice ? <p className={saved ? "save-notice ok" : "save-notice"}>{notice}</p> : null}
			</div>
			<p className="tenant-display-note">
				Ein Ordnername pro Zeile. Ein neuer Name wird als Ablage angelegt. Ein entfernter Name verschwindet aus der Liste, der vorhandene Ordner bleibt.
			</p>
		</section>
	);
};

export default TenantDisplaySettings;
