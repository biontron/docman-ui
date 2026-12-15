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

import config from "./config";
import {
	accountsFromXml,
	balancesFromXml,
	bankAccountingsFromXml,
	banksFromXml,
	bindersFromXml,
	categoriesFromXml,
	tenantsFromXml,
	transfersFromXml,
	yearsFromXml,
} from "./xmlLists";
import { xmlToJson, jsonToXml } from "../lib/xmlUtils";
import { assembleBankDocument } from "./bankEditXml";
import { redirect } from "react-router-dom";
import authStore from "../Stores/Auth.Store";
import { rootStore } from "../Stores/Root.Store";
import { restLogStore } from "../Stores/RestLog.Store";
import { apiResourcePath, isDocumentPath, restKind } from "./restCatalog";

// TODO: use local or session storage, based on user preference
const storage: Storage = localStorage;

const DOCUMENT_CACHE_MS = 10 * 60 * 1000;

function sessionLoginPath(): string {
	const first = window.location.pathname.split("/").filter(Boolean)[0];
	const lang = first === "en" ? "en" : "de";
	return `/${lang}/login`;
}

function failMessage(url: string, status: number, kind: string, method = "GET"): string {
	return `${kind} request of ${method.toUpperCase()} ${apiResourcePath(url)} failed. HTTP return code: ${status}`;
}

class Api {
	private documentCache = new Map<string, { blob: Blob; at: number }>();

	constructor(private baseUrl: string) {}

	public clearDocumentCache() {
		this.documentCache.clear();
	}

	private reportFailure(message: string, quiet = false) {
		if (!quiet) {
			rootStore.uiStore.setLastMessage(message);
		}
	}

	private async request(url: string, contentType: string | null, options?: RequestInit) {
		const headers = new Headers(options?.headers);
		const method = (options?.method || "GET").toUpperCase();
		if (contentType) {
			headers.set("Accept", contentType);
			if (options?.body != null || (method !== "GET" && method !== "HEAD")) {
				headers.set("Content-Type", contentType);
			}
		}

		const isLoginCall = /\/access\/login(?:\?|$)/.test(url);
		const isLogoutCall = /\/access\/logout(?:\?|$)/.test(url);
		const token = storage.getItem("token");
		if (!isLoginCall && token != null && token !== "") {
			if (!headers.has("Authorization")) {
				headers.set("Authorization", `Bearer ${token}`);
			}
			// Eigenes Header: NGINX auth_request und eXist/Jetty schlucken Authorization: Bearer.
			if (!headers.has("X-Docman-Token")) {
				headers.set("X-Docman-Token", token);
			}
		}
		// Keine geschützten API-Calls ohne Token (Login-Seite / Redirect-Races).
		if (!isLoginCall && !isLogoutCall && !headers.has("Authorization") && !headers.has("X-Docman-Token")) {
			const logged = apiResourcePath(url);
			restLogStore.begin(method, logged);
			restLogStore.record(method, logged, 401, "skipped: no token");
			authStore.invalidate();
			throw redirect(sessionLoginPath());
		}

		const path = url.replace(/(\/transfer)\/+(?=\?|$)/, "$1");
		const target = /^https?:\/\//i.test(path) || path.startsWith("/app/") || path.startsWith("/exist-backend/")
			? path
			: `${this.baseUrl}${path}`;
		const logged = apiResourcePath(path);
		restLogStore.begin(method, logged);
		try {
			const response = await fetch(target, {
				...options,
				headers,
				body: options?.body,
				credentials: "omit",
			});
			void this.remember(method, logged, response);
			if (response.status === 401 && !isLoginCall && !isLogoutCall) {
				authStore.invalidate();
				throw redirect(sessionLoginPath());
			}
			return response;
		} catch (error) {
			if (error instanceof Response || (error instanceof DOMException && error.name === "AbortError")) {
				throw error;
			}
			const detail = error instanceof Error ? error.message : "Verbindungsfehler";
			restLogStore.fail(method, logged, detail);
			this.reportFailure(`Verbindung zu ${logged} fehlgeschlagen: ${detail}`);
			throw error;
		}
	}

