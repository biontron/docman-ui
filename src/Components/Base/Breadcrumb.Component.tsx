/*
	========================================================================
	LICENSE AGREEMENT:
	This software is distributed WITHOUT ANY WARRANTY and without even the
	implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
	========================================================================
	This copy of an ISR (a kind of extended InfraStructure Repository)
	is licensed under the Affero General Public License (AGPL) v3
	("the License"). See the License for details about distribution rights,
	modification and transformation of it.

	========================================================================
	All rights reserved by bintellix GmbH, Germany
	========================================================================
*/

import React, { useContext, useEffect, useState } from "react";
import { Breadcrumb, Dropdown, MenuProps, Spin, Row, Col, Space, Menu } from "antd";
import { useNavigate, useMatches, useLocation } from "react-router-dom";
import { useRouteParams } from "../../lib/routeParams";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import authStore from "../../Stores/Auth.Store";
import { useLangtext } from "../../lib/common";
import { clearTenantYearData, clearYearScopedData } from "../../lib/tenantScope";
import { observer } from "mobx-react-lite";
import { UserOutlined, LoginOutlined, LogoutOutlined } from "@ant-design/icons";
import RestStatusButton from "../Rest/RestOverview";
import AppMenu from "./AppMenu";

// Definieren der Schnittstelle für handle
interface RouteHandle {
	path?: string;
}

// Definiere ein Array von Sprachobjekten
const languages = [
	{ code: "de", label: "Deutsch" },
	{ code: "en", label: "English" },
];

function bankAccountName(rootStore: NonNullable<React.ContextType<typeof RootStoreContext>>, bankId: string): string {
	const detail = rootStore.bankListStore.banks.get(bankId)?.BankAccountDetail;
	return detail?.AccountNick || detail?.AccountName || detail?.BankName || "";
}

