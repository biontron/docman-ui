import React, { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import TenantGeneralSettings from "./TenantGeneralSettings";
import TenantDisplayOptions from "./TenantDisplayOptions";
import TenantEmailSettings from "./TenantEmailSettings";
import TenantNewYearSettings from "./TenantNewYearSettings";
import TenantUserSettings from "./TenantUserSettings";
import TenantMaintenanceSettings from "./TenantMaintenanceSettings";
import api from "../../lib/api";
import { useTenantPermissions } from "../../lib/useTenantPermissions";

type SettingsTab = "general" | "display" | "email" | "year" | "users" | "maintenance";

function tabFromQuery(value: string | null): SettingsTab {
	if (value === "display" || value === "email" || value === "year" || value === "users" || value === "maintenance") {
		return value;
	}
	return "general";
}

const TenantSettings: React.FC = () => {
	const { tenantId } = useParams();
	const [searchParams] = useSearchParams();
	const { can, isDba, ready } = useTenantPermissions(tenantId);
	const [tab, setTab] = useState<SettingsTab>(() => tabFromQuery(searchParams.get("tab")));
	const [bankKtos, setBankKtos] = useState<string[]>([]);

	useEffect(() => {
		if (!tenantId) {
			return;
		}
		let cancelled = false;
		api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`)
			.then(async () => {
				const yearsXml = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}/years`);
				const doc = new DOMParser().parseFromString(yearsXml, "application/xml");
				const years = Array.from(doc.getElementsByTagName("Year"))
					.map((node) => node.textContent?.trim() || "")
					.filter(Boolean)
					.slice(0, 5);
				const ktos = new Set<string>();
				for (const year of years) {
					try {
						const banksXml = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}/years/${year}/banks`);
						const banksDoc = new DOMParser().parseFromString(banksXml, "application/xml");
						Array.from(banksDoc.getElementsByTagName("BankAccount")).forEach((bank) => {
							const kto = bank.getAttribute("kto");
							if (kto) {
								ktos.add(kto);
							}
						});
					} catch {
						/* ignore year without banks */
					}
				}
				if (!cancelled) {
					setBankKtos(Array.from(ktos).sort((a, b) => a.localeCompare(b, "de")));
				}
			})
			.catch(() => {
				if (!cancelled) {
					setBankKtos([]);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId]);

	if (!tenantId) {
		return <div>Tenant ID is missing.</div>;
	}

	const showGeneral = isDba || can("tenant_settings", "SEE");
	const showEmail = isDba || can("email", "SEE");
	const showUsers = isDba || can("user-access", "SEE");
	const showMaintenance = isDba || can("tenant_settings", "CHANGE");
	const active: SettingsTab =
		tab === "email" && !showEmail ? "general"
			: tab === "users" && !showUsers ? "general"
				: tab === "maintenance" && !showMaintenance ? "general"
					: tab === "general" && !showGeneral && showUsers ? "users"
						: tab;

	return (
		<div className="tenant-settings">
			<div className="module-tabbar">
				<div className="module-tabs" role="tablist" aria-label="Mandanten-Einstellungen">
					{showGeneral ? <button type="button" role="tab" aria-selected={active === "general"} className={`tab-button tab-kind-base${active === "general" ? " active" : ""}`} onClick={() => setTab("general")}>Allgemein</button> : null}
					{showGeneral ? <button type="button" role="tab" aria-selected={active === "display"} className={`tab-button tab-kind-base${active === "display" ? " active" : ""}`} onClick={() => setTab("display")}>Anzeige</button> : null}
					{showEmail ? <button type="button" role="tab" aria-selected={active === "email"} className={`tab-button tab-kind-base${active === "email" ? " active" : ""}`} onClick={() => setTab("email")}>E-Mail</button> : null}
					{showGeneral ? <button type="button" role="tab" aria-selected={active === "year"} className={`tab-button tab-kind-base${active === "year" ? " active" : ""}`} onClick={() => setTab("year")}>Neues Jahr</button> : null}
					{showUsers ? <button type="button" role="tab" aria-selected={active === "users"} className={`tab-button tab-kind-base${active === "users" ? " active" : ""}`} onClick={() => setTab("users")}>Benutzerverwaltung</button> : null}
					{showMaintenance ? <button type="button" role="tab" aria-selected={active === "maintenance"} className={`tab-button tab-kind-base${active === "maintenance" ? " active" : ""}`} onClick={() => setTab("maintenance")}>Dokumentenintelligenz</button> : null}
				</div>
			</div>
			<div className="tenant-settings-panel module-frame">
				{!ready ? <p className="tenant-display-note">Berechtigungen werden geladen.</p> : null}
				{active === "general" && showGeneral ? <TenantGeneralSettings tenantId={tenantId} /> : null}
				{active === "display" && showGeneral ? <TenantDisplayOptions tenantId={tenantId} /> : null}
				{active === "email" && showEmail ? <TenantEmailSettings tenantId={tenantId} /> : null}
				{active === "year" && showGeneral ? <TenantNewYearSettings tenantId={tenantId} /> : null}
				{active === "users" && showUsers ? <TenantUserSettings tenantId={tenantId} bankKtos={bankKtos} /> : null}
				{active === "maintenance" && showMaintenance ? <TenantMaintenanceSettings tenantId={tenantId} /> : null}
			</div>
		</div>
	);
};

export default TenantSettings;