	private async remember(method: string, url: string, response: Response) {
		try {
			const type = response.headers.get("Content-Type") || "";
			const header = response.headers.get("Content-Length");
			const declared = header == null || header.trim() === "" ? Number.NaN : Number(header);
			const binary = restKind(url, type) === "document" || type.startsWith("image/") || type.startsWith("application/pdf") || type.includes("octet-stream");
			const copy = response.clone();
			const body = binary ? `(binär ${type || "Dokument"})` : await copy.text();
			const fromBody = binary ? (await response.clone().blob()).size : new TextEncoder().encode(body).length;
			const measured = Number.isFinite(declared) && declared > 0 ? declared : fromBody;
			restLogStore.record(method, url, response.status, body, type, measured);
		} catch {
			restLogStore.record(method, url, response.status, "");
		}
	}

	public async requestJson(url: string, options?: RequestInit) {
		const response = await this.request(url, "application/json", options);
		if (response.ok) {
			const jsonData = await response.json();
			console.log("JSON data from '" + apiResourcePath(url) + "' ", JSON.stringify(jsonData));
			return jsonData;
		} else {
			try {
				console.log("URL:" + apiResourcePath(url), JSON.stringify(response.json));
			} catch {
				// nothing
			}
			const message = failMessage(url, response.status, "JSON API", options?.method || "GET");
			this.reportFailure(message);
			throw new Error(message);
		}
	}

	public async requestXml(url: string, options?: RequestInit) {

		const response = await this.request(url, "application/xml", options);

		if (response.ok) {
			try {
				const xmlText = await response.text();
				const jsonData = await xmlToJson(xmlText);
				console.log("JSON (konverted XML data) from '" + apiResourcePath(url) + "' ", JSON.stringify(jsonData));
				return jsonData;
			} catch (e) {
				const message = `Problem with API response got from URL: '${apiResourcePath(url)}'`;
				this.reportFailure(message);
				throw new Error(message);
			}
		} else if (response.status === 405) {
			this.reportFailure("Access denied");
			return false;
		} else {
			const message = failMessage(url, response.status, "XML API", options?.method || "GET");
			this.reportFailure(message);
			throw new Error(message);
		}
	}

	public async postEmpty(url: string): Promise<string> {
		const response = await this.request(url, null, {
			method: "POST",
			headers: { Accept: "application/xml, text/xml" },
		});
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "POST");
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	/** Bootstrap initialize.xqy — RESTXQ zuerst, sonst exist-backend REST. */
	public async initializeDocman(): Promise<string> {
		try {
			return await this.postEmpty("/xml/initialize/docman");
		} catch (error) {
			const text = error instanceof Error ? error.message : String(error);
			if (!/\b405\b/.test(text)) {
				throw error;
			}
			const root = this.baseUrl
				.replace(/^https:\/(?!\/)/i, "https://")
				.replace(/^http:\/(?!\/)/i, "http://")
				.replace(/\/api\/?$/, "");
			const fallback = `${root}/exist-backend/rest/db/apps/docman/initialize.xqy`;
			const response = await this.request(fallback, null, {
				method: "GET",
				headers: { Accept: "application/xml, text/xml" },
			});
			const body = await response.text();
			if (!response.ok) {
				const message = failMessage(fallback, response.status, "XML API", "GET");
				this.reportFailure(message);
				throw new Error(body || message);
			}
			return body;
		}
	}

