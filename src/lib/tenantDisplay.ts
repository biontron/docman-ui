import { useContext, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { RootStoreContext } from "../Stores/Root.StoreContext";
import {
	currencyMark,
	currencyChoice,
	CURRENCY_CHOICES,
	DateStyle,
	formatIsoDate,
	formatIsoStamp,
	formatJsDate,
	formatMoney,
	normalizeDateStyle,
} from "./displayFormat";

const listeners = new Set<() => void>();

const DEFAULT_UNITS = ["EUR", "CHF", "USD"];

export function subscribeDisplay(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function publishTenantDisplay() {
	listeners.forEach((listener) => listener());
}

function knownUnits(values: string[] | undefined): string[] {
	const units = (values || []).map((value) => currencyChoice(value)?.unit).filter((unit): unit is string => Boolean(unit));
	return CURRENCY_CHOICES.map((item) => item.unit).filter((unit) => units.includes(unit));
}

export function effectiveCurrencies(tenantId: string | undefined, server?: string | null): { unit: string; mark: string }[] {
	const fromServer = knownUnits((server || "").split(/[\s,;]+/));
	const units = fromServer.length ? fromServer : DEFAULT_UNITS;
	return units.map((unit) => currencyChoice(unit) || { unit, mark: currencyMark(unit, unit) });
}

export function effectiveDateStyle(tenantId: string | undefined, server?: string | null): DateStyle {
	return normalizeDateStyle(server) || "de";
}

export function effectiveCurrency(tenantId: string | undefined, server?: string | null): string {
	const fromServer = (server || "").trim();
	return fromServer ? currencyMark(fromServer, fromServer) : "€";
}

export function useTenantDisplay(explicitId?: string) {
	const params = useParams();
	const tenantId = explicitId || params.tenantId;
	const rootStore = useContext(RootStoreContext);
	const [, setTick] = useState(0);
	useEffect(() => subscribeDisplay(() => setTick((tick) => tick + 1)), []);
	const tenant = tenantId ? rootStore?.tenantListStore.tenants.get(tenantId) : undefined;
	const dateStyle = effectiveDateStyle(tenantId, tenant?.dateFormat);
	const currency = effectiveCurrency(tenantId, tenant?.currency);
	const currencies = effectiveCurrencies(tenantId, tenant?.currencies);
	return {
		tenantId,
		dateStyle,
		currency,
		currencies,
		serverDate: Boolean(normalizeDateStyle(tenant?.dateFormat)),
		serverCurrency: Boolean((tenant?.currency || "").trim()),
		serverCurrencies: Boolean((tenant?.currencies || "").trim()),
		formatDate: (value: string) => formatIsoDate(value || "", dateStyle),
		formatStamp: (value: string) => formatIsoStamp(value || "", dateStyle),
		formatJsDate: (value: Date) => formatJsDate(value, dateStyle),
		formatMoney: (value: string | number | null | undefined, unit?: string | null) => formatMoney(value, unit, currency),
		currencyOf: (unit?: string | null) => currencyMark(unit, currency),
	};
}
