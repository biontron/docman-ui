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

import React, { useContext, Fragment, useEffect, useState } from "react";
import { observer } from "mobx-react";
import { Navigate, useParams } from "react-router-dom";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { binderNameLabel, useLangtext } from "../../lib/common";
import CompletionDashboard from "./CompletionDashboard";
import YearSearch from "./YearSearch";
import NoticeBoard from "../../Components/Year/NoticeBoard";
import ProposalTodo from "../../Components/Year/ProposalTodo";
import { useTenantPermissions } from "../../lib/useTenantPermissions";
import api from "../../lib/api";
import { companyPaperFoldersFromXml, companyPaperHref } from "../../lib/companyPaper";
import { isCalendarYearId } from "../../lib/routeParams";

const BinderList: React.FC = observer(() => {
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId } = useParams();
	const { can } = useTenantPermissions(tenantId);
	const [paperFolders, setPaperFolders] = useState<string[]>([]);

	useEffect(() => {
		if (!tenantId) {
			return;
		}
		let cancelled = false;
		api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}`)
			.then((xml) => {
				if (!cancelled) {
					setPaperFolders(companyPaperFoldersFromXml(xml));
				}
			})
			.catch(() => {
				if (!cancelled) {
					setPaperFolders([]);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId]);

	const lang = rootStore!.i18nStore.lang;

	if (!tenantId) {
		return <div>Tenant is missing.</div>;
	}
	if (!yearId) {
		return <div>Year is missing.</div>;
	}
	if (!isCalendarYearId(yearId)) {
		return <Navigate to={`/${lang}/${tenantId}${yearId === "papers" ? "/papers" : ""}`} replace />;
	}

	if (rootStore!.binderListStore.isLoading || rootStore!.bankListStore.isLoading) {
		return <div>{langtext("general.loading")}</div>;
	}

	const banks = Array.from(rootStore!.bankListStore.banks.values()).map((bank) => bank.kto);
	const showDocuments = can("documents", "SEE");
	const showBanking = can("banking", "SEE");
	const showBookings = can("bookings", "SEE");
	const showAccounts = can("accounts", "SEE");
	return (
		<Fragment>
			<div className="year-overview">
				<div>
					{showDocuments ? (
						<>
							<h2>
								<a href={`/${lang}/${tenantId}/${yearId}/binders`}>Dokumentenablage</a>
							</h2>
							<ul>
								{Array.from(rootStore!.binderListStore.binders.values()).map((binder, index) => (
									<li key={`binders_${index}`}>
										<a href={`/${lang}/${tenantId}/${yearId}/binders/${binder.name}`}>{langtext(`general.binder_name_type_${binder.type.toLowerCase()}`, { name: binderNameLabel(binder.type, binder.name, lang) })}</a>
									</li>
								))}
							</ul>
						</>
					) : null}
					{showBanking ? (
						<>
							<h2>
								<a href={`/${lang}/${tenantId}/${yearId}/banks`}>Bankverbindungen</a>
							</h2>
							<ul>
								{Array.from(rootStore!.bankListStore.banks.values()).map((bank, index) => (
									<li key={`banks_${index}`}>
										<a href={`/${lang}/${tenantId}/${yearId}/banks/${bank.kto}`}>Konto {bank.kto} - {bank.BankAccountDetail.AccountNick || bank.BankAccountDetail.AccountName}</a>
									</li>
								))}
							</ul>
						</>
					) : null}
					{showDocuments ? (
						<>
							<h2>{langtext("general.section_ingress")}</h2>
							<ul>
								<li><a href={`/${lang}/${tenantId}/${yearId}/transfer`}>{langtext("general.section_transfer")}</a></li>
								<li><a href={`/${lang}/${tenantId}/${yearId}/mail`}>{langtext("general.section_mail")}</a></li>
								<li><a href={`/${lang}/${tenantId}/${yearId}/trash`}>{langtext("general.section_trash")}</a></li>
								<li><a href={`/${lang}/${tenantId}/${yearId}/binders/enter`}>{langtext("general.workflow_title")}</a></li>
							</ul>
						</>
					) : null}
					{showBookings ? (
						<>
							<h2>
								<a href={`/${lang}/${tenantId}/${yearId}/bookings`}>{langtext("general.section_bookings")}</a>
							</h2>
							<ul>
								<li><a href={`/${lang}/${tenantId}/${yearId}/bookings/accounts`}>{langtext("general.section_bookings_ledger")}</a></li>
								<li><a href={`/${lang}/${tenantId}/${yearId}/bookings/sheet`}>{langtext("general.section_bookings_sheet")}</a></li>
								<li><a href={`/${lang}/${tenantId}/${yearId}/bookings/refresh`}>{langtext("general.section_bookings_refresh")}</a></li>
							</ul>
						</>
					) : null}
					{showAccounts ? (
						<>
							<h2>
								<a href={`/${lang}/${tenantId}/${yearId}/accounts`}>{langtext("general.section_tracking")}</a>
							</h2>
							<ul>
								<li><a href={`/${lang}/${tenantId}/${yearId}/accounts`}>{langtext("general.section_tracking")}</a></li>
								<li><a href={`/${lang}/${tenantId}/${yearId}/accounts/categories`}>{langtext("general.section_categories")}</a></li>
							</ul>
							<h2>
								<a href={`/${lang}/${tenantId}/${yearId}/contacts`}>Kontaktbuch</a>
							</h2>
							<ul>
								<li>
									<a href={`/${lang}/${tenantId}/${yearId}/contacts`}>{langtext("general.section_contacts")}</a>
								</li>
								<li>
									<a href={`/${lang}/${tenantId}/${yearId}/contacts/proposals`}>{langtext("general.section_proposals")}</a>
								</li>
							</ul>
						</>
					) : null}
					{paperFolders.length > 0 ? (
						<>
							<h2>Papers</h2>
							<ul>
								{paperFolders.map((folder) => (
									<li key={folder}>
										<a href={companyPaperHref(lang, tenantId, folder)}>{folder}</a>
									</li>
								))}
							</ul>
						</>
					) : null}
					<h2>{langtext("general.section_tools")}</h2>
					<ul>
						<li>
							<a href={`/${lang}/${tenantId}/${yearId}/shopping`}>Shopping</a>
						</li>
						<li>
							<a href={`/${lang}/${tenantId}/${yearId}/matchings`}>{langtext("general.section_matchings")}</a>
						</li>
						<li>
							<a href={`/${lang}/${tenantId}/${yearId}/tools/document-intelligence`}>{langtext("general.section_document-intelligence")}</a>
						</li>
					</ul>
				</div>
				<div className="year-status">
					<YearSearch tenantId={tenantId} yearId={yearId} />
					<CompletionDashboard tenantId={tenantId} yearId={yearId} banks={banks} />
					<ProposalTodo tenantId={tenantId} yearId={yearId} />
					<NoticeBoard tenantId={tenantId} yearId={yearId} />
				</div>
			</div>
		</Fragment>
	);
});

export default BinderList;
