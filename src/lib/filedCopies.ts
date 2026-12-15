import api from "./api";

export type FiledCopy = {
	binder: string;
	processId: string;
	uploadName: string;
	hashcode: string;
};

const TTL = 2 * 60 * 1000;
const cache = new Map<string, { at: number; pending: Promise<FiledCopy[]> }>();
const hashes = new Map<string, Promise<string>>();

function copiesFromXml(xml: string, binder: string): FiledCopy[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	if (doc.getElementsByTagName("parsererror").length > 0) {
		return [];
	}
	return Array.from(doc.getElementsByTagName("File")).map((file) => ({
		binder,
		processId: file.closest("Process")?.getAttribute("id") || "",
		uploadName: file.getAttribute("uploadName") || "",
		hashcode: (file.getAttribute("hashcode") || "").toLowerCase(),
	}));
}

async function mapPool<T>(items: T[], limit: number, task: (item: T) => Promise<void>): Promise<void> {
	let index = 0;
	const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
		while (index < items.length) {
			const current = items[index];
			index += 1;
			await task(current);
		}
	});
	await Promise.all(workers);
}

export async function loadFiledCopies(tenant: string, year: string): Promise<FiledCopy[]> {
	const key = `${tenant}/${year}`;
	const hit = cache.get(key);
	if (hit && Date.now() - hit.at < TTL) {
		return hit.pending;
	}
	const pending = (async () => {
		const binders = await api.getBinders(tenant, Number(year));
		const names = binders.Binder
			.map((binder) => binder.name)
			.filter((name) => name && name.toLowerCase() !== "trash" && name.toLowerCase() !== "transfer");
		const lists = await Promise.all(names.map(async (binder) => {
			try {
				const xml = await api.getText(
					`/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/binders/${encodeURIComponent(binder)}/documents?scope=folder`,
					true,
				);
				return copiesFromXml(xml, binder);
			} catch {
				return [];
			}
		}));
		return lists.flat();
	})().catch((error) => {
		cache.delete(key);
		throw error;
	});
	cache.set(key, { at: Date.now(), pending });
	return pending;
}

export function filedMatch(copies: FiledCopy[], name: string, hash = ""): boolean {
	const key = name.trim().toLowerCase();
	const hashOk = /^[0-9a-f]{64}$/.test(hash);
	return copies.some((copy) =>
		(key !== "" && copy.uploadName.trim().toLowerCase() === key)
		|| (hashOk && copy.hashcode === hash));
}

export function hashCount(copies: FiledCopy[], hash: string): number {
	if (!/^[0-9a-f]{64}$/.test(hash)) {
		return 0;
	}
	return copies.filter((copy) => copy.hashcode === hash).length;
}

export async function sha256Hex(blob: Blob): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
	return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hashTransferFile(tenant: string, year: string, name: string): Promise<string> {
	const key = `${tenant}/${year}/${name}`;
	const pending = hashes.get(key);
	if (pending) {
		return pending;
	}
	const next = api.getBlob(`/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/transfer/${encodeURIComponent(name)}`)
		.then(sha256Hex)
		.catch((error) => {
			hashes.delete(key);
			throw error;
		});
	hashes.set(key, next);
	return next;
}

export async function hashTransferFiles(
	tenant: string,
	year: string,
	names: string[],
	onHash: (name: string, hash: string) => void,
): Promise<void> {
	await mapPool(names, 3, async (name) => {
		try {
			onHash(name, await hashTransferFile(tenant, year, name));
		} catch {
			// Eine nicht lesbare Datei lässt die übrigen Vergleiche stehen.
		}
	});
}
