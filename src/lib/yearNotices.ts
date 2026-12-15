export type StoredNotice = {
	id: string;
	kind: "hinweis" | "termin";
	text: string;
	when: string;
};

const listeners = new Set<() => void>();

function storageKey(tenantId: string, yearId: string): string {
	return `docman-notices:${tenantId}:${yearId}`;
}

function notify() {
	listeners.forEach((listener) => listener());
}

export function subscribeNotices(listener: () => void): () => void {
	listeners.add(listener);
	const onStorage = () => listener();
	window.addEventListener("storage", onStorage);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("storage", onStorage);
	};
}

function asNotice(value: unknown): StoredNotice | null {
	if (!value || typeof value !== "object") {
		return null;
	}
	const notice = value as Partial<StoredNotice>;
	if ((notice.kind !== "hinweis" && notice.kind !== "termin") || typeof notice.text !== "string" || !notice.text.trim()) {
		return null;
	}
	return {
		id: typeof notice.id === "string" && notice.id ? notice.id : `user-${Date.now()}`,
		kind: notice.kind,
		text: notice.text.trim(),
		when: notice.kind === "termin" && typeof notice.when === "string" ? notice.when.slice(0, 10) : "",
	};
}

export function readNotices(tenantId: string, yearId: string): StoredNotice[] {
	try {
		const parsed = JSON.parse(localStorage.getItem(storageKey(tenantId, yearId)) || "[]");
		return Array.isArray(parsed) ? parsed.flatMap((item) => {
			const notice = asNotice(item);
			return notice ? [notice] : [];
		}) : [];
	} catch {
		return [];
	}
}

function writeNotices(tenantId: string, yearId: string, notices: StoredNotice[]) {
	localStorage.setItem(storageKey(tenantId, yearId), JSON.stringify(notices));
	notify();
}

export function addNotice(tenantId: string, yearId: string, input: { kind: "hinweis" | "termin"; text: string; when: string }) {
	const notice = asNotice({
		id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		kind: input.kind,
		text: input.text,
		when: input.when,
	});
	if (!notice || (notice.kind === "termin" && !notice.when)) {
		return;
	}
	writeNotices(tenantId, yearId, readNotices(tenantId, yearId).concat(notice));
}

export function removeNotice(tenantId: string, yearId: string, id: string) {
	writeNotices(tenantId, yearId, readNotices(tenantId, yearId).filter((notice) => notice.id !== id));
}

export function dropNotices(tenantId: string, yearId: string) {
	localStorage.removeItem(storageKey(tenantId, yearId));
	notify();
}
