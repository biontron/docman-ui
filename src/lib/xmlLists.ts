function documentOf(xml: string): Document {
	return new DOMParser().parseFromString(xml, "application/xml");
}

function elements(parent: ParentNode, name: string): Element[] {
	return Array.from(parent.children).filter((node) => node.localName === name);
}

function text(parent: Element, name: string): string {
	return elements(parent, name)[0]?.textContent?.trim() || "";
}

function flag(value: string | null): boolean {
	return value === "true" || value === "1";
}

function decimalOf(node: Element, names: string[]): number {
	const raw = namedValue(node, names);
	if (!raw) {
		return 0;
	}
	const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
	const value = Number(normalized);
	return Number.isFinite(value) ? Math.abs(value) : 0;
}

function dayOf(value: string): string {
	return /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1] || "";
}

function paymentRulesOf(payment: Element): { type: string; value: string }[] {
	const rules = elements(elements(payment, "PaymentRules")[0] || payment, "PaymentRule")
		.map((rule) => ({
			type: rule.getAttribute("type") || "",
			value: (rule.textContent || "").replace(/\s+/g, " ").trim(),
		}))
		.filter((rule) => rule.type || rule.value);
	if (rules.length > 0) {
		return rules;
	}
	const options = elements(elements(payment, "PaymentOptions")[0] || payment, "PaymentOption");
	return options.flatMap((option) => {
		const detail = elements(option, "PaymentDetail")[0];
		const kind = (detail?.getAttribute("type") || "").toUpperCase();
		const value = (detail?.textContent || "").replace(/\s+/g, " ").trim();
		if (!value) {
			return [];
		}
		return [{
			type: kind === "REGEX" ? "SEPA_PAYMENT-DETAILS_REGEX" : "SEPA_PAYMENT-DETAILS_ASCII",
			value,
		}];
	});
}

function periodicPaymentsOf(account: Element) {
	const wrapper = elements(account, "PeriodicPayments")[0];
	const nodes = wrapper ? elements(wrapper, "PeriodicPayment") : elements(account, "PeriodicPayment");
	return nodes.flatMap((node) => {
		const period = elements(node, "Period")[0];
		const interval = period?.getAttribute("interval") || namedValue(node, ["interval", "Interval"]);
		const name = namedValue(node, ["name", "Name"]);
		if (!interval && !name) {
			return [];
		}
		const amountMin = period?.getAttribute("amount-min") || namedValue(node, ["Min", "min"]);
		const amountMax = period?.getAttribute("amount-max") || namedValue(node, ["Max", "max"]);
		const template = elements(node, "DocumentTemplate")[0];
		return [{
			name,
			interval,
			min: decimalOfAmount(amountMin),
			max: decimalOfAmount(amountMax),
			validFrom: dayOf(period?.getAttribute("valid-from") || namedValue(node, ["validFrom", "ValidFrom"])),
			validTill: dayOf(period?.getAttribute("valid-till") || namedValue(node, ["validTill", "ValidTill", "validTo", "ValidTo"])),
			description: text(template || node, "Description"),
			rules: paymentRulesOf(node),
		}];
	});
}

function decimalOfAmount(raw: string): number {
	if (!raw) {
		return 0;
	}
	const normalized = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
	const value = Number(normalized);
	return Number.isFinite(value) ? Math.abs(value) : 0;
}

function fetchNoteOf(bank: Element): string {
	const direct = ["fetchError", "onlineError", "lastError", "syncError"]
		.map((name) => (bank.getAttribute(name) || "").trim())
		.find(Boolean);
	if (direct) {
		return direct;
	}
	const status = elements(bank, "Status")[0];
	const nodes = status
		? [...elements(status, "Fetch"), ...elements(status, "OnlineFetch"), ...elements(status, "Sync")]
		: [];
	const online = elements(bank, "OnlineBanking")[0] || (status ? elements(status, "OnlineBanking")[0] : undefined);
	if (online) {
		nodes.push(online);
	}
	for (const node of nodes) {
		const state = [node.getAttribute("status"), node.getAttribute("result"), node.getAttribute("state")].filter(Boolean).join(" ");
		const message = (node.getAttribute("message") || node.getAttribute("error") || "").trim();
		const childMessage = elements(node, "Error")[0]?.textContent?.trim()
			|| elements(node, "Message")[0]?.textContent?.trim()
			|| "";
		const detail = message || childMessage;
		if (/fail|error|fehl|denied|timeout|abbruch/i.test(`${state} ${detail}`)) {
			return detail || state;
		}
	}
	return "";
}

function namedValue(node: Element, names: string[]): string {
	for (const name of names) {
		const attribute = node.getAttribute(name);
		if (attribute && attribute.trim()) {
			return attribute.trim();
		}
		const child = elements(node, name)[0];
		const textValue = child?.textContent?.trim();
		if (textValue) {
			return textValue;
		}
	}
	return "";
}

