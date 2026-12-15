import React, { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { useTableRowSelection } from "../../lib/tableRowSelection";
import TableLegend from "../../Components/Base/TableLegend";

type BookingRow = {
	date: string;
	description: string;
	amount: number;
	contra: string;
	processId: string;
	storno: boolean;
};

type AccountBlock = {
	kto: string;
	name: string;
	classes: string;
	credit: number;
	debit: number;
	credits: BookingRow[];
	debits: BookingRow[];
};

function numberOf(value: string | null | undefined): number {
	const n = Number((value || "").replace(",", "."));
	return Number.isFinite(n) ? n : 0;
}

function rowsOf(parent: Element | undefined, side: "Credits" | "Debits"): BookingRow[] {
	if (!parent) {
		return [];
	}
	return Array.from(parent.getElementsByTagName("Booking")).map((booking) => ({
		date: (booking.getAttribute("date") || "").slice(0, 10),
		description: booking.getAttribute("description") || "",
		amount: numberOf(booking.getAttribute("amountValue")),
		contra: side === "Credits" ? (booking.getAttribute("debit") || "") : (booking.getAttribute("credit") || ""),
		processId: booking.getAttribute("pro") || "",
		storno: booking.getAttribute("isStorno") === "true",
	}));
}

function accountsFromXml(xml: string): AccountBlock[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("Account")).map((account) => ({
		kto: account.getAttribute("kto") || "",
		name: account.getAttribute("name") || "",
		classes: account.getAttribute("classes") || "",
		credit: numberOf(account.getAttribute("credit")),
		debit: numberOf(account.getAttribute("debit")),
		credits: rowsOf(Array.from(account.children).find((node) => node.localName === "Credits"), "Credits"),
		debits: rowsOf(Array.from(account.children).find((node) => node.localName === "Debits"), "Debits"),
	}));
}

function classLabel(classes: string): string {
	const tokens = classes.split(/\s+/).filter(Boolean);
	const labels: string[] = [];
	if (tokens.includes("creditor")) labels.push("Kreditor");
	if (tokens.includes("debitor")) labels.push("Debitor");
	if (tokens.includes("essets")) labels.push("Aktiva");
	if (tokens.includes("liabilities")) labels.push("Passiva");
	if (tokens.includes("expenses")) labels.push("Aufwand");
	if (tokens.includes("revenues")) labels.push("Ertrag");
	if (tokens.includes("bank")) labels.push("Bank");
	return labels.join(" · ");
}

const groups: { title: string; match: (account: AccountBlock) => boolean }[] = [
	{ title: "Kreditoren", match: (account) => account.classes.includes("creditor") },
	{ title: "Debitoren", match: (account) => account.classes.includes("debitor") },
	{ title: "Aktiv-Konten", match: (account) => account.classes.includes("essets") },
	{ title: "Passiv-Konten", match: (account) => account.classes.includes("liabilities") },
	{ title: "Aufwands-Konten", match: (account) => account.classes.includes("expenses") },
	{ title: "Erfolgs-Konten", match: (account) => account.classes.includes("revenues") },
];

const BookingsAccounts: React.FC = () => {
	const langtext = useLangtext();
	const { formatMoney } = useTenantDisplay();
	const { lang, tenantId, yearId } = useParams();
	const [accounts, setAccounts] = useState<AccountBlock[]>([]);
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(true);
	const { rowProps } = useTableRowSelection();

	useEffect(() => {
		if (!tenantId || !yearId) {
			return;
		}
		let cancelled = false;
		setLoading(true);
		setError("");
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/bookings/accounts`)
			.then((xml) => {
				if (!cancelled) {
					setAccounts(accountsFromXml(xml));
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : "Hauptbuch konnte nicht geladen werden.");
				}
			})
			.finally(() => {
				if (!cancelled) {
					setLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId]);

	const leftover = useMemo(() => {
		const matched = new Set(groups.flatMap((group) => accounts.filter(group.match).map((account) => account.kto)));
		return accounts.filter((account) => !matched.has(account.kto));
	}, [accounts]);

	if (!lang || !tenantId || !yearId) {
		return <div>Parameter fehlen.</div>;
	}

	const renderAccount = (account: AccountBlock) => {
		const rows = Math.max(account.credits.length, account.debits.length, 1);
		const balanced = Math.abs(account.credit - account.debit) < 0.005;
		return (
			<section key={account.kto} id={`kto-${account.kto}`} className={`booking-account${balanced ? " is-balanced" : " is-open"}`}>
				<header>
					<strong>[{account.kto}]</strong>
					<span>{account.name}</span>
					<em>{classLabel(account.classes)}</em>
					<span>{formatMoney(account.credit)} / {formatMoney(account.debit)}</span>
				</header>
				<table className="booking-account-table">
					<thead>
						<tr>
							<th>#</th>
							<th colSpan={4}>Soll</th>
							<th colSpan={4}>Haben</th>
						</tr>
					</thead>
					<tbody>
						{Array.from({ length: rows }, (_, index) => {
							const credit = account.credits[index];
							const debit = account.debits[index];
							return (
								<tr key={`${account.kto}-${index}`} {...rowProps(`${account.kto}-${index}`)}>
									<td>{index + 1}</td>
									<td>{credit?.date || ""}</td>
									<td>{credit?.description || ""}</td>
									<td className={credit?.storno ? "storno" : undefined}>
										{credit ? formatMoney(credit.amount) : ""}
									</td>
									<td>{credit?.contra || ""}</td>
									<td>{debit?.date || ""}</td>
									<td>{debit?.description || ""}</td>
									<td className={debit?.storno ? "storno" : undefined}>
										{debit ? formatMoney(debit.amount) : ""}
									</td>
									<td>{debit?.contra || ""}</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</section>
		);
	};

	return (
		<div className="bookings-page">
			<h1>{langtext("general.section_bookings_ledger")}</h1>
			{loading && <p>{langtext("general.loading")}</p>}
			{error && <p className="save-notice">{error}</p>}
			{groups.map((group) => {
				const items = accounts.filter(group.match);
				if (items.length === 0) {
					return null;
				}
				return (
					<div key={group.title} className="booking-group">
						<h2>{group.title}</h2>
						{items.map(renderAccount)}
					</div>
				);
			})}
			{leftover.length > 0 && (
				<div className="booking-group">
					<h2>Sonstige</h2>
					{leftover.map(renderAccount)}
				</div>
			)}
			<TableLegend>
				<p>Angeklickte Zeile wird blau umrandet hervorgehoben.</p>
				<p>Konten mit ausgeglichenem Soll/Haben sind als ausgeglichen gekennzeichnet.</p>
			</TableLegend>
		</div>
	);
};

export default BookingsAccounts;