function pageHeading(pathname: string, search: string, params: Record<string, string | undefined>, rootStore: NonNullable<React.ContextType<typeof RootStoreContext>>): string {
	const { lang, tenantId, yearId, binderId, bankId, processId } = params;
	if (pathname.endsWith("/login")) {
		return "Anmeldung";
	}
	if (pathname.endsWith("/logout")) {
		return "Abmeldung";
	}
	if (pathname.includes("/admin/tenants")) {
		return "Einstellungen";
	}
	if (pathname.includes("/admin/setup")) {
		return "Admin / Setup";
	}
	if (pathname.includes("/admin/users")) {
		return "Admin / Benutzer";
	}
	if (!tenantId) {
		return "Übersicht der Mandanten";
	}
	if (pathname.includes("/settings/folders")) {
		return `Einstellungen ${yearId} - Ordnerverwaltung`;
	}
	if (pathname.includes("/settings/banks")) {
		return `Einstellungen ${yearId} - Bankverbindungen`;
	}
	if (pathname.includes("/settings")) {
		return "Einstellungen";
	}
	if (pathname.includes("/papers/")) {
		const folder = pathname.split("/papers/")[1]?.split("/")[0] || "";
		return folder ? `Papers - ${decodeURIComponent(folder)}` : "Papers";
	}
	if (pathname.includes("/files/")) {
		const folder = pathname.split("/files/")[1]?.split("/")[0] || "";
		return folder ? `Papers - ${decodeURIComponent(folder)}` : "Papers";
	}
	if (!yearId) {
		return "Übersicht der Jahre";
	}
	if (pathname.includes("/transfer")) {
		return "Transfer-Ordner - Übersicht";
	}
	if (pathname.includes("/trash")) {
		return "Papierkorb";
	}
	if (pathname.includes("/mail/")) {
		return "Nachricht";
	}
	if (pathname.includes("/mail")) {
		const folder = new URLSearchParams(search).get("folder") || "INBOX";
		return `Email Eingang - ${folder}`;
	}
	if (pathname.includes("/shopping")) {
		return "Shopping";
	}
	if (pathname.includes("/binders/enter") || pathname.includes("/processes/new")) {
		return "Vorgang erstellen";
	}
	if (pathname.includes("/binders/attach")) {
		return "Beleg anheften";
	}
	if (pathname.includes("/matchings/setting")) {
		return "Zuordnungs-Einstellungen";
	}
	if (pathname.includes("/matchings")) {
		return "Zuordnungen";
	}
	if (pathname.includes("/assign/")) {
		return "Kontobewegung mit Vorgängen verknüpfen";
	}
	if (pathname.endsWith("/payment")) {
		return "Mit Zahlung verknüpfen";
	}
	if (processId) {
		return "Vorgang bearbeiten";
	}
	if (binderId) {
		const folder = /^\d{2}$/.test(binderId) ? `Monat ${binderId}` : binderId.charAt(0).toUpperCase() + binderId.slice(1);
		return `Ablageordner ${folder} - Übersicht`;
	}
	if (pathname.endsWith("/binders")) {
		return `Belegordner im Kalenderjahr ${yearId}`;
	}
	if (bankId && pathname.endsWith("/connection")) {
		const name = bankAccountName(rootStore, bankId);
		return `Bank ${name ? `${name} ` : ""}${bankId} - Stammdaten bearbeiten`;
	}
	if (bankId && pathname.endsWith("/edit")) {
		const name = bankAccountName(rootStore, bankId);
		return `Kontoübersicht ${name ? `${name} ` : ""}${bankId} - Kontobewegungen bearbeiten`;
	}
	if (bankId) {
		const name = bankAccountName(rootStore, bankId);
		return `${name || bankId} - Kontobewegungen`;
	}
	if (pathname.endsWith("/banks")) {
		return `Übersicht Bankkonten ${yearId}`;
	}
	if (pathname.includes("/accounts/payable")) {
		return "Buchungskonten - Kreditoren-Verwaltung";
	}
	if (pathname.includes("/accounts/receivable")) {
		return "Buchungskonten - Debitoren-Verwaltung";
	}
	if (pathname.includes("/accounts/ledger")) {
		return "Buchungskonten - Sachkonten-Verwaltung";
	}
	if (pathname.includes("/accounts/money")) {
		return "Buchungskonten - Bankkonten-Verwaltung";
	}
	if (pathname.includes("/accounts/categories")) {
		return "Buchungskonten - Kategorien-Verwaltung";
	}
	if (pathname.includes("/contacts/proposals")) {
		return "Stammdaten-Vorschläge";
	}
	if (pathname.includes("/contacts")) {
		return "Kontaktbuch";
	}
	if (pathname.includes("/accounts/") && !pathname.includes("/bookings/")) {
		return "Buchungskonten";
	}
	if (/\/accounts$/.test(pathname) && !pathname.includes("/bookings/")) {
		return "Buchungskonten";
	}
	if (pathname.includes("/bookings/accounts")) {
		return "Hauptbuch";
	}
	if (pathname.includes("/bookings/sheet")) {
		return "Jahresabschluss / Bilanz";
	}
	if (pathname.includes("/bookings/refresh")) {
		return "Summen & Salden - Aktualisieren";
	}
	if (pathname.includes("/bookings")) {
		return "Buchhaltung";
	}
	if (pathname.includes("/tools/document-intelligence")) {
		return "Dokument-Intelligenz";
	}
	if (lang && tenantId && yearId && pathname.replace(/\/$/, "") === `/${lang}/${tenantId}/${yearId}`) {
		const raw = (rootStore.tenantListStore.tenants.get(tenantId)?.name || tenantId).trim();
		const label = raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : tenantId;
		return `${label} ${yearId} - Portalseite`;
	}
	return `Übersicht Jahr ${yearId}`;
}

