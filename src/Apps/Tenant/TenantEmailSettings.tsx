import React, { useEffect, useState } from "react";
import api from "../../lib/api";
import { reportFailure } from "../../lib/statusMessage";

export type TlsMode = "tls" | "starttls" | "none";

function element(parent: Element, name: string): Element {
	const found = Array.from(parent.children).find((node) => node.localName === name);
	if (found) {
		return found;
	}
	const created = parent.ownerDocument!.createElement(name);
	parent.appendChild(created);
	return created;
}

function textChild(parent: Element | null, name: string): string {
	if (!parent) {
		return "";
	}
	return Array.from(parent.children).find((node) => node.localName === name)?.textContent?.trim() || "";
}


function defaultPort(mode: TlsMode): string {
	return mode === "tls" ? "993" : "143";
}

const TenantEmailSettings: React.FC<{ tenantId: string }> = ({ tenantId }) => {
	const [hostname, setHostname] = useState("");
	const [port, setPort] = useState("993");
	const [tlsMode, setTlsMode] = useState<TlsMode>("tls");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [passwordSet, setPasswordSet] = useState(false);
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
			const email = Array.from(doc.documentElement.children).find((node) => node.localName === "EmailAccount") || null;
			const modeRaw = textChild(email, "TlsMode").toLowerCase();
			const mode: TlsMode = modeRaw === "starttls" || modeRaw === "none" ? modeRaw : "tls";
			const storedPort = textChild(email, "Port");
			const storedPassword = textChild(email, "Password");
			setHostname(textChild(email, "Hostname"));
			setPort(storedPort || defaultPort(mode));
			setTlsMode(mode);
			setUsername(textChild(email, "Username"));
			setPassword("");
			setPasswordSet(Boolean(storedPassword));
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

	const onTlsChange = (mode: TlsMode) => {
		setTlsMode(mode);
		setPort((current) => {
			if (current === "993" || current === "143" || current === "") {
				return defaultPort(mode);
			}
			return current;
		});
		setSaved(false);
	};

	const save = async () => {
		if (!hostname.trim()) {
			setNotice("Hostname fehlt.");
			setSaved(false);
			return;
		}
		if (!username.trim()) {
			setNotice("Benutzername fehlt.");
			setSaved(false);
			return;
		}
		const portNumber = Number(port);
		if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
			setNotice("Port muss eine Zahl zwischen 1 und 65535 sein.");
			setSaved(false);
			return;
		}
		if (!passwordSet && !password.trim()) {
			setNotice("Passwort fehlt.");
			setSaved(false);
			return;
		}
		setSaving(true);
		setNotice("");
		try {
			const current = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`);
			const doc = new DOMParser().parseFromString(current, "application/xml");
			let email = Array.from(doc.documentElement.children).find((node) => node.localName === "EmailAccount");
			if (!email) {
				email = doc.createElement("EmailAccount");
				doc.documentElement.appendChild(email);
			}
			element(email, "Hostname").textContent = hostname.trim();
			element(email, "Port").textContent = String(portNumber);
			element(email, "TlsMode").textContent = tlsMode;
			element(email, "Username").textContent = username.trim();
			element(email, "Password").textContent = password.trim() ? password : (passwordSet ? "********" : "");
			await api.putRawXml(`/xml/tenants/${encodeURIComponent(tenantId)}`, new XMLSerializer().serializeToString(doc));
			setPassword("");
			setPasswordSet(true);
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
		<section className="tenant-display tenant-email">
			<h2>E-Mail-Zugang</h2>
			{!ready && !notice ? <p className="tenant-display-note">Einstellungen werden geladen.</p> : null}
			<label className="tenant-wide">
				Hostname
				<input
					value={hostname}
					disabled={!ready || saving}
					autoComplete="off"
					placeholder="imap.example.com"
					onChange={(event) => { setHostname(event.target.value); setSaved(false); }}
				/>
			</label>
			<label>
				Port
				<input
					value={port}
					inputMode="numeric"
					disabled={!ready || saving}
					onChange={(event) => { setPort(event.target.value); setSaved(false); }}
				/>
			</label>
			<label>
				Verschlüsselung
				<select
					value={tlsMode}
					disabled={!ready || saving}
					onChange={(event) => onTlsChange(event.target.value as TlsMode)}
				>
					<option value="tls">TLS (IMAPS)</option>
					<option value="starttls">StartTLS</option>
					<option value="none">ohne TLS</option>
				</select>
			</label>
			<label className="tenant-wide">
				Benutzername
				<input
					value={username}
					disabled={!ready || saving}
					autoComplete="username"
					onChange={(event) => { setUsername(event.target.value); setSaved(false); }}
				/>
			</label>
			<label className="tenant-wide">
				Passwort
				<input
					type="password"
					value={password}
					disabled={!ready || saving}
					autoComplete="new-password"
					placeholder={passwordSet ? "•••••••• (leer lassen = unverändert)" : ""}
					onChange={(event) => { setPassword(event.target.value); setSaved(false); }}
				/>
			</label>
			<div className="tenant-actions">
				<button type="button" disabled={!ready || saving} onClick={() => { void save(); }}>
					{saving ? "Speichern…" : "Speichern"}
				</button>
				{notice ? <p className={`tenant-display-note${saved ? " is-ok" : ""}`}>{notice}</p> : null}
			</div>
		</section>
	);
};

export default TenantEmailSettings;