	public async putEmpty(url: string): Promise<string> {
		const response = await this.request(url, null, {
			method: "PUT",
			headers: { Accept: "application/xml, text/xml" },
		});
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "PUT");
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async getPlain(url: string): Promise<string> {
		const response = await this.request(url, null, {
			headers: { Accept: "text/csv, text/plain, */*" },
		});
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "API", "GET");
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async getText(url: string, quiet = false, signal?: AbortSignal): Promise<string> {
		const response = await this.request(url, "application/xml", signal ? { signal } : undefined);
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "GET");
			this.reportFailure(message, quiet);
			throw new Error(message);
		}
		return text;
	}

	public async putRawXml(url: string, xml: string, quiet = false): Promise<string> {
		const response = await this.request(url, "application/xml", {
			method: "PUT",
			body: xml,
		});
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "PUT");
			this.reportFailure(message, quiet);
			throw new Error(text || message);
		}
		return text;
	}

	public async postRawXml(url: string, xml: string): Promise<string> {
		const response = await this.request(url, "application/xml", {
			method: "POST",
			body: xml,
		});
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "POST");
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async postBinary(url: string, body: Blob): Promise<string> {
		const response = await this.request(url, null, {
			method: "POST",
			body,
			headers: { "Content-Type": "application/octet-stream", Accept: "application/xml, text/xml" },
		});
		const text = await response.text();
		if (!response.ok) {
			const message = `Upload of ${apiResourcePath(url)} failed. HTTP return code: ${response.status}`;
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async postMultipart(url: string, body: FormData): Promise<string> {
		const response = await this.request(url, null, {
			method: "POST",
			body,
		});
		const text = await response.text();
		if (!response.ok) {
			const message = `Upload of ${apiResourcePath(url)} failed. HTTP return code: ${response.status}`;
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async getBlob(url: string): Promise<Blob> {
		const cached = this.documentCache.get(url);
		if (cached && Date.now() - cached.at < DOCUMENT_CACHE_MS) {
			return cached.blob;
		}
		const response = await this.request(url, null);
		if (!response.ok) {
			const message = failMessage(url, response.status, "Binary", "GET");
			this.reportFailure(message);
			throw new Error(message);
		}
		const blob = await response.blob();
		const type = response.headers.get("Content-Type") || blob.type;
		const disposition = response.headers.get("Content-Disposition") || "";
		const declared = `${type} ${blob.type} ${disposition}`;
		const image = /^image\//i.test(type) || /^image\//i.test(blob.type) || /\.(png|gif|jpe?g|tiff?)(\?|#|$)/i.test(url);
		const pdf = /pdf/i.test(declared) || /\.pdf(\?|#|$)/i.test(url);
		if (image || pdf || isDocumentPath(url) || restKind(url, type) === "document") {
			this.documentCache.set(url, { blob, at: Date.now() });
		}
		return blob;
	}

	public async getXML(url: string) {
		return await this.requestXml(url);
	}

	public async getJSON(url: string) {
		return await this.requestJson(url);
	}

	public async postXML(url: string, body: object) {
		return await this.requestXml(url, {
			method: "POST",
			body: jsonToXml(body),
		});
	}

	public async postJSON(url: string, body: object) {
		return await this.requestJson(url, {
			method: "POST",
			body: JSON.stringify(body),
		});
	}

	public async putXML(url: string, body: object) {
		return await this.requestXml(url, {
			method: "PUT",
			body: jsonToXml(body),
		});
	}

	public async putJSON(url: string, body: object) {
		return await this.requestJson(url, {
			method: "PUT",
			body: JSON.stringify(body),
		});
	}

	public async deleteRaw(url: string): Promise<string> {
		const response = await this.request(url, "application/xml", { method: "DELETE" });
		const text = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "DELETE");
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async delete(url: string) {
		return await this.requestXml(url, {
			method: "DELETE",
		});
		/*
		return await this.requestJson(url, {
			method: "DELETE",
		});
		*/
	}

	// JSON-Request Token handling
	private async getTokenJSON(response: Response): Promise<string | null> {
		const data = await response.json();

		if (data.Status === "SUCCESS" && data.Soken !== "")
			return data.Token;
		else
			return null;
	}

	// XML-Request Token handling
	private async getTokenXML(response: Response): Promise<string | null> {
		const xmlText = await response.text();
		const parser = new DOMParser();
		const xmlDoc = parser.parseFromString(xmlText, "application/xml");
		const statusElement = xmlDoc.getElementsByTagName("Status")[0];
		const tokenElement = xmlDoc.getElementsByTagName("Token")[0];
		const status = statusElement?.textContent?.trim() ?? "";
		const token = tokenElement?.textContent?.trim() ?? "";

		if (status === "SUCCESS" && token !== "")
			return token;
		else
			return null;
	}

	/**
	 * Login to the API
	 * @param username
	 * @param password
	 * @param domain
	 * @returns true if login was successful, false if login was unsuccessful
	 */
	public async login(username: string, password: string) {
		const encodedCredentials = btoa(`${username}:${password}`);
		storage.removeItem("token");

		const options: RequestInit = {
			method: "GET",
			headers: {
				Authorization: `Basic ${encodedCredentials}`,
			},
		};

		const response = await this.request("/xml/access/login", "application/xml", options);

		if (response.ok) {
			const apiToken = await this.getTokenXML(response.clone());
			if (apiToken) {
				storage.setItem("token", apiToken);
				return true;
			}
			throw new Error("Invalid login token received");
		} else if (response.status === 401 || response.status === 405) {
			this.reportFailure("Access denied");
			return false;
		} else {
			const message = failMessage("/xml/access/login", response.status, "XML API", "GET");
			this.reportFailure(message);
			throw new Error(message);
		}
	}

	public async logout() {
		const token = storage.getItem("token");
		try {
			if (token != null) {
				await this.request("/xml/access/logout", "application/xml", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
					},
				});
			}
		} catch {
			// Local logout still clears the token if the revoke call fails.
		}
		storage.removeItem("token");
		return true;
	}

	/**
	 * Get the element schemas for a domain.
	 * @param domain
	 */
	public async getTenants() {
		return tenantsFromXml(await this.getText("/xml/tenants"));
	}

	public async getYears(tenant: string) {
		return yearsFromXml(await this.getText(`/xml/tenants/${tenant}/years`));
	}

	public async createYear(tenant: string, year: number, fromYear?: number): Promise<string> {
		const query = fromYear != null ? `?from=${fromYear}` : "";
		return this.postEmpty(`/xml/tenants/${encodeURIComponent(tenant)}/years/${year}${query}`);
	}

	public async getBinders(tenant: string, year: number) {
		return bindersFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/binders`));
	}

	public async getBinderDetails(tenant: string, year: number, binder: string) {
		void tenant;
		void year;
		void binder;
		return { Binder: [] as unknown[], Accountings: { Accounting: [] as unknown[] } };
	}

	public async getBankList(tenant: string, year: number) {
		return banksFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/banks`), tenant, year);
	}

	public async getBankAccountings(tenant: string, year: number, bank: string) {
		return bankAccountingsFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/banks/${bank}/accountings`), tenant, year, bank);
	}

	public async getBankBalances(tenant: string, year: number, bank: string) {
		return balancesFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/banks/${bank}/balancelist`));
	}

	public async getAccounts(tenant: string, year: number) {
		return accountsFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/accounts`), tenant, year);
	}

	public async getBudgetCategories(tenant: string, year: number) {
		try {
			return categoriesFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/categories`, true));
		} catch {
			return { domain: "BUDGET", categories: [] as { id: string; name: string }[] };
		}
	}

	public async putBudgetCategories(tenant: string, year: number, xml: string) {
		return this.putRawXml(`/xml/tenants/${tenant}/years/${year}/categories`, xml);
	}

	public async putAccountingBudgetCategory(
		tenant: string,
		year: number,
		bank: string,
		accountingId: string,
		categoryId: string,
	) {
		const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
		const base = `/xml/tenants/${tenant}/years/${year}/banks/${encodeURIComponent(bank)}`;
		const body = `<BudgetCategory id="${escape(categoryId)}" accounting="${escape(accountingId)}"/>`;
		const tryPut = async (url: string) => {
			const response = await this.request(url, "application/xml", { method: "PUT", body });
			const text = await response.text();
			return { ok: response.ok, status: response.status, text };
		};
		// 1) Schmaler Update über PUT …/accountings (nach Backend-Deploy)
		const viaAccountings = await tryPut(`${base}/accountings`);
		if (viaAccountings.ok) {
			return viaAccountings.text;
		}
		if (viaAccountings.status !== 400 && viaAccountings.status !== 405) {
			const message = failMessage(`${base}/accountings`, viaAccountings.status, "XML API", "PUT");
			this.reportFailure(message);
			throw new Error(viaAccountings.text || message);
		}
		// 2) Dedizierter Endpoint
		const viaCategory = await tryPut(`${base}/budget-category`);
		if (viaCategory.ok) {
			return viaCategory.text;
		}
		if (viaCategory.status !== 405) {
			const message = failMessage(`${base}/budget-category`, viaCategory.status, "XML API", "PUT");
			this.reportFailure(message);
			throw new Error(viaCategory.text || message);
		}
		// 3) Fallback: Roh-Accountings von GET /banks/{id} (ohne booked-Anreicherung), Attribut setzen, PUT /detail
		const [detailXml, rawAccountingsXml] = await Promise.all([
			this.getText(`${base}/detail`),
			this.getText(base),
		]);
		const doc = assembleBankDocument(detailXml, rawAccountingsXml);
		for (const accounting of Array.from(doc.getElementsByTagName("Accounting"))) {
			accounting.removeAttribute("booked");
			accounting.removeAttribute("booked-amount");
			// Nicht im Bank.xsd – würde Schema-Validierung sprengen
			for (const extra of Array.from(accounting.children).filter((child) => child.localName === "Additional")) {
				accounting.removeChild(extra);
			}
			for (const required of ["CustomerRef", "EndToEndRef"] as const) {
				if (!Array.from(accounting.children).some((child) => child.localName === required)) {
					accounting.appendChild(doc.createElement(required));
				}
			}
		}
		const node = Array.from(doc.getElementsByTagName("Accounting")).find(
			(item) => item.getAttribute("id") === accountingId,
		);
		if (!node) {
			throw new Error(`Bewegung ${accountingId} nicht gefunden`);
		}
		node.setAttribute("budgetCategory", categoryId);
		const xml = new XMLSerializer().serializeToString(doc.documentElement);
		return this.putRawXml(`${base}/detail`, xml.startsWith("<?") ? xml : `<?xml version="1.0" encoding="UTF-8"?>${xml}`);
	}

	public async getTransfers(tenant: string, year: number) {
		return transfersFromXml(await this.getText(`/xml/tenants/${tenant}/years/${year}/transfer`));
	}

	public async getHbciMessages(tenant: string, bankAccount: string): Promise<unknown> {
		const response = await this.request(
			`/json/tenants/${encodeURIComponent(tenant)}/messages/${encodeURIComponent(bankAccount)}/get-messages-from-hbci.json`,
			null,
			{ headers: { Accept: "application/json" } },
		);
		if (!response.ok) {
			const path = `/json/tenants/${encodeURIComponent(tenant)}/messages/${encodeURIComponent(bankAccount)}/get-messages-from-hbci.json`;
			const message = `HBCI-Meldungen von ${apiResourcePath(path)} konnten nicht gelesen werden (HTTP ${response.status})`;
			this.reportFailure(message);
			throw new Error(message);
		}
		const text = (await response.text()).trim();
		if (!text) {
			return [];
		}
		return JSON.parse(text);
	}

	public async submitHbciTan(tenant: string, bankAccount: string, tan: string): Promise<string> {
		const input = encodeURIComponent(tan.trim());
		const response = await this.request(
			`/text/tenants/${encodeURIComponent(tenant)}/messages/${encodeURIComponent(bankAccount)}/receive?input=${input}`,
			null,
			{
				method: "POST",
				headers: { Accept: "application/json, text/plain, */*" },
			},
		);
		const text = await response.text();
		if (!response.ok) {
			const path = `/text/tenants/${encodeURIComponent(tenant)}/messages/${encodeURIComponent(bankAccount)}/receive`;
			const message = `TAN an ${apiResourcePath(path)} konnte nicht gesendet werden. HTTP ${response.status}`;
			this.reportFailure(message);
			throw new Error(text || message);
		}
		return text;
	}

	public async onlineUpdateBank(
		tenant: string,
		year: number,
		bankAccount: string,
		opts?: { from?: string; till?: string; importTransactions?: boolean; phase?: "start" | "status" | "all" },
	): Promise<string> {
		const params = new URLSearchParams();
		if (opts?.from) {
			params.set("from", opts.from);
		}
		if (opts?.till) {
			params.set("till", opts.till);
		}
		if (opts?.phase && opts.phase !== "all") {
			params.set("phase", opts.phase);
		}
		params.set("import", opts?.importTransactions === false ? "no" : "yes");
		const query = params.toString();
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/banks/${encodeURIComponent(bankAccount)}/onlineupdate${query ? `?${query}` : ""}`;
		const response = await this.request(url, "application/xml");
		const text = await response.text();
		if (!response.ok) {
			const detail = text.replace(/\s+/g, " ").trim().slice(0, 400);
			const message = `${failMessage(url, response.status, "XML API", "GET")}${detail ? ` — ${detail}` : ""}`;
			this.reportFailure(message);
			throw new Error(message);
		}
		return text;
	}

	public async importHibiscus(
		tenant: string,
		year: number,
		bankAccount: string,
		xml: string,
		opts?: { from?: string; till?: string; importTransactions?: boolean; hibiscusAccount?: string },
	): Promise<string> {
		const params = new URLSearchParams();
		if (opts?.from) {
			params.set("from", opts.from);
		}
		if (opts?.till) {
			params.set("till", opts.till);
		}
		if (opts?.hibiscusAccount) {
			params.set("hibiscus-account", opts.hibiscusAccount);
		}
		params.set("import", opts?.importTransactions ? "yes" : "no");
		const query = params.toString();
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/banks/${encodeURIComponent(bankAccount)}/hibiscus${query ? `?${query}` : ""}`;
		return this.postRawXml(url, xml);
	}

	public async importMt940(
		tenant: string,
		year: number,
		bankAccount: string,
		text: string,
		opts?: { from?: string; till?: string; importTransactions?: boolean },
	): Promise<string> {
		const params = new URLSearchParams();
		if (opts?.from) {
			params.set("from", opts.from);
		}
		if (opts?.till) {
			params.set("till", opts.till);
		}
		params.set("import", opts?.importTransactions ? "yes" : "no");
		const query = params.toString();
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/banks/${encodeURIComponent(bankAccount)}/mt940${query ? `?${query}` : ""}`;
		const response = await this.request(url, null, {
			method: "POST",
			body: text,
			headers: { "Content-Type": "text/plain; charset=utf-8", Accept: "application/xml, text/xml" },
		});
		const payload = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "POST");
			this.reportFailure(message);
			throw new Error(payload || message);
		}
		return payload;
	}

	public async importPayPalCsv(
		tenant: string,
		year: number,
		bankAccount: string,
		text: string,
		opts?: { from?: string; till?: string; importTransactions?: boolean },
	): Promise<string> {
		const params = new URLSearchParams();
		if (opts?.from) {
			params.set("from", opts.from);
		}
		if (opts?.till) {
			params.set("till", opts.till);
		}
		params.set("import", opts?.importTransactions ? "yes" : "no");
		const query = params.toString();
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/banks/${encodeURIComponent(bankAccount)}/paypalcsv${query ? `?${query}` : ""}`;
		const response = await this.request(url, null, {
			method: "POST",
			body: text,
			headers: { "Content-Type": "text/csv; charset=utf-8", Accept: "application/xml, text/xml" },
		});
		const payload = await response.text();
		if (!response.ok) {
			const message = failMessage(url, response.status, "XML API", "POST");
			this.reportFailure(message);
			throw new Error(payload || message);
		}
		return payload;
	}

	public async fintsProbe(
		tenant: string,
		year: number,
		bankAccount: string,
		pin?: string,
		authType?: string,
	): Promise<string> {
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/banks/${encodeURIComponent(bankAccount)}/fintsprobe`;
		const pinRaw = (pin || "").trim();
		const authRaw = (authType || "").trim();
		const parts: string[] = [];
		if (pinRaw && !/^\*+$/.test(pinRaw)) {
			parts.push(`<PIN><![CDATA[${pinRaw.replace(/]]>/g, "]]]]><![CDATA[>")}]]></PIN>`);
		}
		if (authRaw && /^\d+$/.test(authRaw)) {
			parts.push(`<AuthType>${authRaw}</AuthType>`);
		}
		const body = parts.length > 0 ? `<Probe>${parts.join("")}</Probe>` : "<Probe/>";
		return this.postRawXml(url, body);
	}

	public async paypalProbe(
		tenant: string,
		year: number,
		bankAccount: string,
		clientId?: string,
		secret?: string,
		environment?: string,
	): Promise<string> {
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/banks/${encodeURIComponent(bankAccount)}/paypalprobe`;
		const client = (clientId || "").trim();
		const secretRaw = (secret || "").trim();
		const env = environment === "sandbox" ? "sandbox" : "live";
		const parts = [`<Environment>${env}</Environment>`];
		if (client) {
			parts.push(`<ClientID><![CDATA[${client.replace(/]]>/g, "]]]]><![CDATA[>")}]]></ClientID>`);
		}
		if (secretRaw && !/^\*+$/.test(secretRaw)) {
			parts.push(`<Secret><![CDATA[${secretRaw.replace(/]]>/g, "]]]]><![CDATA[>")}]]></Secret>`);
		}
		return this.postRawXml(url, `<Probe>${parts.join("")}</Probe>`);
	}

	public async sepaTransfer(tenant: string, year: number, binder: string, documentId: string): Promise<string> {
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(documentId)}/sepa-transfer`;
		return this.postEmpty(url);
	}

	public async sepaDirectDebit(tenant: string, year: number, binder: string, documentId: string): Promise<string> {
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(documentId)}/sepa-direct-debit`;
		return this.postEmpty(url);
	}

	public async internalTransfer(tenant: string, year: number, binder: string, documentId: string): Promise<string> {
		const url = `/xml/tenants/${encodeURIComponent(tenant)}/years/${year}/binders/${encodeURIComponent(binder)}/documents/${encodeURIComponent(documentId)}/internal-transfer`;
		return this.postEmpty(url);
	}
}

const api = new Api(config.apiRoot);

export default api;
