import React from "react";
import { Link, useParams } from "react-router-dom";
import type { BankMovementRow } from "../../lib/bankAccountingSummary";
import { useTableRowSelection } from "../../lib/tableRowSelection";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import TableLegend from "../Base/TableLegend";

type Props = {
	rows: BankMovementRow[];
	sum: number;
	categoryNames?: Map<string, string>;
	emptyMessage?: string;
};

const BankMovementsSummaryTable: React.FC<Props> = ({
	rows,
	sum,
	categoryNames,
	emptyMessage = "Keine Kontobewegungen.",
}) => {
	const { lang, tenantId, yearId } = useParams();
	const { formatMoney, formatDate } = useTenantDisplay();
	const { rowProps } = useTableRowSelection();

	if (rows.length === 0) {
		return <p>{emptyMessage}</p>;
	}

	return (
		<div>
			<p>
				{rows.length} Bewegung{rows.length === 1 ? "" : "en"} · Summe {formatMoney(sum)}
			</p>
			<table className="bank-movements" style={{ width: "100%" }}>
				<thead>
					<tr>
						<th>#</th>
						<th>Bank</th>
						<th>Datum</th>
						<th>Betrag</th>
						<th>Begünstigter / Auftraggeber</th>
						<th>Verwendungszweck</th>
						<th>Kategorie</th>
						<th>Umsatzart</th>
						<th>IBAN</th>
						<th>BIC</th>
						<th>Kundenreferenz</th>
						<th>Mandatsreferenz</th>
						<th>Gläubiger ID</th>
						<th>Sonstiges</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row, index) => {
						const categoryLabel = row.budgetCategory
							? (categoryNames?.get(row.budgetCategory) || row.budgetCategory)
							: "";
						const other = [
							row.endToEndRef && `E2E: ${row.endToEndRef}`,
							row.primanota && `Primanota: ${row.primanota}`,
							row.externalCosts && `Externe Kosten: ${formatMoney(row.externalCosts, row.currency)}`,
							row.isStorno ? "Storno" : "",
						].filter(Boolean);
						return (
							<tr
								key={`${row.bankKto}:${row.id}`}
								{...rowProps(`${row.bankKto}:${row.id}`, index % 2 === 0 ? "even" : "odd")}
							>
								<td>{index + 1}</td>
								<td>
									<Link to={`/${lang}/${tenantId}/${yearId}/banks/${encodeURIComponent(row.bankKto)}`}>
										{row.bankKto}
									</Link>
								</td>
								<td>
									{formatDate(row.valueDate)}
									{row.bookingDate && row.bookingDate !== row.valueDate ? (
										<div>{formatDate(row.bookingDate)}</div>
									) : null}
								</td>
								<td className="Money">{formatMoney(row.amount, row.currency)}</td>
								<td>
									<div>{row.recipient}</div>
									{row.divergentRecipient ? <div>{row.divergentRecipient}</div> : null}
								</td>
								<td>
									{row.paymentDetail ? <div>{row.paymentDetail}</div> : null}
									{row.usage ? <div style={{ fontStyle: "italic" }}>{row.usage}</div> : null}
									{row.additional ? <div>{row.additional}</div> : null}
								</td>
								<td>{categoryLabel}</td>
								<td>
									{row.salesTypeKey ? <div>{row.salesTypeKey}</div> : null}
									{row.salesTypeText ? <div>{row.salesTypeText}</div> : null}
								</td>
								<td>{row.iban}</td>
								<td>{row.bic}</td>
								<td>{row.customerRef}</td>
								<td>{row.mandantRef}</td>
								<td>{row.creditorId}</td>
								<td>{other.map((line) => <div key={line}>{line}</div>)}</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			<TableLegend>
				<p>Angeklickte Zeile wird blau umrandet hervorgehoben.</p>
				<p>Bank-KTO öffnet die Kontobewegungen des Bankkontos.</p>
			</TableLegend>
		</div>
	);
};

export default BankMovementsSummaryTable;
