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

import React, { useContext, Fragment } from "react";
import { observer } from "mobx-react";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { useLangtext } from "../../lib/common";
import { useCurrentUser } from "../../lib/useTenantPermissions";

const TenantList: React.FC = observer(() => {
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);
	const { isDba } = useCurrentUser();
	const lang = rootStore!.i18nStore.lang;

	if (rootStore!.tenantListStore.isLoading) {
		return <div>{langtext("general.loading")}</div>;
	}

	return (
		<Fragment>
			{isDba ? (
				<p>
					<a className="action-button" href={`/${lang}/admin/users`}>Admin / Benutzer</a>
				</p>
			) : null}
			<ul className="tenant-list">
				{Array.from(rootStore!.tenantListStore.tenants.values()).map((tenant) => (
					<li key={tenant.id} className="tenant-entry">
						<a href={`/${lang}/${tenant.id}/`}>
							<span className="tenant-short">{tenant.id}</span>
							<span className="tenant-long">{tenant.name}</span>
						</a>
					</li>
				))}
			</ul>
		</Fragment>
	);
});


export default TenantList;