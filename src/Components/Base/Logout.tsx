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
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import authStore from "../../Stores/Auth.Store";
import { useNavigate } from "react-router";
import { clearTenantYearData } from "../../lib/tenantScope";
import { restLogStore } from "../../Stores/RestLog.Store";
import api from "../../lib/api";
import { clearPermissionCaches } from "../../lib/permissionCache";

// StrictMode mountet die Route zweimal — Server-Logout nur einmal.
let logoutInFlight: Promise<void> | null = null;

const Logout: React.FC = () => {
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();

	useEffect(() => {
		if (!logoutInFlight) {
			logoutInFlight = (async () => {
				restLogStore.clear();
				api.clearDocumentCache();
				clearTenantYearData();
				clearPermissionCaches();
				rootStore!.tenantListStore.clearData();
				rootStore!.uiStore.clearMessages();
				await authStore.logout();
			})().finally(() => {
				logoutInFlight = null;
			});
		}
		void logoutInFlight.then(() => {
			navigate(`/${rootStore!.i18nStore.lang}/login`, { replace: true });
		});
	}, [navigate, rootStore]);

	return null;
};

export default Logout;