export function tenantsFromXml(xml: string) {
	const doc = documentOf(xml);
	return {
		Tenant: elements(doc.documentElement, "Tenant").map((tenant) => ({
			id: tenant.getAttribute("id") || "",
			priority: tenant.getAttribute("priority") || "0",
			Name: text(tenant, "Name"),
			dateFormat: namedValue(tenant, ["dateFormat", "date-format", "DateFormat"]),
			currency: namedValue(tenant, ["currency", "Currency", "currencySymbol", "Waehrung", "Währung"]),
			currencies: namedValue(tenant, ["currencies", "Currencies", "allowedCurrencies", "currencyList"]),
		})),
	};
}

export function yearsFromXml(xml: string) {
	const doc = documentOf(xml);
	return {
		Year: elements(doc.documentElement, "Year").map((year) => year.textContent?.trim() || ""),
	};
}

export function bindersFromXml(xml: string) {
	const doc = documentOf(xml);
	return {
		Binder: elements(doc.documentElement, "Binder").map((binder) => ({
			name: binder.getAttribute("name") || "",
			type: binder.getAttribute("type") || "",
			month: binder.getAttribute("month") || undefined,
			files: Number(binder.getAttribute("files") || 0),
			size: Number(binder.getAttribute("size") || 0),
			sidecars: Number(binder.getAttribute("sidecars") || 0),
			empty: binder.getAttribute("empty") !== "false",
		})),
	};
}

export function transfersFromXml(xml: string) {
	const doc = documentOf(xml);
	const root = doc.documentElement;
	return {
		tenantId: root.getAttribute("tenantId") || root.getAttribute("tenant") || "",
		yearId: Number(root.getAttribute("yearId") || root.getAttribute("year") || 0),
		Files: elements(root, "Files").flatMap((files) => elements(files, "File")).map((file) => {
			const full = elements(file, "DocmanIntelligence")[0];
			const summary = elements(file, "Intelligence")[0];
			const note = (full ? elements(full, "Notes")[0]?.textContent : summary?.getAttribute("note")) || "";
			const progress = full ? elements(full, "Progress")[0] : null;
			const source = full ? elements(full, "Source")[0] : null;
			return {
				name: file.getAttribute("name") || "",
				size: Number(file.getAttribute("size") || 0),
				created: (file.getAttribute("created") || "").slice(0, 19),
				hashcode: (file.getAttribute("hashcode") || "").toLowerCase(),
				duplicate: file.getAttribute("duplicate") || "",
				note: note.trim(),
				metadata: full ? new XMLSerializer().serializeToString(full) : "",
				intelStatus: summary?.getAttribute("status") || full?.getAttribute("status") || "",
				intelMessage: summary?.getAttribute("message") || progress?.getAttribute("message") || "",
				intelStep: summary?.getAttribute("step") || progress?.getAttribute("step") || "",
				intelUpdated: summary?.getAttribute("updated") || full?.getAttribute("updated") || "",
				intelOrigin: summary?.getAttribute("origin") || source?.getAttribute("origin") || "",
				intelKind: summary?.getAttribute("kind") || source?.getAttribute("kind") || "",
				intelDoctype: summary?.getAttribute("doctype") || (full ? elements(full, "Document")[0]?.getAttribute("type") : "") || "",
				intelAccount: summary?.getAttribute("account") || (full ? elements(full, "Account")[0]?.getAttribute("id") : "") || "",
				intelNumber: summary?.getAttribute("number") || "",
			};
		}),
	};
}

