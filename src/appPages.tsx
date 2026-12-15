import { ComponentType, lazy } from "react";

const loaders: Array<() => Promise<unknown>> = [];

function page<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
	loaders.push(load);
	return lazy(load);
}

export const TenantsList = page(() => import("./Apps/Tenant/TenantList"));
export const YearDetails = page(() => import("./Apps/Year/YearDetails"));
export const DocumentIntelligence = page(() => import("./Apps/Year/DocumentIntelligence"));
export const Proposals = page(() => import("./Apps/Year/Proposals"));
export const TenantOverview = page(() => import("./Apps/Tenant/TenantOverview"));
export const CompanyPaperOverview = page(() => import("./Apps/Tenant/CompanyPaperOverview"));
export const TenantSettings = page(() => import("./Apps/Tenant/TenantSettings"));
export const YearSettings = page(() => import("./Apps/Year/YearSettings"));
export const AdminUsers = page(() => import("./Apps/Admin/AdminUsers"));
export const AdminTenants = page(() => import("./Apps/Admin/AdminTenants"));
export const AdminSetup = page(() => import("./Apps/Admin/AdminSetup"));
export const AccountList = page(() => import("./Apps/Accounts/AccountList"));
export const AccountsOverview = page(() => import("./Apps/Accounts/AccountsOverview"));
export const BankList = page(() => import("./Apps/Bank/BankList"));
export const BankAccountings = page(() => import("./Apps/Bank/BankAccountings"));
export const BankEdit = page(() => import("./Apps/Bank/BankEdit"));
export const BinderList = page(() => import("./Apps/Binder/BinderList"));
export const BinderOverview = page(() => import("./Apps/Binder/BinderOverview"));
export const LinkPayment = page(() => import("./Apps/Binder/LinkPayment"));
export const TransferOverview = page(() => import("./Apps/Transfer/TransferOverview"));
export const TrashList = page(() => import("./Apps/Transfer/TrashList"));
export const AccountDetail = page(() => import("./Apps/Accounts/AccountDetail"));
export const ContactList = page(() => import("./Apps/Accounts/ContactList"));
export const ContactDetail = page(() => import("./Apps/Accounts/ContactDetail"));
export const CategoryList = page(() => import("./Apps/Categories/CategoryList"));
export const CategoryDetail = page(() => import("./Apps/Categories/CategoryDetail"));
export const ProcessView = page(() => import("./Apps/Process/ProcessView"));
export const WorkflowEnter = page(() => import("./Apps/Process/WorkflowEnter"));
export const WorkflowAttach = page(() => import("./Apps/Process/WorkflowAttach"));
export const Shopping = page(() => import("./Apps/Process/Shopping"));
export const MailList = page(() => import("./Apps/Mail/MailList"));
export const MailMessage = page(() => import("./Apps/Mail/MailMessage"));
export const AssignPayment = page(() => import("./Apps/Bank/AssignPayment"));
export const Matchings = page(() => import("./Apps/Bank/Matchings"));
export const MatchingSettings = page(() => import("./Apps/Bank/MatchingSettings"));
export const BookingsOverview = page(() => import("./Apps/Bookings/BookingsOverview"));
export const BookingsAccounts = page(() => import("./Apps/Bookings/BookingsAccounts"));
export const BookingsSheet = page(() => import("./Apps/Bookings/BookingsSheet"));
export const BookingsRefresh = page(() => import("./Apps/Bookings/BookingsRefresh"));
export const Test = page(() => import("./Apps/Test"));

export function prefetchAppPages() {
	loaders.forEach((load) => {
		void load().catch(() => undefined);
	});
}
