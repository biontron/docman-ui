import React, { useEffect } from "react";
import { formatMoney } from "../../lib/displayFormat";

export type MovementCard = {
	amount: string;
	unit: string;
	date: string;
	direction: string;
	recipient: string;
	purpose: string;
	iban: string;
};

export type ProcessCard = {
	name: string;
	amount: string;
	date: string;
	kind: string;
	reference: string;
	owner: string;
	description: string;
};

function childText(node: Element, name: string): string {
	const child = Array.from(node.children).find((item) => item.localName === name);
	return (child?.textContent || "").replace(/\s+/g, " ").trim();
}

function taskKind(name: string, storno: boolean): string {
	if (name === "EmployeeSalaryTask") {
		return storno ? "Gehaltsgutschrift" : "Gehalt";
	}
	if (name === "InvoiceOutTask") {
		return storno ? "Gutschrift einer ausgehenden Rechnung" : "Ausgehende Rechnung";
	}
	if (name === "InvoiceInTask") {
		return storno ? "Gutschrift einer eingehenden Rechnung" : "Eingehende Rechnung";
	}
	return name;
}

export function readMovement(xml: string, accountingId: string): MovementCard | null {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const node = Array.from(doc.getElementsByTagName("Accounting")).find((item) => item.getAttribute("id") === accountingId);
	if (!node) {
		return null;
	}
	const amountNode = Array.from(node.children).find((item) => item.localName === "Amount");
	const type = amountNode?.getAttribute("type") || "";
	const amount = (amountNode?.textContent || "").trim();
	const purpose = [
		childText(node, "CustomerRef"),
		childText(node, "EndToEndRef"),
		childText(node, "PaymentDetail"),
		childText(node, "Usage"),
		...Array.from(node.getElementsByTagName("PaymentDetail")).map((item) => (item.textContent || "").trim()),
	].filter((item) => item && item !== "NONREF" && item !== "NOTPROVIDED");
	return {
		amount,
		unit: childText(node, "CurrencyUnit") || "EUR",
		date: childText(node, "ValueDate").slice(0, 10),
		direction: type === "CREDIT" ? "Zahlungseingang" : type === "DEBIT" ? "Zahlungsausgang" : "",
		recipient: childText(node, "Recipient"),
		purpose: Array.from(new Set(purpose)).join(" "),
		iban: childText(node, "IBAN"),
	};
}

export function readProcessCard(xml: string): ProcessCard | null {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const process = doc.documentElement?.localName === "Process" ? doc.documentElement : doc.getElementsByTagName("Process")[0];
	if (!process) {
		return null;
	}
	const tasks = Array.from(process.getElementsByTagName("Tasks")[0]?.children || []).filter((item) =>
		["InvoiceInTask", "InvoiceOutTask", "EmployeeSalaryTask"].includes(item.localName || ""),
	);
	const master = tasks.find((item) => item.getAttribute("isMaster") === "true") || tasks[0];
	if (!master) {
		return null;
	}
	const total = process.getElementsByTagName("TotalAmount")[0]?.getAttribute("value") || "";
	const paid = childText(master, "AmountPaid");
	const taskAmount = master.getElementsByTagName("Amount")[0]?.getAttribute("value") || "";
	const storno = master.getAttribute("isStorno") === "true";
	return {
		name: process.getAttribute("name") || process.getAttribute("id") || "",
		amount: total || paid || taskAmount,
		date: (process.getAttribute("date") || "").slice(0, 10),
		kind: taskKind(master.localName || "", storno),
		reference: childText(master, "RefID"),
		owner: childText(master, "Owner"),
		description: master.localName === "EmployeeSalaryTask"
			? [childText(master, "EmployeeName"), childText(master, "SalaryMonth")].filter(Boolean).join(", ")
			: childText(master, "Description"),
	};
}

export function useWaitCursor(waiting: boolean) {
	useEffect(() => {
		document.documentElement.classList.toggle("is-waiting", waiting);
		return () => document.documentElement.classList.remove("is-waiting");
	}, [waiting]);
}

export const MovementFocus: React.FC<{ card: MovementCard; twinHref?: string; twinText?: string }> = ({ card, twinHref, twinText }) => (
	<section className="match-focus">
		<p><strong>{formatMoney(card.amount)} {card.unit}</strong> {card.direction} {card.date}</p>
		{card.recipient ? <p>{card.recipient}</p> : null}
		{card.purpose ? <p>{card.purpose}</p> : null}
		{card.iban ? <p>{card.iban}</p> : null}
		{twinHref && twinText ? <p>hebt sich auf · <a href={twinHref}>{twinText}</a></p> : null}
	</section>
);

export const ProcessFocus: React.FC<{ card: ProcessCard }> = ({ card }) => (
	<section className="match-focus">
		<p><strong>{card.name}</strong></p>
		<p>{formatMoney(card.amount)} EUR {card.kind} {card.date}</p>
		{card.reference || card.owner ? <p>{[card.reference, card.owner].filter(Boolean).join(" · ")}</p> : null}
		{card.description ? <p>{card.description}</p> : null}
	</section>
);