export function accountsFromXml(xml: string, tenant: string, year: number) {
	const doc = documentOf(xml);
	return {
		tenant,
		year,
		tenantId: tenant,
		yearId: year,
		chart: doc.documentElement?.getAttribute("chart") || "",
		personNumbers: doc.documentElement?.getAttribute("personNumbers") || "",
		Account: elements(doc.documentElement, "Account").map((account) => {
			const accounting = elements(account, "Accounting")[0];
			const company = elements(account, "Company")[0];
			const person = elements(account, "Person")[0];
			const contact = elements(account, "Contact")[0];
			const banks = elements(account, "BankAccounts")[0];
			return {
				id: account.getAttribute("id") || "",
				kto: Number(account.getAttribute("kto") || 0),
				ktoRaw: account.getAttribute("kto") || "",
				type: account.getAttribute("type") || "",
				classes: account.getAttribute("classes") || "",
				contactsRef: account.getAttribute("contactsRef") || "",
				banksRef: account.getAttribute("banksRef") || "",
				Name: text(account, "Name"),
				Notes: text(account, "Notes"),
				Service: text(account, "Service"),
				Company: company ? { Name: text(company, "Name") } : null,
				Person: person ? { Vorname: text(person, "Vorname"), Nachname: text(person, "Nachname") } : null,
				Contact: contact ? {
					Vorname: text(contact, "Vorname"),
					Nachname: text(contact, "Nachname"),
					Email: text(contact, "Email"),
					Website: text(contact, "Website"),
					Telefon: text(contact, "Telefon"),
				} : null,
				CustomerID: text(account, "CustomerID"),
				BankAccounts: banks ? elements(banks, "BankAccount").map((bank) => ({
					name: bank.getAttribute("name") || "",
					iban: bank.getAttribute("iban") || "",
					bic: bank.getAttribute("bic") || "",
					usage: bank.getAttribute("usage") || "",
					customerRef: bank.getAttribute("customerRef") || "",
					mandateRef: bank.getAttribute("mandateRef") || "",
					creditorId: bank.getAttribute("creditorId") || "",
					notes: bank.getAttribute("notes") || "",
				})) : [],
				ProcessTemplates: elements(elements(account, "ProcessTemplates")[0] || account, "ProcessTemplate")
					.filter((template) => template.parentElement?.localName === "ProcessTemplates")
					.map((template) => {
						const other = elements(template, "Other")[0];
						const amount = elements(template, "TotalAmount")[0];
						const tax = elements(template, "Tax")[0];
						return {
							otherKto: other?.getAttribute("kto") || "",
							refId: text(template, "RefID"),
							transactionId: text(template, "TransactionID"),
							description: text(template, "Description"),
							amount: amount?.getAttribute("value") || "",
							unit: amount?.getAttribute("unit") || "EUR",
							taxRegion: tax?.getAttribute("region") || "",
							taxKey: tax?.getAttribute("key") || "",
							taxType: tax?.getAttribute("type") || "",
							notes: text(template, "Notes"),
						};
					}),
				PeriodicPayments: periodicPaymentsOf(account),
				BudgetCategories: (() => {
					const group = elements(account, "BudgetCategories")[0];
					if (!group) {
						return [] as string[];
					}
					return elements(group, "BudgetCategory")
						.map((node) => node.getAttribute("id") || "")
						.filter(Boolean);
				})(),
				Accounting: {
					openingBalance: accounting?.getAttribute("openingBalance") || "0",
					closingBalance: accounting?.getAttribute("closingBalance") || "0",
					debitSum: accounting?.getAttribute("debitSum") || "0",
					creditSum: accounting?.getAttribute("creditSum") || "0",
				},
			};
		}),
	};
}

export function banksFromXml(xml: string, tenant: string, year: number) {
	const doc = documentOf(xml);
	return {
		tenantId: tenant,
		yearId: String(year),
		BankAccount: elements(doc.documentElement, "BankAccount").map((bank) => {
			const detail = elements(bank, "BankAccountDetail")[0];
			const status = elements(bank, "Status")[0];
			const movement = (type: string) => status
				? elements(status, "Movement").find((item) => item.getAttribute("type") === type)
				: undefined;
			const credit = movement("credit");
			const debit = movement("debit");
			return {
				kto: bank.getAttribute("kto") || "",
				year,
				kind: (["Bank", "Kasse", "PayPal"].includes(bank.getAttribute("kind") || "")
					? bank.getAttribute("kind")
					: /paypal/i.test(bank.getAttribute("kto") || "")
						? "PayPal"
						: /^kasse$/i.test(bank.getAttribute("kto") || "")
							? "Kasse"
							: "Bank") as "Bank" | "Kasse" | "PayPal",
				ledgerKto: bank.getAttribute("ledgerKto") || "",
				hasOnlineBanking: flag(bank.getAttribute("hasOnlineBanking")),
				BankAccountDetail: {
					BankName: detail ? text(detail, "BankName") : "",
					AccountName: detail ? text(detail, "AccountName") : "",
					AccountNick: detail ? text(detail, "AccountNick") : "",
					KTNR: detail ? text(detail, "KTNR") || null : null,
					BLZ: detail ? text(detail, "BLZ") || null : null,
					IBAN: detail ? text(detail, "IBAN") || null : null,
					BIC: detail ? text(detail, "BIC") || null : null,
					CustomerID: detail ? text(detail, "CustomerID") : "",
					CustomerName: detail ? text(detail, "CustomerName") : "",
				},
				fetchNote: fetchNoteOf(bank),
				Status: status ? {
					saldoInitAmount: status.getAttribute("saldoInitAmount") || "",
					saldoClosingAmount: status.getAttribute("saldoClosingAmount") || "",
					creditCount: credit?.getAttribute("count") || "0",
					creditValue: credit?.getAttribute("value") || "0",
					debitCount: debit?.getAttribute("count") || "0",
					debitValue: debit?.getAttribute("value") || "0",
				} : null,
			};
		}),
	};
}

