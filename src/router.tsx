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

import CustomerLogin from "./Components/Base/CustomerLogin.Component";
import { createBrowserRouter, Navigate, Outlet, redirect, useLocation, useParams } from "react-router-dom";
import CommonLayout from "./Components/Base/CommonLayout.Component";
import authStore from "./Stores/Auth.Store";
import React, { PropsWithChildren, Suspense } from "react";
import { rootStore } from "./Stores/Root.Store";
import {
	AccountDetail,
	AccountList,
	ContactDetail,
	ContactList,
	AdminTenants,
	AdminSetup,
	AdminUsers,
	AssignPayment,
	MatchingSettings,
	Matchings,
	BankAccountings,
	BankEdit,
	BankList,
	BinderList,
	BinderOverview,
	LinkPayment,
	BookingsAccounts,
	BookingsOverview,
	BookingsRefresh,
	BookingsSheet,
	CategoryDetail,
	CategoryList,
	MailList,
	MailMessage,
	ProcessView,
	TenantOverview,
	CompanyPaperOverview,
	TenantSettings,
	TenantsList,
	Test,
	TransferOverview,
	TrashList,
	WorkflowAttach,
	WorkflowEnter,
	Shopping,
	YearDetails,
	DocumentIntelligence,
	Proposals,
	YearSettings,
} from "./appPages";
import Logout from "./Components/Base/Logout";




function loginPath(lang?: string) {
	return `/${lang || rootStore.i18nStore.lang}/login`;
}

function requireAuthLoader() {
	if (!authStore.isLoggedIn()) {
		throw redirect(loginPath());
	}
	return null;
}

// Security Wrapper Component (UI-Fallback; Loader blockt API-Calls früher)
const ProtectedRoute: React.FC<PropsWithChildren> = ({ children }) => {
	const isLoggedIn = authStore.isLoggedIn();
	if (isLoggedIn)
		return <>{children}</>;
	return <Navigate to={loginPath()} replace />;
};

function HomeRedirect() {
	if (!authStore.isLoggedIn()) {
		return <Navigate to={loginPath()} replace />;
	}
	return <Navigate to={`/${rootStore.i18nStore.lang}`} replace />;
}

function LegacyAccountList({ search }: { search: string }) {
	const { lang, tenantId, yearId } = useParams();
	return <Navigate to={`/${lang}/${tenantId}/${yearId}/accounts?${search}`} replace />;
}

function LegacyAccountDetail() {
	const { lang, tenantId, yearId, accountId } = useParams();
	return <Navigate to={`/${lang}/${tenantId}/${yearId}/accounts/${accountId}`} replace />;
}

function LegacyProposals() {
	const { lang, tenantId, yearId } = useParams();
	const location = useLocation();
	return <Navigate to={`/${lang}/${tenantId}/${yearId}/contacts/proposals${location.search}`} replace />;
}

