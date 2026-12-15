import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../../lib/api";
import { reportFailure } from "../../lib/statusMessage";

type SetupTab = "intelligence" | "hbci" | "demo" | "initialize";

function attr(xml: string, element: string, name: string): string {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const node = doc.getElementsByTagName(element)[0];
	return node?.getAttribute(name) || "";
}

const AdminSetup: React.FC = () => {
	const { lang } = useParams();
	const [tab, setTab] = useState<SetupTab>("intelligence");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [forbidden, setForbidden] = useState(false);
	const [diInstalled, setDiInstalled] = useState("");
	const [diScheduled, setDiScheduled] = useState("");
	const [diVersion, setDiVersion] = useState("");
	const [hbciInstalled, setHbciInstalled] = useState("");
	const [hbciXar, setHbciXar] = useState("");
	const [hbciNotice, setHbciNotice] = useState("");
	const [demoYear, setDemoYear] = useState(String(new Date().getFullYear()));

	const loadIntelligence = async () => {
		try {
			const di = await api.getText("/xml/setup/document-intelligence", true);
			setDiInstalled(attr(di, "DocumentIntelligenceSetup", "installed"));
			setDiScheduled(attr(di, "DocumentIntelligenceSetup", "scheduled"));
			setDiVersion(attr(di, "DocumentIntelligenceSetup", "version"));
		} catch {
			setDiInstalled("");
			setDiScheduled("");
			setDiVersion("");
		}
	};

	const loadHbci = async () => {
		try {
			const hbci = await api.getText("/xml/setup/hbci/module", true);
			setHbciInstalled(attr(hbci, "HbciModule", "installed"));
			setHbciXar(attr(hbci, "HbciModule", "latest-xar"));
			setHbciNotice("");
			setForbidden(false);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			setHbciInstalled("");
			setHbciXar("");
			if (/403|Forbidden|dba/i.test(message)) {
				setForbidden(true);
			} else {
				setHbciNotice(message);
			}
		}
	};

	useEffect(() => {
		let cancelled = false;
		setBusy(true);
		loadIntelligence().finally(() => {
			if (!cancelled) {
				setBusy(false);
			}
		});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (tab !== "hbci") {
			return;
		}
		let cancelled = false;
		setBusy(true);
		loadHbci().finally(() => {
			if (!cancelled) {
				setBusy(false);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [tab]);

	const run = async (label: string, action: () => Promise<string>) => {
		setBusy(true);
		setNotice("");
		try {
			await action();
			if (tab === "hbci") {
				await loadHbci();
			} else if (tab === "intelligence") {
				await loadIntelligence();
			}
			setNotice(`${label} abgeschlossen.`);
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	if (forbidden) {
		return (
			<section className="tenant-display">
				<h2>Setup</h2>
				<p className="tenant-display-note">Nur Docman-Admin (DBA) hat Zugriff.</p>
				<p><Link to={`/${lang || "de"}`}>Zur Übersicht</Link></p>
			</section>
		);
	}

	return (
		<div className="tenant-settings admin-setup">
			<h2>Setup</h2>
			<p className="tenant-display-note">
				Appweite Einrichtung, nur für Docman-Admin. Die Auftragsqueue eines Mandanten liegt unter dessen Einstellungen → Dokumentenintelligenz.
			</p>
			<p>
				<Link to={`/${lang || "de"}/admin/tenants`}>Admin / Mandanten</Link>
				{" · "}
				<Link to={`/${lang || "de"}/admin/users`}>Admin / Benutzer</Link>
			</p>
			<div className="module-tabbar">
				<div className="module-tabs" role="tablist" aria-label="Setup">
					<button type="button" role="tab" aria-selected={tab === "intelligence"} className={`tab-button tab-kind-base${tab === "intelligence" ? " active" : ""}`} onClick={() => setTab("intelligence")}>Dokumentenintelligenz</button>
					<button type="button" role="tab" aria-selected={tab === "hbci"} className={`tab-button tab-kind-base${tab === "hbci" ? " active" : ""}`} onClick={() => setTab("hbci")}>FinTS / HBCI</button>
					<button type="button" role="tab" aria-selected={tab === "demo"} className={`tab-button tab-kind-base${tab === "demo" ? " active" : ""}`} onClick={() => setTab("demo")}>Demo-Mandant</button>
					<button type="button" role="tab" aria-selected={tab === "initialize"} className={`tab-button tab-kind-base${tab === "initialize" ? " active" : ""}`} onClick={() => setTab("initialize")}>Initialisierung</button>
				</div>
			</div>
			<div className="tenant-settings-panel module-frame">
				{tab === "intelligence" ? (
					<>
						<h3>Programm</h3>
						<p className="tenant-display-note">
							Installieren legt das Leseprogramm auf den Server und setzt den Marker.
							Deinstallieren nimmt das Programm aus dem Betrieb. Bereits gelesene Belege bleiben erhalten.
						</p>
						<p className="tenant-display-note">Installiert: {diInstalled || "—"} · Version: {diVersion || "—"}</p>
						<div className="folder-admin-add">
							<button type="button" disabled={busy} onClick={() => { void run("Installieren", () => api.postEmpty("/xml/setup/document-intelligence")); }}>Installieren</button>
							<button type="button" disabled={busy} onClick={() => { void run("Deinstallieren", () => api.deleteRaw("/xml/setup/document-intelligence")); }}>Deinstallieren</button>
						</div>

						<h3>Scheduler</h3>
						<p className="tenant-display-note">
							Ein Hintergrundjob arbeitet die Auftragsqueues aller Mandanten nacheinander ab.
							Starten und Stoppen gilt für diesen gemeinsamen Job, nicht für einen einzelnen Mandanten.
						</p>
						<p className="tenant-display-note">Scheduler: {diScheduled || "—"}</p>
						<div className="folder-admin-add">
							<button type="button" disabled={busy} onClick={() => { void run("Scheduler starten", () => api.postEmpty("/xml/setup/document-intelligence/schedule")); }}>Scheduler starten</button>
							<button type="button" disabled={busy} onClick={() => { void run("Scheduler stoppen", () => api.deleteRaw("/xml/setup/document-intelligence/schedule")); }}>Scheduler stoppen</button>
						</div>
					</>
				) : null}

				{tab === "hbci" ? (
					<>
						<h3>FinTS / HBCI-Modul</h3>
						<p className="tenant-display-note">
							Installieren spielt die hbci4java-Bibliothek ein oder ersetzt sie durch das neueste Paket.
							Deinstallieren entfernt nur diese Bibliothek. Gespeicherte Bankzugänge bleiben liegen.
						</p>
						<p className="tenant-display-note">Installiert: {hbciInstalled || "—"} · Paket: {hbciXar || "—"}</p>
						{hbciNotice ? <p className="tenant-display-note">{hbciNotice}</p> : null}
						<div className="folder-admin-add">
							<button type="button" disabled={busy} onClick={() => { void run("HBCI installieren", () => api.postEmpty("/xml/setup/hbci/module")); }}>Installieren / Update</button>
							<button type="button" disabled={busy} onClick={() => { void run("HBCI deinstallieren", () => api.deleteRaw("/xml/setup/hbci/module")); }}>Deinstallieren</button>
						</div>
					</>
				) : null}

				{tab === "demo" ? (
					<>
						<h3>Demo-Mandant</h3>
						<p className="tenant-display-note">
							Legt den Demo-Mandanten für das angegebene Jahr neu an. Vorhandene Demo-Daten dieses Jahres werden dabei ersetzt.
						</p>
						<div className="folder-admin-add">
							<label>
								Jahr
								<input value={demoYear} disabled={busy} onChange={(event) => setDemoYear(event.target.value)} />
							</label>
							<button
								type="button"
								disabled={busy || !/^\d{4}$/.test(demoYear.trim())}
								onClick={() => {
									void run("Demo anlegen", () => api.postEmpty(`/xml/setup/demo?year=${encodeURIComponent(demoYear.trim())}`));
								}}
							>
								Demo neu anlegen
							</button>
						</div>
					</>
				) : null}

				{tab === "initialize" ? (
					<>
						<h3>Docman initialisieren</h3>
						<p className="tenant-display-note">
							Setzt Basis-Rechte, registriert die REST-Schnittstellen und schreibt die Index-Konfiguration.
							Es wird nichts neu indiziert und weder Dokumentenintelligenz noch HBCI installiert.
						</p>
						<div className="folder-admin-add">
							<button
								type="button"
								disabled={busy}
								onClick={() => {
									if (!window.confirm("initialize.xqy jetzt ausführen?")) {
										return;
									}
									void run("Initialize", () => api.initializeDocman());
								}}
							>
								Initialize ausführen
							</button>
						</div>
					</>
				) : null}

				{notice ? <p className="tenant-display-note">{notice}</p> : null}
			</div>
		</div>
	);
};

export default AdminSetup;
