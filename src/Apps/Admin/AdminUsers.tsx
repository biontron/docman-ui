import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../../lib/api";
import { escapeXml } from "../../lib/permissions";
import { reportFailure } from "../../lib/statusMessage";

type AdminUser = {
	id: string;
	enabled: boolean;
	groups: string[];
};


function usersFromXml(xml: string): AdminUser[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.documentElement.children)
		.filter((node) => node.localName === "User")
		.map((node) => ({
			id: node.getAttribute("id") || "",
			enabled: node.getAttribute("enabled") !== "false",
			groups: Array.from(node.getElementsByTagName("Group")).map((group) => group.getAttribute("id") || "").filter(Boolean),
		}))
		.filter((user) => user.id);
}

const AdminUsers: React.FC = () => {
	const { lang } = useParams();
	const [users, setUsers] = useState<AdminUser[]>([]);
	const [newId, setNewId] = useState("");
	const [newPassword, setNewPassword] = useState("");
	const [resetFor, setResetFor] = useState<string | null>(null);
	const [resetPassword, setResetPassword] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [forbidden, setForbidden] = useState(false);

	const reload = async () => {
		const xml = await api.getText("/xml/admin/users");
		setUsers(usersFromXml(xml));
		setForbidden(false);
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

	const createUser = async () => {
		const id = newId.trim();
		if (!id || !newPassword) {
			setNotice("Benutzername und Passwort sind Pflicht.");
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postRawXml(
				"/xml/admin/users",
				`<User id="${escapeXml(id)}"><Password>${escapeXml(newPassword)}</Password></User>`,
			);
			setNewId("");
			setNewPassword("");
			await reload();
			setNotice("Benutzer angelegt.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const setEnabled = async (id: string, enabled: boolean) => {
		setBusy(true);
		setNotice("");
		try {
			await api.putRawXml(
				`/xml/admin/users/${encodeURIComponent(id)}`,
				`<User id="${escapeXml(id)}" enabled="${enabled}"/>`,
			);
			await reload();
			setNotice(enabled ? "Benutzer aktiviert." : "Benutzer deaktiviert.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const resetPwd = async () => {
		if (!resetFor || !resetPassword) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.putRawXml(
				`/xml/admin/users/${encodeURIComponent(resetFor)}`,
				`<User id="${escapeXml(resetFor)}"><Password>${escapeXml(resetPassword)}</Password></User>`,
			);
			setResetFor(null);
			setResetPassword("");
			setNotice("Passwort gesetzt.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const deleteUser = async (id: string) => {
		if (!window.confirm(`Benutzer „${id}“ endgültig löschen? Nur möglich ohne Tenant-Mitgliedschaft.`)) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.deleteRaw(`/xml/admin/users/${encodeURIComponent(id)}`);
			await reload();
			setNotice("Benutzer gelöscht.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	if (forbidden) {
		return (
			<section className="tenant-display">
				<h2>Admin / Benutzer</h2>
				<p className="tenant-display-note">Nur Docman-Admin (DBA) hat Zugriff.</p>
				<p><Link to={`/${lang || "de"}`}>Zur Übersicht</Link></p>
			</section>
		);
	}

	return (
		<section className="tenant-display admin-users">
			<h2>Admin / Benutzer</h2>
			<p className="tenant-display-note">Globale Accounts anlegen, deaktivieren, löschen und Passwort setzen (nur DBA).</p>
			<p>
				<Link to={`/${lang || "de"}/admin/tenants`}>Admin / Mandanten</Link>
				{" · "}
				<Link to={`/${lang || "de"}/admin/setup`}>Admin / Setup</Link>
			</p>
			<div className="folder-admin-add">
				<label>
					Neuer Benutzer
					<input value={newId} disabled={busy} onChange={(event) => setNewId(event.target.value)} />
				</label>
				<label>
					Passwort
					<input type="password" value={newPassword} disabled={busy} autoComplete="new-password" onChange={(event) => setNewPassword(event.target.value)} />
				</label>
				<button type="button" disabled={busy || !newId.trim() || !newPassword} onClick={() => { void createUser(); }}>Anlegen</button>
			</div>
			<table className="folder-admin-table">
				<thead>
					<tr>
						<th>Benutzer</th>
						<th>Status</th>
						<th>Gruppen</th>
						<th>Aktionen</th>
					</tr>
				</thead>
				<tbody>
					{users.map((user) => (
						<tr key={user.id}>
							<td>{user.id}</td>
							<td>{user.enabled ? "aktiv" : "deaktiviert"}</td>
							<td>{user.groups.join(", ")}</td>
							<td className="folder-admin-actions">
								<button type="button" disabled={busy} onClick={() => { void setEnabled(user.id, !user.enabled); }}>
									{user.enabled ? "Deaktivieren" : "Aktivieren"}
								</button>
								<button type="button" disabled={busy} onClick={() => { setResetFor(user.id); setResetPassword(""); }}>Passwort</button>
								<button type="button" disabled={busy} onClick={() => { void deleteUser(user.id); }}>Löschen</button>
							</td>
						</tr>
					))}
				</tbody>
			</table>
			{resetFor ? (
				<div className="folder-admin-add">
					<label>
						Neues Passwort für {resetFor}
						<input type="password" value={resetPassword} disabled={busy} autoComplete="new-password" onChange={(event) => setResetPassword(event.target.value)} />
					</label>
					<button type="button" disabled={busy || !resetPassword} onClick={() => { void resetPwd(); }}>Speichern</button>
					<button type="button" disabled={busy} onClick={() => setResetFor(null)}>Abbrechen</button>
				</div>
			) : null}
			{notice ? <p className="tenant-display-note">{notice}</p> : null}
		</section>
	);
};

export default AdminUsers;
