const SKIP = new Set(["transfer", "trash", "papers"]);

/** Tenant-Papers-Ordner aus Tenant-XML (DB: $tenant/{folder}, z. B. business-paper). */
export function companyPaperFoldersFromXml(xml: string): string[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.documentElement.children)
		.filter((node) => node.localName === "CompanyPaperFiles")
		.flatMap((node) => Array.from(node.children))
		.filter((node) => node.localName === "CompanyPaperFile")
		.map((node) => node.textContent?.trim() || "")
		.filter((name) => name && !SKIP.has(name) && !/^[0-9]{4}$/.test(name))
		.sort((left, right) => left.localeCompare(right, "de"));
}

export function companyPaperHref(lang: string, tenantId: string, folder: string): string {
	return `/${lang}/${tenantId}/papers/${encodeURIComponent(folder)}`;
}
