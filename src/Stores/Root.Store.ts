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

import { Instance, types } from "mobx-state-tree";
import { I18NStoreModel } from "./i18n.Store";
import { UIStoreModel } from "./UI.Store";
import { TenantListStoreModel, TenantType } from "./TenantList.Store";
import { AccountListStoreModel } from "./AccountList.Store";
import { BankListStoreModel } from "./BankList.Store";
import { BankAccountingsStoreModel } from "./BankAccountings.Store";
import { BankBalancesStore } from "./BankBalances.Store";
import { YearListStoreModel } from "./YearList.Store";
import { BinderListStoreModel } from "./BinderList.Store";
import { BinderDetailsStoreModel } from "./BinderDetails.Store";
import { TransferListStoreModel } from "./Transfer.Store";
import { YearDetailsStoreModel } from "./YearDetails.Store";
import authStore from "./Auth.Store";

/**
 * Our root store - the entry point for all data models in our application
 */
export const RootStore = types
	.model("Root", {
		uiStore: types.optional(UIStoreModel, {}),
		i18nStore: types.optional(I18NStoreModel, {}),
		bankListStore: types.optional(BankListStoreModel, {
			banks: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		accountListStore: types.optional(AccountListStoreModel, {
			accounts: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		bankAccountingsStore: types.optional(BankAccountingsStoreModel, {
			accountings: [],
			isLoading: false,
			tableTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		bankBalancesStore: types.optional(BankBalancesStore, {}),
		bankBalancesStore0: types.optional(BankBalancesStore, {}),
		binderListStore: types.optional(BinderListStoreModel, {
			binders: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		binderDetailsStore: types.optional(BinderDetailsStoreModel, {
			processes: [],
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		tenantListStore: types.optional(TenantListStoreModel, {
			tenants: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		yearListStore: types.optional(YearListStoreModel, {
			years: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		yearDetailsStore: types.optional(YearDetailsStoreModel, {
			years: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
		transferStore: types.optional(TransferListStoreModel, {
			files: {},
			isLoading: false,
			cacheTimestamp: undefined,
			cacheDuration: 5 * 60 * 1000,
		}),
	})
	.actions((self) => {

		/**
		 * Called after the store is created by MST. We will use this to load the initial data.
		 */
		function afterCreate() {
			// config is self loading
			// self.loadElements();
		}

		return {
			afterCreate,
		};
	});

// export a singleton instance of the root store
export const rootStore = RootStore.create({});

// Typescript type / interface export
export interface IRootStore extends Instance<typeof RootStore> {}
