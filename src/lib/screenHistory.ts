const storageKey = "docman.screenStack";

function skipped(path: string): boolean {
	return /\/(login|logout)$/.test(path);
}

function read(): string[] {
	try {
		const raw = sessionStorage.getItem(storageKey);
		const parsed = raw ? JSON.parse(raw) : [];
		return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string" && item) : [];
	} catch {
		return [];
	}
}

function write(stack: string[]) {
	sessionStorage.setItem(storageKey, JSON.stringify(stack.slice(-30)));
}

export function rememberScreen(path: string) {
	if (!path || skipped(path)) {
		return;
	}
	const stack = read();
	if (stack[stack.length - 1] === path) {
		return;
	}
	stack.push(path);
	write(stack);
}

export function canGoBack(): boolean {
	return read().length >= 2;
}

export function previousScreen(): string | null {
	const stack = read();
	if (stack.length < 2) {
		return null;
	}
	stack.pop();
	write(stack);
	return stack[stack.length - 1] || null;
}