function accountingFromXml(node: Element) {
	const sales = elements(node, "SalesType")[0];
	const amount = elements(node, "Amount")[0];
	const divergent = elements(node, "DivergentRecepient")[0];
	return {
		id: node.getAttribute("id") || "",
		origin: ["FinTS", "CSV", "Manual", "Hibiscus", "MT940", "PayPal"].includes(node.getAttribute("origin") || "") ? node.getAttribute("origin") : "Manual",
		saldoTimestamp: (node.getAttribute("saldoTimestamp") || "").slice(0, 19),
		saldoAmount: Number(node.getAttribute("saldoAmount") || 0),
		isStorno: flag(node.getAttribute("isStorno")),
		isSepa: flag(node.getAttribute("isSepa")),
		isCamt: flag(node.getAttribute("isCamt")),
		budgetCategory: node.getAttribute("budgetCategory"),
		booked: node.getAttribute("booked") || "",
		bookedAmount: node.getAttribute("booked-amount") || "",
		SalesType: {
			key: sales?.getAttribute("key") || sales?.getAttribute("code") || "",
			text: sales?.textContent?.trim() || "",
			"#text": sales?.textContent?.trim() || "",
		},
		BookingDate: text(node, "BookingDate").slice(0, 10),
		ValueDate: text(node, "ValueDate").slice(0, 10),
		Recipient: text(node, "Recipient"),
		DivergentRecepient: divergent ? { type: divergent.getAttribute("type") || "", "#text": divergent.textContent?.trim() || "" } : null,
		PaymentDetail: text(node, "PaymentDetail"),
		Usage: text(node, "Usage"),
		Additional: text(node, "Additional"),
		IBAN: text(node, "IBAN"),
		BIC: text(node, "BIC"),
		MandantRef: text(node, "MandantRef"),
		CustomerRef: text(node, "CustomerRef"),
		EndToEndRef: text(node, "EndToEndRef"),
		CreditorID: text(node, "CreditorID"),
		Primanota: text(node, "Primanota"),
		Amount: { type: amount?.getAttribute("type") === "CREDIT" ? "CREDIT" : "DEBIT", value: Number(amount?.textContent || 0) },
		OriginalAmount: text(node, "OriginalAmount"),
		CurrencyUnit: text(node, "CurrencyUnit") || "EUR",
		ExternalCosts: text(node, "ExternalCosts"),
	};
}

export function bankAccountingsFromXml(xml: string, tenant: string, year: number, bank: string) {
	const doc = documentOf(xml);
	const accountings = elements(doc.documentElement, "Accountings")[0];
	return {
		tenantId: tenant,
		yearId: Number(year),
		accountId: bank,
		Accountings: {
			saldoInitAmount: accountings?.getAttribute("saldoInitAmount") || "0",
			Accounting: accountings ? elements(accountings, "Accounting").map(accountingFromXml) : [],
		},
	};
}

export function balancesFromXml(xml: string) {
	const root = documentOf(xml).documentElement;
	return {
		tenantId: root.getAttribute("tenantId") || "",
		yearId: root.getAttribute("yearId") || "",
		bankAccountId: root.getAttribute("bankAccountId") || "",
		"bank-name": root.getAttribute("bankName") || "",
		unit: root.getAttribute("unit") || "EUR",
		saldoInitAmount: root.getAttribute("saldoInitAmount") || "0",
		numberOfPaymentTasks: root.getAttribute("numberOfPaymentTasks") || "0",
		Balances: elements(root, "Balance").map((balance) => ({
			date: (balance.getAttribute("date") || "").slice(0, 10),
			day: Number(balance.getAttribute("day") || 0),
			amount: balance.getAttribute("amount") || "0",
			saldo: balance.getAttribute("saldo") || "0",
			Transactions: elements(balance, "Transaction").map((item) => ({
				id: item.getAttribute("id") || "",
				amount: item.getAttribute("amount") || "0",
				paymentDetail: item.getAttribute("paymentDetail") || "",
				bookings: elements(item, "Bookings")[0]?.textContent || null,
			})),
		})),
	};
}

export function categoriesFromXml(xml: string): { domain: string; categories: { id: string; name: string }[] } {
	const doc = documentOf(xml);
	const root = doc.documentElement;
	const listRoot = root.localName === "BudgetCategories"
		? root
		: elements(root, "BudgetCategories")[0] || root;
	return {
		domain: listRoot.getAttribute("domain") || "BUDGET",
		categories: elements(listRoot, "BudgetCategory").map((node) => ({
			id: node.getAttribute("id") || "",
			name: node.getAttribute("name") || "",
		})).filter((category) => category.id),
	};
}
