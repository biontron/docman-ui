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
import { observer } from "mobx-react";
import { Fragment } from "react";
import { useParams } from "react-router-dom";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useLangtext } from "../../lib/common";
import api from "../../lib/api";
import { companyPaperFoldersFromXml, companyPaperHref } from "../../lib/companyPaper";

export const TenantOverview = observer(() => {
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);
	const { tenantId } = useParams();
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

	if (!tenantId) {
		return <div>Tenant ID is missing.</div>;
	}

	if (rootStore!.tenantListStore.isLoading) {
		return <div>{langtext("general.loading")}</div>;
	}

	const lang = rootStore!.i18nStore.lang;
	const years = Array.from(rootStore!.yearListStore.years.values())
		.sort((a, b) => Number(b.id) - Number(a.id));

	return (
		<Fragment>
			<h3>Jahresübersicht</h3>
			<ul>
				{years.map((year) => (
					<li key={year.id}>
						<a href={`/${lang}/${tenantId}/${year.id}/`}>{year.id}</a>
					</li>
				))}
			</ul>
			{paperFolders.length > 0 ? (
				<>
					<h3>Papers</h3>
					<ul>
						{paperFolders.map((folder) => (
							<li key={folder}>
								<a href={companyPaperHref(lang, tenantId, folder)}>{folder}</a>
							</li>
						))}
					</ul>
				</>
			) : null}
		</Fragment>
	);
});

export default TenantOverview;