const BreadcrumbNav: React.FC = observer(() => {
	const matches = useMatches();
	const navigate = useNavigate();
	const location = useLocation();
	const params = useRouteParams();
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);
	const yearStore = rootStore!.yearListStore;

	useEffect(() => {
		const tenantStore = rootStore!.tenantListStore;
		if (!authStore.isLoggedIn() || tenantStore.isLoading) {
			return;
		}
		if (tenantStore.tenants.size === 0 || tenantStore.isCacheExpired()) {
			void tenantStore.load().catch((error: unknown) => {
				if (error instanceof Response) {
					const location = error.headers.get("Location");
					if (location) {
						navigate(location, { replace: true });
					}
				}
			});
		}
	}, [rootStore]);

	useEffect(() => {
		if (!params.tenantId || yearStore.isLoading) {
			return;
		}
		if (yearStore.years.size === 0 || yearStore.isCacheExpired()) {
			yearStore.load(params.tenantId);
		}
	}, [params.tenantId, yearStore]);

	useEffect(() => {
		if (!params.tenantId || !params.yearId || !params.bankId) {
			return;
		}
		const banks = rootStore!.bankListStore;
		if (banks.isLoading) {
			return;
		}
		if (banks.banks.size === 0 || banks.isCacheExpired()) {
			banks.load(params.tenantId, Number(params.yearId));
		}
	}, [params.tenantId, params.yearId, params.bankId, rootStore]);

	// Kombinieren der Pfadsegmente aus den Matches
	const pathSegments = matches
		.flatMap((match) => {
			const pathTemplate = (match.handle as RouteHandle)?.path || "";
			return pathTemplate.split("/").filter(Boolean);
		})
		.filter((segment) => segment && segment !== "");

	// Baue die Breadcrumbs auf
	const breadcrumbs = pathSegments.map((segment, index) => {
		const isParam = segment.startsWith(":");
		const paramName = isParam ? segment.slice(1) : null;
		const paramValue = paramName ? params[paramName] : segment;

		// Baue den URL bis zu diesem Punkt auf
		const urlSegments = pathSegments.slice(0, index + 1).map((seg) => {
			if (seg.startsWith(":")) {
				const name = seg.slice(1);
				return params[name];
			} else {
				return seg;
			}
		});
		const url = "/" + urlSegments.join("/");

		return {
			segment,
			isParam,
			paramName,
			paramValue,
			url,
		};
	});

	// Handler für Sprachwechsel
	const handleLangMenuClick = (lang: string) => {
		const pathSegments = [lang, params.tenantId, params.yearId]
			.filter(Boolean)
			.join("/");
		navigate(`/${pathSegments}`);
	};

	// Generiere die Sprachmenü-Items
	const langMenuItems: MenuProps["items"] = languages.map((lang) => ({
		key: lang.code,
		label: lang.label,
		onClick: () => handleLangMenuClick(lang.code),
	}));

	// Generiere das Tenant-Menü
	const tenantMenuItems: MenuProps["items"] = Array.from(
		rootStore!.tenantListStore.tenants.values()
	).map((tenant) => ({
		key: tenant.id,
		label: (
			<span title={tenant.name} onClick={() => {
				clearTenantYearData();
				navigate(`/${rootStore!.i18nStore.lang}/${tenant.id}`);
			}}>
				{tenant.id}
			</span>
		),
	}));

	// Generiere das Jahr-Menü
	const yearMenuItems: MenuProps["items"] = Array.from(
		rootStore!.yearListStore.years.values()
	)
		.sort((a, b) => Number(b.id) - Number(a.id))
		.map((year) => ({
		key: year.id,
		label: year.id,
		onClick: () => {
			clearYearScopedData();
			const lang = params.lang || rootStore!.i18nStore.lang;
			const prefix = `/${lang}/${params.tenantId}/${params.yearId}`;
			const samePlace = Boolean(params.yearId) && (location.pathname === prefix || location.pathname.startsWith(`${prefix}/`));
			const tail = samePlace ? location.pathname.slice(prefix.length) : "";
			navigate(`/${lang}/${params.tenantId}/${year.id}${tail}${location.search}${location.hash}`);
		},
	}));

	// Definiere die Menüeinträge basierend auf dem Anmeldestatus
	const userMenuItems: MenuProps["items"] = [
		authStore.isLoggedIn()
			? {
				key: "logout",
				icon: <LogoutOutlined />,
				label: langtext("general.section_logout"),
				onClick: () => navigate(`/${rootStore!.i18nStore.lang}/logout`),
			}
			: {
				key: "login",
				icon: <LoginOutlined />,
				label: langtext("general.section_login"),
				onClick: () => navigate(`/${rootStore!.i18nStore.lang}/login`),
			},
	];

	const userMenu: MenuProps = {
		items: userMenuItems,
		// Optional: Füge ein globales onClick hinzu, wenn du mehrere Einträge hast
		// onClick: (e) => { console.log(`Klick auf Menüpunkt: ${e.key}`); },
	};


	const breadcrumbItems = breadcrumbs
		.map((crumb, index) => {
			const isLast = index === breadcrumbs.length - 1;
			let sectionName: string | undefined = undefined;
			let itemName: string | undefined = undefined;

			switch (crumb.segment) {
				case ":lang":
					return undefined;

				case ":tenantId":
					const tenant = rootStore!.tenantListStore.tenants.get(crumb.paramValue!);
					const tenantName = tenant?.id || crumb.paramValue || "";
					const isTenantLoading = rootStore!.tenantListStore.isLoading;
					const tenantMissing = !isTenantLoading && rootStore!.tenantListStore.tenants.size > 0 && !tenant;

					return {
						key: `tenant-${index}`,
						title: (
							<span style={{ cursor: "pointer", color: tenantMissing ? "red" : "inherit" }}>
								<a title={tenant?.name} onClick={() => navigate(`/${params.lang || rootStore!.i18nStore.lang}`)} style={{ marginRight: 5 }}>
									{tenantName}
								</a>
								{isTenantLoading ? (
									<Spin size="small" />
								) : (
									<Dropdown menu={{ items: tenantMenuItems }} trigger={["click"]}>
										<span style={{ cursor: "pointer" }}>▼</span>
									</Dropdown>
								)}
							</span>
						),
					};

				case ":yearId":
					const year = yearStore.years.get(crumb.paramValue!);
					const yearListReady = !yearStore.isLoading && yearStore.years.size > 0;
					const yearMissing = yearListReady && !year;
					const yearLabel = yearMissing ? `Ungültiges Jahr ${crumb.paramValue}` : `Jahr ${crumb.paramValue}`;
					const isYearLoading = yearStore.isLoading;

					return {
						key: `year-${index}`,
						title: (
							<span style={{ cursor: "pointer", color: yearMissing ? "red" : "inherit" }}>
								<a onClick={() => navigate(`/${params.lang || rootStore!.i18nStore.lang}/${params.tenantId}`)} style={{ marginRight: 5 }}>
									{yearLabel}
								</a>
								{isYearLoading ? (
									<Spin size="small" />
								) : (
									<Dropdown menu={{ items: yearMenuItems }} trigger={["click"]}>
										<span style={{ cursor: "pointer" }}>▼</span>
									</Dropdown>
								)}
							</span>
						),
					};

				case "banks":
				// @ts-ignore
				case "binders":
					if (isLast) {
						sectionName = crumb.segment;
						itemName = langtext("general.overview");
					} else {
						return undefined; // Skip invalid breadcrumbs
					}

				case ":binderId":
				case ":bankId":
					if (!sectionName) {
						sectionName = breadcrumbs[index - 1].segment;
						itemName = crumb.paramValue;
					}
					return {
						key: `${crumb.paramName}-${index}`,
						title: (
							<a onClick={() => navigate(crumb.url)}>
								{langtext(`general.section_${sectionName}`)} {itemName}
							</a>
						),
					};

				case "papers":
					return {
						key: `papers-${index}`,
						title: (
							<a onClick={() => navigate(crumb.url)}>
								{langtext("general.section_papers") === "EI18NKEY: section_papers"
									? "Papers"
									: langtext("general.section_papers")}
							</a>
						),
					};

				case "contacts":
					return {
						key: `contacts-${index}`,
						title: <a onClick={() => navigate(crumb.url)}>Kontaktbuch</a>,
					};

				case "proposals":
					return {
						key: `proposals-${index}`,
						title: <a onClick={() => navigate(crumb.url)}>Stammdaten-Vorschläge</a>,
					};

				case "accounts":
					return {
						key: `accounts-${index}`,
						title: (
							<a onClick={() => navigate(crumb.url)}>
								{crumb.url.includes("/bookings/") ? langtext("general.section_accounts") : "Buchungskonten"}
							</a>
						),
					};

				case "connection":
					return {
						key: `connection-${index}`,
						title: <a onClick={() => navigate(crumb.url)}>Bankverbindung bearbeiten</a>,
					};

				case "files":
					return {
						key: `files-${index}`,
						title: <span>Unternehmensdokumente</span>,
					};

				case ":folderId":
					return {
						key: `folder-${index}`,
						title: <a onClick={() => navigate(crumb.url)}>{crumb.paramValue}</a>,
					};

				case "edit":
					return {
						key: `edit-${index}`,
						title: <a onClick={() => navigate(crumb.url)}>Kontoübersicht bearbeiten</a>,
					};

				default:
					if (crumb.isParam) {
						return {
							key: `${crumb.paramName}-${index}`,
							title: <a onClick={() => navigate(crumb.url)}>{crumb.paramValue}</a>,
						};
					} else {
						return {
							key: `${crumb.segment}-${index}`,
							title: <a onClick={() => navigate(crumb.url)}>{langtext(`general.section_${crumb.segment}`)}</a>,
						};
					}
			}
		})
		.filter((item): item is { key: string; title: JSX.Element } => item !== undefined); // Ensure only valid items

	if (params.tenantId && params.yearId && /^\d{4}$/.test(params.yearId)) {
		const portalPath = `/${params.lang || rootStore!.i18nStore.lang}/${params.tenantId}/${params.yearId}`;
		const yearIndex = breadcrumbItems.findIndex((item) => item.key.startsWith("year-"));
		breadcrumbItems.splice(yearIndex >= 0 ? yearIndex + 1 : breadcrumbItems.length, 0, {
			key: "portal",
			title: <a className="breadcrumb-portal" onClick={() => navigate(portalPath)}>Portalseite</a>,
		});
	}

	const [showAllMessages, setShowAllMessages] = useState(false); // Zustand für Nachrichten-Dropdown
	const lastMessage = rootStore?.uiStore.messages[rootStore?.uiStore.messages.length - 1]; // Die neueste Nachricht
	const olderMessages = rootStore?.uiStore.messages.slice(0, -1) || []; // Alle älteren Nachrichten
	const currentLang = params.lang || rootStore!.i18nStore.lang;
	const currentLanguage = languages.find((lang) => lang.code === currentLang);
	const languageLabel = currentLanguage ? currentLanguage.label : currentLang;
	const onPortal = Boolean(
		params.tenantId && params.yearId &&
		location.pathname.replace(/\/$/, "") === `/${currentLang}/${params.tenantId}/${params.yearId}`
	);

	return (
		<>
		<Row justify="space-between" align="middle" className="Navi">
			<Col>
				<span>{langtext("general.breadcrumb_yourarehere")}:&#160;&#160;</span>
				<Breadcrumb
					style={{ display: "inline-block" }}
					items={breadcrumbItems}
				/>

			</Col>
			<Col> {/* Right side for user and logout */}

				<Space>
					<RestStatusButton />
					<Dropdown menu={{ items: langMenuItems }} placement="bottomRight" trigger={["click"]}>
						<span style={{ cursor: "pointer", color: !currentLanguage ? "red" : "inherit" }}>
							{languageLabel}&#160;▼
						</span>
					</Dropdown>
					{/* <span>{langtext("general.logedin_user")}:</span> */}
					<UserOutlined />
					<Dropdown menu={userMenu} placement="bottomRight" trigger={["click"]}>
						<span style={{ cursor: "pointer" }}>
							{authStore.getUsername()}&#160;▼
						</span>
					</Dropdown>
					{ !authStore.isLoggedIn() && <a onClick={() => navigate(`/${rootStore!.i18nStore.lang}/login`)}>{/* langtext("general.section_login") */} <LoginOutlined /></a> }
				</Space>
			</Col>
		</Row>
		<AppMenu />
		<div className={onPortal ? "page-title page-title-plain" : "page-title"}>{pageHeading(location.pathname, location.search, params, rootStore!)}</div>
		<div className="status-line">
			Meldung:&#160;
			{lastMessage ? `${lastMessage.message} (um ${lastMessage.timestamp.toLocaleTimeString()} Uhr)` : "—"}
			{olderMessages.length > 0 && (
				<button type="button" onClick={() => setShowAllMessages(!showAllMessages)}>
					{showAllMessages ? "Ältere Nachrichten ausblenden" : "Ältere Nachrichten anzeigen"}
				</button>
			)}
			{showAllMessages && (
				<ul>
					{olderMessages.map((msg, index) => (
						<li key={index}>
							{msg.message} (um {msg.timestamp.toLocaleTimeString()} Uhr)
						</li>
					))}
				</ul>
			)}
		</div>
		</>
	);
});

export default BreadcrumbNav;