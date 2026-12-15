import { useCallback, useEffect, useState } from "react";
import api from "./api";
import type { BudgetCategory } from "./bankAccountingSummary";

export type BudgetCategoriesState = {
	domain: string;
	categories: BudgetCategory[];
	loading: boolean;
	error: string;
	reload: () => Promise<void>;
	save: (next: { domain?: string; categories: BudgetCategory[] }) => Promise<void>;
};

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function categoriesToXml(domain: string, categories: BudgetCategory[]): string {
	const domainSafe = domain.trim() || "BUDGET";
	const items = categories
		.map((category) => `<BudgetCategory id="${escapeXml(category.id.trim().toUpperCase())}" name="${escapeXml(category.name.trim())}"/>`)
		.join("");
	return `<?xml version="1.0" encoding="UTF-8"?><BudgetCategories domain="${escapeXml(domainSafe)}">${items}</BudgetCategories>`;
}

export async function loadBudgetCategories(tenantId: string, yearId: string | number): Promise<{ domain: string; categories: BudgetCategory[] }> {
	return api.getBudgetCategories(tenantId, Number(yearId));
}

export function useBudgetCategories(tenantId?: string, yearId?: string): BudgetCategoriesState {
	const [domain, setDomain] = useState("BUDGET");
	const [categories, setCategories] = useState<BudgetCategory[]>([]);
	const [loading, setLoading] = useState(Boolean(tenantId && yearId));
	const [error, setError] = useState("");

	const reload = useCallback(async () => {
		if (!tenantId || !yearId) {
			setCategories([]);
			setLoading(false);
			return;
		}
		setLoading(true);
		setError("");
		try {
			const data = await loadBudgetCategories(tenantId, yearId);
			setDomain(data.domain || "BUDGET");
			setCategories(data.categories);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			setCategories([]);
		} finally {
			setLoading(false);
		}
	}, [tenantId, yearId]);

	useEffect(() => {
		void reload();
	}, [reload]);

	const save = useCallback(async (next: { domain?: string; categories: BudgetCategory[] }) => {
		if (!tenantId || !yearId) {
			throw new Error("Tenant/Jahr fehlen");
		}
		const nextDomain = next.domain?.trim() || domain || "BUDGET";
		await api.putBudgetCategories(tenantId, Number(yearId), categoriesToXml(nextDomain, next.categories));
		setDomain(nextDomain);
		setCategories(next.categories);
	}, [tenantId, yearId, domain]);

	return { domain, categories, loading, error, reload, save };
}