const router = createBrowserRouter([
	{
		id: "login",
		path: "/:lang/login",
		element: <CustomerLogin />,
		handle: { path: "/:lang/login" },
	},
	{
		id: "logout",
		path: "/:lang/logout",
		element: <Logout />,
		handle: { path: "/:lang/logout" },
	},
	{
		id: "home",
		path: "/",
		loader: async () => requireAuthLoader(),
		element: (
			<ProtectedRoute>
				<CommonLayout>
					<Suspense fallback={<p>Wird geladen …</p>}>
						<Outlet />
					</Suspense>
				</CommonLayout>
			</ProtectedRoute>
		),
		handle: { path: "/" },
		children: [
			{
				index: true,
				element: <HomeRedirect />,
			},
			{
				id: "TenantsList",
				path: "/:lang",
				handle: { path: "/:lang" },
				element: <TenantsList />,
				loader: async ({ params }) => {
					requireAuthLoader();
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						await rootStore.tenantListStore.load();
						// further data needed on page

						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "TenantOverview",
				path: "/:lang/:tenantId",
				handle: { path: "/:lang/:tenantId" },
				element: <TenantOverview />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						// further data needed on page
						await rootStore.yearListStore.load(params.tenantId!);
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				}
			},
			{
				id: "TenantSettings",
				path: "/:lang/:tenantId/settings",
				handle: { path: "/:lang/:tenantId/settings" },
				element: <TenantSettings />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant settings.");
					}
				},
			},
			{
				id: "CompanyPapers",
				path: "/:lang/:tenantId/papers",
				handle: { path: "/:lang/:tenantId/papers" },
				element: <TenantOverview />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load papers.");
					}
				},
			},
			{
				id: "CompanyPaperOverview",
				path: "/:lang/:tenantId/papers/:folderId",
				handle: { path: "/:lang/:tenantId/papers/:folderId" },
				element: <CompanyPaperOverview />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load company paper folder.");
					}
				},
			},
			{
				id: "AdminTenants",
				path: "/:lang/admin/tenants",
				handle: { path: "/:lang/admin/tenants" },
				element: <AdminTenants />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "AdminUsers",
				path: "/:lang/admin/users",
				handle: { path: "/:lang/admin/users" },
				element: <AdminUsers />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "AdminSetup",
				path: "/:lang/admin/setup",
				handle: { path: "/:lang/admin/setup" },
				element: <AdminSetup />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "YearDetails",
				path: "/:lang/:tenantId/:yearId",
				handle: { path: "/:lang/:tenantId/:yearId" },
				element: <YearDetails />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
						await rootStore.bankListStore.load(params.tenantId!, Number(params.yearId!));
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "DocumentIntelligence",
				path: "/:lang/:tenantId/:yearId/tools/document-intelligence",
				handle: { path: "/:lang/:tenantId/:yearId/tools/document-intelligence" },
				element: <DocumentIntelligence />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "ProposalsLegacy",
				path: "/:lang/:tenantId/:yearId/tools/proposals",
				handle: { path: "/:lang/:tenantId/:yearId/tools/proposals" },
				element: <LegacyProposals />,
			},
			{
				id: "YearSettings",
				path: "/:lang/:tenantId/:yearId/settings/*",
				handle: { path: "/:lang/:tenantId/:yearId/settings" },
				element: <YearSettings />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
						await rootStore.bankListStore.load(params.tenantId!, Number(params.yearId!));
						await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load year settings.");
					}
				},
			},
			{
				id: "BankList",
				path: "/:lang/:tenantId/:yearId/banks",
				handle: { path: "/:lang/:tenantId/:yearId/banks" },
				element: <BankList />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						await rootStore.bankListStore.load(params.tenantId!, Number(params.yearId!));
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "BankConnection",
				path: "/:lang/:tenantId/:yearId/banks/:bankId/connection",
				handle: { path: "/:lang/:tenantId/:yearId/banks/:bankId/connection" },
				element: <BankEdit section="connection" />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "BankEdit",
				path: "/:lang/:tenantId/:yearId/banks/:bankId/edit",
				handle: { path: "/:lang/:tenantId/:yearId/banks/:bankId/edit" },
				element: <BankEdit section="movements" />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "BankAccountings",
				path: "/:lang/:tenantId/:yearId/banks/:bankId",
				handle: { path: "/:lang/:tenantId/:yearId/banks/:bankId" },
				element: <BankAccountings />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						if (rootStore.accountListStore.isCacheExpired()) {
							void rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
						}
						if (rootStore.bankListStore.isCacheExpired() || rootStore.bankListStore.banks.size === 0) {
							void rootStore.bankListStore.load(params.tenantId!, Number(params.yearId!));
						}
						void rootStore.bankAccountingsStore.load(params.tenantId as any, params.yearId as any, params.bankId as any);
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "BinderList",
				path: "/:lang/:tenantId/:yearId/binders",
				handle: { path: "/:lang/:tenantId/:yearId/binders" },
				element: <BinderList />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						if (rootStore.yearDetailsStore.isCacheExpired()) {
							await rootStore.yearDetailsStore.load(params.tenantId!);
						}
						await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
						// further data needed on page
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
			},
			{
				id: "WorkflowEnter",
				path: "/:lang/:tenantId/:yearId/binders/enter",
				handle: { path: "/:lang/:tenantId/:yearId/binders/enter" },
				element: <WorkflowEnter />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "Shopping",
				path: "/:lang/:tenantId/:yearId/shopping",
				handle: { path: "/:lang/:tenantId/:yearId/shopping" },
				element: <Shopping />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "WorkflowAttach",
				path: "/:lang/:tenantId/:yearId/binders/attach",
				handle: { path: "/:lang/:tenantId/:yearId/binders/attach" },
				element: <WorkflowAttach />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "BinderOverview",
				path: "/:lang/:tenantId/:yearId/binders/:binderId",
				handle: { path: "/:lang/:tenantId/:yearId/binders/:binderId" },
				element: <BinderOverview />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					if (rootStore.tenantListStore.isCacheExpired()) {
						await rootStore.tenantListStore.load();
					}
					if (rootStore.yearListStore.isCacheExpired()) {
						await rootStore.yearListStore.load(params.tenantId!);
					}
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "Transfer",
				path: "/:lang/:tenantId/:yearId/transfer",
				handle: { path: "/:lang/:tenantId/:yearId/transfer" },
				element: <TransferOverview />,
				loader: async ({ params }) => {
					try {
						rootStore.i18nStore.setLanguage(params.lang!);
						if (rootStore.tenantListStore.isCacheExpired()) {
							await rootStore.tenantListStore.load();
						}
						if (rootStore.yearListStore.isCacheExpired()) {
							await rootStore.yearListStore.load(params.tenantId!);
						}
						void rootStore.transferStore.load(params.tenantId!, Number(params.yearId!));
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				}
			},
			{
				id: "Trash",
				path: "/:lang/:tenantId/:yearId/trash",
				handle: { path: "/:lang/:tenantId/:yearId/trash" },
				element: <TrashList />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "AccountsOverview",
				path: "/:lang/:tenantId/:yearId/accounts",
				handle: { path: "/:lang/:tenantId/:yearId/accounts" },
				element: <AccountList />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "Contacts",
				path: "/:lang/:tenantId/:yearId/contacts",
				handle: { path: "/:lang/:tenantId/:yearId/contacts" },
				element: <ContactList />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "Proposals",
				path: "/:lang/:tenantId/:yearId/contacts/proposals",
				handle: { path: "/:lang/:tenantId/:yearId/contacts/proposals" },
				element: <Proposals />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					if (rootStore.accountListStore.isCacheExpired()) {
						void rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					}
					return null;
				},
			},
			{
				id: "ContactDetail",
				path: "/:lang/:tenantId/:yearId/contacts/:contactId",
				handle: { path: "/:lang/:tenantId/:yearId/contacts/:contactId" },
				element: <ContactDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsReceivable",
				path: "/:lang/:tenantId/:yearId/accounts/receivable",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/receivable" },
				element: <LegacyAccountList search="classes=debitor" />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsReceivableDetail",
				path: "/:lang/:tenantId/:yearId/accounts/receivable/:accountId",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/receivable/:accountId" },
				element: <LegacyAccountDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "AccountsPayable",
				path: "/:lang/:tenantId/:yearId/accounts/payable",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/payable" },
				element: <LegacyAccountList search="classes=creditor" />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsPayableDetail",
				path: "/:lang/:tenantId/:yearId/accounts/payable/:accountId",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/payable/:accountId" },
				element: <LegacyAccountDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsLedger",
				path: "/:lang/:tenantId/:yearId/accounts/ledger",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/ledger" },
				element: <LegacyAccountList search="type=nominal_account" />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsLedgerDetail",
				path: "/:lang/:tenantId/:yearId/accounts/ledger/:accountId",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/ledger/:accountId" },
				element: <LegacyAccountDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsMoney",
				path: "/:lang/:tenantId/:yearId/accounts/money",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/money" },
				element: <LegacyAccountList search="type=bank_account" />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsMoneyDetail",
				path: "/:lang/:tenantId/:yearId/accounts/money/:accountId",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/money/:accountId" },
				element: <LegacyAccountDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountDetail",
				path: "/:lang/:tenantId/:yearId/accounts/:accountId",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/:accountId" },
				element: <AccountDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "AccountsCategories",
				path: "/:lang/:tenantId/:yearId/accounts/categories",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/categories" },
				element: <CategoryList />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "AccountsCategoryDetail",
				path: "/:lang/:tenantId/:yearId/accounts/categories/:categoryId",
				handle: { path: "/:lang/:tenantId/:yearId/accounts/categories/:categoryId" },
				element: <CategoryDetail />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "Mail",
				path: "/:lang/:tenantId/:yearId/mail",
				handle: { path: "/:lang/:tenantId/:yearId/mail" },
				element: <MailList />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "MailMessage",
				path: "/:lang/:tenantId/:yearId/mail/:messageId",
				handle: { path: "/:lang/:tenantId/:yearId/mail/:messageId" },
				element: <MailMessage />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "ProcessCreate",
				path: "/:lang/:tenantId/:yearId/processes",
				handle: { path: "/:lang/:tenantId/:yearId/processes" },
				element: <ProcessView />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "ProcessNew",
				path: "/:lang/:tenantId/:yearId/processes/new",
				handle: { path: "/:lang/:tenantId/:yearId/processes/new" },
				element: <ProcessView />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.bankListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "LinkPayment",
				path: "/:lang/:tenantId/:yearId/binders/:binderId/processes/:processId/payment",
				handle: { path: "/:lang/:tenantId/:yearId/binders/:binderId/processes/:processId/payment" },
				element: <LinkPayment />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "ProcessEdit",
				path: "/:lang/:tenantId/:yearId/binders/:binderId/processes/:processId",
				handle: { path: "/:lang/:tenantId/:yearId/binders/:binderId/processes/:processId" },
				element: <ProcessView />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.binderListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.bankListStore.load(params.tenantId!, Number(params.yearId!));
					return null;
				},
			},
			{
				id: "MatchingSettings",
				path: "/:lang/:tenantId/:yearId/matchings/setting",
				handle: { path: "/:lang/:tenantId/:yearId/matchings/setting" },
				element: <MatchingSettings />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "Matchings",
				path: "/:lang/:tenantId/:yearId/matchings",
				handle: { path: "/:lang/:tenantId/:yearId/matchings" },
				element: <Matchings />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "AssignPayment",
				path: "/:lang/:tenantId/:yearId/banks/:bankId/assign/:accountingId",
				handle: { path: "/:lang/:tenantId/:yearId/banks/:bankId/assign/:accountingId" },
				element: <AssignPayment />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					await rootStore.accountListStore.load(params.tenantId!, Number(params.yearId!));
					await rootStore.bankAccountingsStore.load(params.tenantId!, Number(params.yearId!), params.bankId!);
					return null;
				},
			},
			{
				id: "Bookings",
				path: "/:lang/:tenantId/:yearId/bookings",
				handle: { path: "/:lang/:tenantId/:yearId/bookings" },
				element: <BookingsOverview />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "BookingsAccounts",
				path: "/:lang/:tenantId/:yearId/bookings/accounts",
				handle: { path: "/:lang/:tenantId/:yearId/bookings/accounts" },
				element: <BookingsAccounts />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "BookingsSheet",
				path: "/:lang/:tenantId/:yearId/bookings/sheet",
				handle: { path: "/:lang/:tenantId/:yearId/bookings/sheet" },
				element: <BookingsSheet />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "BookingsRefresh",
				path: "/:lang/:tenantId/:yearId/bookings/refresh",
				handle: { path: "/:lang/:tenantId/:yearId/bookings/refresh" },
				element: <BookingsRefresh />,
				loader: async ({ params }) => {
					rootStore.i18nStore.setLanguage(params.lang!);
					return null;
				},
			},
			{
				id: "stupid",
				path: "/:lang/:tenantId/xxx/",
				handle: { path: "/:lang/:tenantId/xxx" },
				element: <BankList />,
				loader: async ({ params }) => {
					try {
						await rootStore.bankListStore.load(params.tenantId as any, params.yearId as any);
						return null;
					} catch (error) {
						if (error instanceof Response) throw error;
						console.error("Error loading data:", error);
						rootStore.uiStore.setLastMessage("Error loading data: " + error);
						throw new Error("Failed to load tenant data.");
					}
				},
				children: [{
					path: ":yyy/",
					handle: { path: ":yyy/" },
					loader: ({ params }) => {
						// rootStore.ui.setActiveView(params.bankId as any);
						return null;
					}
				}],
			},
		],
	},
	{
		id: "Test",
		path: "/ping",
		element: (
			<CommonLayout>
				<Test />
			</CommonLayout>
		),
		handle: { path: "/ping" },
	},
], {
	basename: process.env.PUBLIC_URL || undefined,
});

export default router;
