import React, { useEffect, useState } from "react";
import api from "../../lib/api";
import {
	MODULE_PERMISSION_TYPES,
	PERMISSION_FLAGS,
	PermissionFlag,
	TenantPermission,
	TenantUser,
	escapeXml,
	formatRights,
	permissionsToXml,
	usersFromXml,
} from "../../lib/permissions";
import { reportFailure } from "../../lib/statusMessage";


function toggleFlag(flags: PermissionFlag[], flag: PermissionFlag, on: boolean): PermissionFlag[] {
	if (on) {
		return PERMISSION_FLAGS.filter((item) => item === flag || flags.includes(item));
	}
	return flags.filter((item) => item !== flag);
}

function upsertPermission(list: TenantPermission[], type: string, id: string | undefined, rights: PermissionFlag[]): TenantPermission[] {
	const without = list.filter((item) => !(item.type === type && (id ? item.id === id : !item.id)));
	if (rights.length === 0) {
		return without;
	}
	return [...without, { type, id, rights }];
}

const TenantUserSettings: React.FC<{ tenantId: string; bankKtos: string[] }> = ({ tenantId, bankKtos }) => {
	const [users, setUsers] = useState<TenantUser[]>([]);
	const [selectedId, setSelectedId] = useState<string>("");
	const [draft, setDraft] = useState<TenantUser | null>(null);
	const [newId, setNewId] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [dirty, setDirty] = useState(false);

	const reload = async () => {
		const xml = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}/users`);
		const list = usersFromXml(xml);
		setUsers(list);
		setDirty(false);
		setSelectedId((current) => {
			if (current && list.some((user) => user.id === current)) {
				return current;
			}
			return list[0]?.id || "";
		});
	};

	useEffect(() => {
		let cancelled = false;
		setBusy(true);
		reload()
			.catch((error: unknown) => {
				if (!cancelled) {
					setNotice(reportFailure(error));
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
	}, [tenantId]);

	useEffect(() => {
		const selected = users.find((user) => user.id === selectedId) || null;
		setDraft(selected ? { ...selected, permissions: selected.permissions.map((item) => ({ ...item, rights: [...item.rights] })) } : null);
		setDirty(false);
	}, [users, selectedId]);

	const saveDraft = async () => {
		if (!draft || !dirty) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			const perms = permissionsToXml(draft.permissions, draft.fullAccess);
			await api.putRawXml(
				`/xml/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(draft.id)}`,
				`<User id="${escapeXml(draft.id)}">${perms}</User>`,
			);
			await reload();
			setNotice("Berechtigungen gespeichert.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const addUser = async () => {
		const id = newId.trim();
		if (!id) {
			setNotice("Benutzername fehlt.");
			return;
		}
		if (users.some((user) => user.id === id)) {
			setSelectedId(id);
			setNewId("");
			setNotice(`„${id}“ ist bereits zugeordnet — Berechtigungen unten anpassen.`);
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			// Nur POST: Zuordnung. Permissions speichern ist ein eigener Schritt.
			await api.postRawXml(
				`/xml/tenants/${encodeURIComponent(tenantId)}/users`,
				`<User id="${escapeXml(id)}"/>`,
			);
			setNewId("");
			await reload();
			setSelectedId(id);
			setNotice("Benutzer zugeordnet.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const removeUser = async (id: string) => {
		if (!window.confirm(`Benutzer „${id}“ aus diesem Tenant entfernen?`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.deleteRaw(`/xml/tenants/${encodeURIComponent(tenantId)}/users/${encodeURIComponent(id)}`);
			await reload();
			setNotice("Benutzer entfernt.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const setModuleRights = (type: string, flag: PermissionFlag, on: boolean) => {
		if (!draft || draft.fullAccess) {
			return;
		}
		const current = draft.permissions.find((item) => item.type === type && !item.id)?.rights || [];
		setDraft({
			...draft,
			permissions: upsertPermission(draft.permissions, type, undefined, toggleFlag(current, flag, on)),
		});
		setDirty(true);
	};

	const setBankRights = (type: "bankdetails" | "bankmovements", kto: string, flag: PermissionFlag, on: boolean) => {
		if (!draft || draft.fullAccess) {
			return;
		}
		const current = draft.permissions.find((item) => item.type === type && item.id === kto)?.rights || [];
		setDraft({
			...draft,
			permissions: upsertPermission(draft.permissions, type, kto, toggleFlag(current, flag, on)),
		});
		setDirty(true);
	};

	const moduleRights = (type: string) => draft?.permissions.find((item) => item.type === type && !item.id)?.rights || [];
	const bankRights = (type: string, kto: string) => draft?.permissions.find((item) => item.type === type && item.id === kto)?.rights || [];

	const reapplyRights = async () => {
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(`/xml/tenants/${encodeURIComponent(tenantId)}/permissions`);
			await reload();
			setNotice("Benutzerrechte neu gesetzt (Gruppe/SM synchronisiert).");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	return (
		<section className="tenant-display tenant-users">
			<h2>Benutzerverwaltung</h2>
			<p className="tenant-display-note">Bestehende Benutzer dem Tenant zuordnen und Permissions setzen. Anlage/Passwort nur durch Docman-Admin (DBA).</p>
			<div className="folder-admin-add">
				<label>
					Benutzer zuordnen
					<input value={newId} disabled={busy} placeholder="benutzer.name" onChange={(event) => setNewId(event.target.value)} />
				</label>
				<button type="button" disabled={busy || !newId.trim()} onClick={() => { void addUser(); }}>Hinzufügen</button>
			</div>
			<table className="folder-admin-table">
				<thead>
					<tr>
						<th>Benutzer</th>
						<th>Status</th>
						<th>Aktionen</th>
					</tr>
				</thead>
				<tbody>
					{users.map((user) => (
						<tr key={user.id} className={selectedId === user.id ? "is-selected" : undefined}>
							<td>
								<button type="button" className="linkish" disabled={busy} onClick={() => setSelectedId(user.id)}>{user.id}</button>
							</td>
							<td>{user.enabled == null ? "—" : user.enabled ? "aktiv" : "deaktiviert"}{user.fullAccess ? " · Vollzugriff" : ""}</td>
							<td className="folder-admin-actions">
								<button type="button" disabled={busy} onClick={() => setSelectedId(user.id)}>Berechtigungen</button>
								<button type="button" disabled={busy} onClick={() => { void removeUser(user.id); }}>Entfernen</button>
							</td>
						</tr>
					))}
					{users.length === 0 ? <tr><td colSpan={3}>Keine Benutzer zugeordnet.</td></tr> : null}
				</tbody>
			</table>

			{draft ? (
				<div className="tenant-user-permissions">
					<h3>Permissions für {draft.id}</h3>
					<label className="tenant-wide">
						<input
							type="checkbox"
							checked={draft.fullAccess}
							disabled={busy}
							onChange={(event) => {
								setDraft({ ...draft, fullAccess: event.target.checked, permissions: event.target.checked ? [] : draft.permissions });
								setDirty(true);
							}}
						/>
						{" "}Vollzugriff (keine expliziten Permissions = alles erlaubt)
					</label>
					{!draft.fullAccess ? (
						<>
							<table className="folder-admin-table">
								<thead>
									<tr>
										<th>Bereich</th>
										{PERMISSION_FLAGS.map((flag) => <th key={flag}>{flag}</th>)}
									</tr>
								</thead>
								<tbody>
									{MODULE_PERMISSION_TYPES.map((module) => {
										const rights = moduleRights(module.type);
										return (
											<tr key={module.type}>
												<td>{module.label}</td>
												{PERMISSION_FLAGS.map((flag) => (
													<td key={flag}>
														<input
															type="checkbox"
															checked={rights.includes(flag)}
															disabled={busy}
															onChange={(event) => setModuleRights(module.type, flag, event.target.checked)}
														/>
													</td>
												))}
											</tr>
										);
									})}
								</tbody>
							</table>
							{bankKtos.length > 0 ? (
								<>
									<h4>Bankkonten</h4>
									<table className="folder-admin-table">
										<thead>
											<tr>
												<th>Konto</th>
												<th>Art</th>
												{PERMISSION_FLAGS.map((flag) => <th key={flag}>{flag}</th>)}
											</tr>
										</thead>
										<tbody>
											{bankKtos.flatMap((kto) => (
												(["bankdetails", "bankmovements"] as const).map((type) => {
													const rights = bankRights(type, kto);
													return (
														<tr key={`${kto}-${type}`}>
															<td>{kto}</td>
															<td>{type === "bankdetails" ? "Stammdaten" : "Bewegungen"}</td>
															{PERMISSION_FLAGS.map((flag) => (
																<td key={flag}>
																	<input
																		type="checkbox"
																		checked={rights.includes(flag)}
																		disabled={busy}
																		onChange={(event) => setBankRights(type, kto, flag, event.target.checked)}
																	/>
																</td>
															))}
														</tr>
													);
												})
											))}
										</tbody>
									</table>
								</>
							) : (
								<p className="tenant-display-note">Keine Bankkonten bekannt (Union über Jahre erscheint nach Jahr-Laden).</p>
							)}
						</>
					) : null}
					<div className="tenant-actions">
						<button type="button" disabled={busy || !dirty} onClick={() => { void saveDraft(); }}>Berechtigungen speichern</button>
						{draft.fullAccess ? null : <p className="tenant-display-note">Aktuell: {draft.permissions.map((item) => `${item.type}${item.id ? `:${item.id}` : ""}=${formatRights(item.rights)}`).join(" · ") || "(leer)"}</p>}
						<button type="button" disabled={busy} onClick={() => { void reapplyRights(); }}>Benutzerrechte neu setzen</button>
					</div>
				</div>
			) : (
				<div className="tenant-actions">
					<button type="button" disabled={busy} onClick={() => { void reapplyRights(); }}>Benutzerrechte neu setzen</button>
				</div>
			)}
			{notice ? <p className="tenant-display-note">{notice}</p> : null}
		</section>
	);
};

export default TenantUserSettings;
