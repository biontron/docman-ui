import React from "react";
import { NavLink, Navigate, useLocation, useParams } from "react-router-dom";
import YearFolderSettings from "./YearFolderSettings";
import YearBankSettings from "./YearBankSettings";
import { useTenantPermissions } from "../../lib/useTenantPermissions";

type YearSettingsTab = "folders" | "banks";

function tabFromPath(pathname: string): YearSettingsTab {
	if (pathname.includes("/settings/banks")) {
		return "banks";
	}
	return "folders";
}

const YearSettings: React.FC = () => {
	const { lang, tenantId, yearId } = useParams();
	const location = useLocation();
	const { can, ready } = useTenantPermissions(tenantId);
	if (!lang || !tenantId || !yearId) {
		return <div>Jahr fehlt.</div>;
	}
	const base = `/${lang}/${tenantId}/${yearId}/settings`;
	const showFolders = can("year_settings", "SEE");
	const showBanks = can("year_settings", "SEE") || can("banking", "SEE");
	if (!ready) {
		return <p className="tenant-display-note">Berechtigungen werden geladen.</p>;
	}
	if (!showFolders && !showBanks) {
		return <p className="tenant-display-note">Keine Berechtigung für Jahreinstellungen.</p>;
	}
	const requested = tabFromPath(location.pathname);
	const allowed: YearSettingsTab =
		requested === "banks" && showBanks ? "banks"
			: requested === "folders" && showFolders ? "folders"
				: showFolders ? "folders"
					: "banks";
	if (location.pathname.replace(/\/$/, "").endsWith("/settings") || requested !== allowed) {
		return <Navigate to={`${base}/${allowed}`} replace />;
	}
	return (
		<div className="tenant-settings year-settings">
			<div className="module-tabbar">
				<div className="module-tabs" role="tablist" aria-label="Jahreinstellungen">
					{showFolders ? (
						<NavLink to={`${base}/folders`} className={({ isActive }) => `tab-button tab-kind-base${isActive ? " active" : ""}`} role="tab">
							Ordnerverwaltung
						</NavLink>
					) : null}
					{showBanks ? (
						<NavLink to={`${base}/banks`} className={({ isActive }) => `tab-button tab-kind-base${isActive ? " active" : ""}`} role="tab">
							Bankverbindungen
						</NavLink>
					) : null}
				</div>
			</div>
			<div className="tenant-settings-panel module-frame">
				{allowed === "folders" ? <YearFolderSettings /> : null}
				{allowed === "banks" ? <YearBankSettings /> : null}
			</div>
		</div>
	);
};

export default YearSettings;
