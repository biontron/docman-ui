import React, { useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { observer } from "mobx-react-lite";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useTenantPermissions } from "../../lib/useTenantPermissions";
import { useRouteParams } from "../../lib/routeParams";
import { canGoBack, previousScreen, rememberScreen } from "../../lib/screenHistory";

const AppMenu: React.FC = observer(() => {
	const navigate = useNavigate();
	const location = useLocation();
	const { lang, tenantId, yearId } = useRouteParams();
	const rootStore = useContext(RootStoreContext);
	const [backReady, setBackReady] = useState(canGoBack());
	const routeLang = lang || rootStore?.i18nStore.lang || "de";
	const hidden = /\/(login|logout)$/.test(location.pathname);
	// Ohne Tenant: nur Konto (/users/me). Mit Tenant: zusätzlich Mandantenrechte.
	const { can, isDba, ready } = useTenantPermissions(tenantId);

	useEffect(() => {
		rememberScreen(`${location.pathname}${location.search}`);
		setBackReady(canGoBack());
	}, [location.pathname, location.search]);

	if (hidden) {
		return null;
	}

	const portal = tenantId && yearId ? `/${routeLang}/${tenantId}/${yearId}` : "";
	const here = location.pathname.replace(/\/$/, "") || "/";
	const portalActive = portal !== "" && here !== portal;
	const onTenantList = here === `/${routeLang}`;
	const onTenantYears = Boolean(tenantId && !yearId && here === `/${routeLang}/${tenantId}`);
	const onPortal = Boolean(portal && here === portal);
	const onMatchings = Boolean(portal && here === `${portal}/matchings`);
	const onBanks = Boolean(portal && (here === `${portal}/banks` || here.startsWith(`${portal}/banks/`)));
	const settings = onPortal
		? {
			href: `${portal}/settings`,
			allowed: ready && (can("year_settings", "SEE") || can("banking", "SEE")),
		}
		: onTenantYears
			? {
				href: `/${routeLang}/${tenantId}/settings`,
				allowed: ready && (isDba || can("tenant_settings", "SEE") || can("email", "SEE") || can("user-access", "SEE")),
			}
			: onTenantList
				? {
					href: `/${routeLang}/admin/tenants`,
					allowed: ready && isDba,
				}
				: onMatchings
					? {
						href: `${portal}/matchings/setting`,
						allowed: ready && (can("year_settings", "SEE") || can("banking", "SEE")),
					}
					: onBanks
						? {
							href: `${portal}/settings/banks`,
							allowed: ready && (can("year_settings", "SEE") || can("banking", "SEE")),
						}
						: null;
	const menuLinks: Array<{ href: string; label: string }> = [];
	if (tenantId && yearId && here.endsWith("/transfer")) {
		menuLinks.push({ href: `${portal}/binders/enter`, label: "Vorgänge" });
	}
	if (tenantId && yearId && here.endsWith("/bookings/accounts")) {
		menuLinks.push({ href: `${portal}/bookings/refresh`, label: "Summen & Salden aktualisieren" });
	}

	const goBack = () => {
		const target = previousScreen();
		setBackReady(canGoBack());
		if (target) {
			navigate(target);
		}
	};

	return (
		<nav className="app-menu" aria-label="Hauptmenü">
			<div className="app-menu-group">
				<a href={`/${routeLang}`}>Mandanten</a>
				{portalActive ? (
					<a href={portal}>Portalseite</a>
				) : (
					<button type="button" className="app-menu-link" disabled>Portalseite</button>
				)}
				<button type="button" className="app-menu-link" disabled={!backReady} onClick={goBack}>Zurück</button>
			</div>
			{settings || menuLinks.length > 0 ? (
				<div className="app-menu-group">
					{settings ? (
						settings.allowed ? (
							<a href={settings.href}>Einstellungen</a>
						) : (
							<button type="button" className="app-menu-link" disabled>Einstellungen</button>
						)
					) : null}
					{menuLinks.map((link) => (
						<a key={`${link.label}-${link.href}`} href={link.href}>{link.label}</a>
					))}
				</div>
			) : null}
		</nav>
	);
});

export default AppMenu;
