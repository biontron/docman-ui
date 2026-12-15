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

import React, { useEffect, useContext } from "react";
import { Button, Layout, Select, Tabs, Tree } from "antd";
import { observer } from "mobx-react";
import { Fragment } from "react";
import { useParams } from "react-router-dom";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { binderNameLabel, useLangtext } from "../../lib/common";

const BinderList: React.FC = observer(() => {
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId } = useParams(); // Holt tenantId aus den URL-Parametern

	if (!tenantId) {
		return <div>Tenant is missing.</div>;
	}
	if (!yearId) {
		return <div>Year is missing.</div>;
	}

	if (rootStore!.binderListStore.isLoading) {
		return <div>{langtext("general.loading")}</div>;	// Ladeanzeige, wenn Daten geladen werden
	}

	return (
		<Fragment>
			<h1>Übersicht aller Ablageordner</h1>
			<ul>
				{Array.from(rootStore!.binderListStore.binders.values()).map((binder, index) => (
					<li key={index}>
						<a href={`/${rootStore!.i18nStore.lang}/${tenantId}/${yearId}/binders/${binder.name}/`}>{langtext(`general.binder_name_type_${binder.type.toLowerCase()}`, { name: binderNameLabel(binder.type, binder.name, rootStore!.i18nStore.lang) })}</a>
					</li>
				))}
				<li>
					<a href={`/${rootStore!.i18nStore.lang}/${tenantId}/${yearId}/trash`}>{langtext("general.section_trash")}</a>
				</li>
			</ul>
		</Fragment>
	);
});


export default BinderList;