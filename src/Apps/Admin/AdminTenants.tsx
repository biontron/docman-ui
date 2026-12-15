import React, { useContext, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { observer } from "mobx-react";
import api from "../../lib/api";
import { escapeXml } from "../../lib/permissions";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { tenantsFromXml } from "../../lib/xmlLists";
import { reportFailure } from "../../lib/statusMessage";

type TenantRow = { id: string; name: string; priority: string };


const AdminTenants: React.FC = observer(() => {
	const { lang } = useParams();
	const rootStore = useContext(RootStoreContext);
	const [rows, setRows] = useState<TenantRow[]>([]);
	const [names, setNames] = useState<Record<string, string>>({});
	const [newId, setNewId] = useState("");
	const [newName, setNewName] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [forbidden, setForbidden] = useState(false);

	const reload = async () => {
		const xml = await api.getText("/xml/tenants");
		const parsed = tenantsFromXml(xml).Tenant.map((tenant) => ({
			id: tenant.id,
			name: tenant.Name,
			priority: tenant.priority || "0",
		})).filter((tenant) => tenant.id);
		setRows(parsed);
		setNames(Object.fromEntries(parsed.map((tenant) => [tenant.id, tenant.name])));
		setForbidden(false);
		await rootStore?.tenantListStore.load();
	};

	useEffect(() => {
		let cancelled = false;
		setBusy(true);
		reload()
			.catch((error: unknown) => {
				if (!cancelled) {
					const message = reportFailure(error);
					setNotice(message);
					setForbidden(/403|Forbidden|dba/i.test(message));
				}
			})
			.finally(() => {
				if (!cancelled) {
					setBusy(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const createTenant = async () => {
		const id = newId.trim();
		const name = newName.trim();
		if (!/^[A-Za-z0-9_-]+$/.test(id) || !name) {
			setNotice("Kurzname (Buchstaben, Ziffern, Binde- oder Unterstrich) und Anzeigename sind Pflicht.");
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postRawXml(
				"/xml/tenants",
				`<Tenant id="${escapeXml(id)}" priority="0"><Name>${escapeXml(name)}</Name></Tenant>`,
			);
			setNewId("");
			setNewName("");
			await reload();
			setNotice("Mandant angelegt.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const rename = async (row: TenantRow) => {
		const name = (names[row.id] || "").trim();
		if (!name) {
			setNotice("Der Anzeigename fehlt.");
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			const current = await api.getText(`/xml/tenants/${encodeURIComponent(row.id)}`);
			const doc = new DOMParser().parseFromString(current, "application/xml");
			const existing = Array.from(doc.documentElement.children).find((node) => node.localName === "Name");
			const node = existing || doc.createElement("Name");
			if (!existing) {
				doc.documentElement.appendChild(node);
			}
			node.textContent = name;
			await api.putRawXml(`/xml/tenants/${encodeURIComponent(row.id)}`, new XMLSerializer().serializeToString(doc));
			await reload();
			setNotice("Anzeigename gespeichert.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const remove = async (row: TenantRow) => {
		if (!window.confirm(`Mandant „${row.id}“ (${row.name || "ohne Anzeigename"}) wirklich löschen?`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.deleteRaw(`/xml/tenants/${encodeURIComponent(row.id)}`);
			await reload();
			setNotice("Mandant gelöscht.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	if (forbidden) {
		return (
			<section className="tenant-display">
				<h2>Einstellungen</h2>
				<p className="tenant-display-note">Nur Docman-Admin (DBA) hat Zugriff.</p>
				<p><Link to={`/${lang || "de"}`}>Zur Übersicht</Link></p>
			</section>
		);
	}

	return (
		<section className="tenant-display admin-users">
			<h2>Einstellungen</h2>
			<p className="tenant-display-note">Mandanten anlegen, umbenennen und löschen (nur DBA). Der Kurzname bleibt unveränderlich.</p>
			<p>
				<Link to={`/${lang || "de"}/admin/users`}>Admin / Benutzer</Link>
				{" · "}
				<Link to={`/${lang || "de"}/admin/setup`}>Admin / Setup</Link>
			</p>
			<div className="folder-admin-add">
				<label>
					Kurzname
					<input value={newId} disabled={busy} onChange={(event) => setNewId(event.target.value)} />
				</label>
				<label>
					Anzeigename
					<input value={newName} disabled={busy} onChange={(event) => setNewName(event.target.value)} />
				</label>
				<button type="button" disabled={busy || !newId.trim() || !newName.trim()} onClick={() => { void createTenant(); }}>Anlegen</button>
			</div>
			<table className="folder-admin-table">
				<thead>
					<tr>
						<th>Kurzname</th>
						<th>Anzeigename</th>
						<th>Aktionen</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<tr key={row.id}>
							<td>{row.id}</td>
							<td>
								<input value={names[row.id] ?? row.name} disabled={busy} onChange={(event) => setNames((current) => ({ ...current, [row.id]: event.target.value }))} />
							</td>
							<td className="folder-admin-actions">
								<button type="button" disabled={busy || (names[row.id] ?? row.name).trim() === row.name} onClick={() => { void rename(row); }}>Umbenennen</button>
								<button type="button" disabled={busy} onClick={() => { void remove(row); }}>Löschen</button>
							</td>
						</tr>
					))}
				</tbody>
			</table>
			{notice ? <p className="tenant-display-note">{notice}</p> : null}
		</section>
	);
});

export default AdminTenants;
