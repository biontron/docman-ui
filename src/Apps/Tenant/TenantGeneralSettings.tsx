import React, { useContext, useEffect, useState } from "react";
import api from "../../lib/api";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { reportFailure } from "../../lib/statusMessage";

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


const TenantGeneralSettings: React.FC<{ tenantId: string }> = ({ tenantId }) => {
	const rootStore = useContext(RootStoreContext);
	const [name, setName] = useState("");
	const [priority, setPriority] = useState("");
	const [ready, setReady] = useState(false);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState("");
	const [saved, setSaved] = useState(false);

	useEffect(() => {
		let cancelled = false;
		setReady(false);
		api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`).then((xml) => {
			if (cancelled) {
				return;
			}
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			setName(textOf(doc, "Name"));
			setPriority(doc.documentElement.getAttribute("priority") || "");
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

	const save = async () => {
		const priorityNumber = Number(priority);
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
		setSaving(true);
		setNotice("");
		try {
			const current = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`);
			const doc = new DOMParser().parseFromString(current, "application/xml");
			doc.documentElement.setAttribute("priority", String(priorityNumber));
			element(doc, "Name").textContent = name.trim();
			await api.putRawXml(`/xml/tenants/${encodeURIComponent(tenantId)}`, new XMLSerializer().serializeToString(doc));
			const existing = rootStore?.tenantListStore.tenants.get(tenantId);
			rootStore?.tenantListStore.applySettings(tenantId, {
				name: name.trim(),
				priority: priorityNumber,
				dateFormat: existing?.dateFormat || "",
				currency: existing?.currency || "",
				currencies: existing?.currencies || "",
			});
			setNotice("Gespeichert.");
			setSaved(true);
		} catch (error) {
			setNotice(reportFailure(error));
			setSaved(false);
		} finally {
			setSaving(false);
		}
	};

	return (
		<section className="tenant-display">
			<h2>Allgemein</h2>
			{!ready && !notice ? <p className="tenant-display-note">Einstellungen werden geladen.</p> : null}
			<label>
				Kurzname
				<input value={tenantId} disabled readOnly />
			</label>
			<label className="tenant-wide">
				Name
				<input value={name} disabled={!ready || saving} onChange={(event) => { setName(event.target.value); setSaved(false); }} />
			</label>
			<label>
				Reihenfolgekennzeichen
				<input value={priority} inputMode="numeric" disabled={!ready || saving} onChange={(event) => { setPriority(event.target.value); setSaved(false); }} />
			</label>
			<div className="tenant-actions">
				<button type="button" disabled={!ready || saving} onClick={() => { void save(); }}>Speichern</button>
				{notice ? <p className={`tenant-display-note${saved ? " is-ok" : ""}`}>{notice}</p> : null}
			</div>
		</section>
	);
};

export default TenantGeneralSettings;
