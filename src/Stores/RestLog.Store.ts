import { makeAutoObservable } from "mobx";
import { prettyBody } from "../lib/prettyXml";
import { restKind, restLabel, RestKind } from "../lib/restCatalog";

export type RestLogEntry = {
	id: string;
	method: string;
	path: string;
	status: number;
	body: string;
	at: string;
	label: string;
	kind: RestKind;
	pending: boolean;
	inflight: number;
	startedAt: number;
	seconds: number | null;
	bytes: number | null;
};

const MAX_ENTRIES = 200;
const MAX_BODY = 80_000;

class RestLogStore {
	entries: RestLogEntry[] = [];
	dialogOpen = false;

	constructor() {
		makeAutoObservable(this);
	}

	show() {
		this.dialogOpen = true;
	}

	hide() {
		this.dialogOpen = false;
	}

	begin(method: string, path: string) {
		const previous = this.entries.find((entry) => entry.method === method && entry.path === path);
		this.place(method, path, {
			pending: true,
			inflight: (previous?.inflight ?? 0) + 1,
			status: previous?.status ?? 0,
			body: previous?.body ?? "",
			kind: previous?.kind ?? restKind(path),
			at: new Date().toLocaleTimeString("de-DE"),
			startedAt: previous?.pending ? previous.startedAt : Date.now(),
			seconds: null,
			bytes: previous?.bytes ?? null,
		});
	}

	record(method: string, path: string, status: number, body: string, contentType = "", bytes: number | null = null) {
		this.finish(method, path, status, body, contentType, bytes);
	}

	fail(method: string, path: string, message: string) {
		this.finish(method, path, 0, message, "", null);
	}

	private finish(method: string, path: string, status: number, body: string, contentType: string, bytes: number | null) {
		// Dauer vom Beginn des Aufrufs bis zur Antwort.
		const previous = this.entries.find((entry) => entry.method === method && entry.path === path);
		const inflight = Math.max(0, (previous?.inflight ?? 1) - 1);
		const pretty = body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}\n…` : prettyBody(body);
		const startedAt = previous?.startedAt ?? Date.now();
		this.place(method, path, {
			pending: inflight > 0,
			inflight,
			status: inflight > 0 ? (previous?.status ?? 0) : status,
			body: inflight > 0 ? (previous?.body ?? "") : pretty,
			kind: inflight > 0 ? (previous?.kind ?? restKind(path, contentType)) : restKind(path, contentType),
			at: new Date().toLocaleTimeString("de-DE"),
			startedAt,
			seconds: inflight > 0 ? null : (Date.now() - startedAt) / 1000,
			bytes: inflight > 0 ? (previous?.bytes ?? null) : bytes,
		});
	}

	private place(method: string, path: string, next: Omit<RestLogEntry, "id" | "method" | "path" | "label">) {
		const existing = this.entries.findIndex((entry) => entry.method === method && entry.path === path);
		const id = existing >= 0 ? this.entries[existing].id : `${Date.now()}-${this.entries.length}`;
		if (existing >= 0) {
			this.entries.splice(existing, 1);
		}
		this.entries.unshift({
			id,
			method,
			path,
			label: restLabel(path),
			...next,
		});
		if (this.entries.length > MAX_ENTRIES) {
			this.entries.length = MAX_ENTRIES;
		}
	}

	clear() {
		this.entries = [];
		this.dialogOpen = false;
	}
}

export const restLogStore = new RestLogStore();
