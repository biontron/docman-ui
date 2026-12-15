import { rootStore } from "../Stores/Root.Store";
import { clearBinderDocuments } from "./binderDocuments";

export function clearYearScopedData() {
	rootStore.accountListStore.clearData();
	rootStore.binderListStore.clearData();
	rootStore.binderDetailsStore.clearData();
	rootStore.bankListStore.clearData();
	rootStore.bankAccountingsStore.clearData();
	rootStore.bankBalancesStore.clearData();
	rootStore.bankBalancesStore0.clearData();
	rootStore.transferStore.clearData();
	clearBinderDocuments();
}

export function clearTenantYearData() {
	rootStore.yearListStore.clearData();
	clearYearScopedData();
}
