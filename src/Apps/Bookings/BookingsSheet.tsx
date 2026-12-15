import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { useTableRowSelection } from "../../lib/tableRowSelection";
import TableLegend from "../../Components/Base/TableLegend";

type SheetLine = { kto: string; description: string; amount: number };
type SheetAccount = { name: string; credit: number; debit: number; credits: SheetLine[]; debits: SheetLine[] };

function numberOf(value: string | null | undefined): number {
	const n = Number((value || "").replace(",", "."));
	return Number.isFinite(n) ? n : 0;
}

function sheetFromXml(xml: string): SheetAccount[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("Account")).map((account) => {
		const credits = Array.from(account.getElementsByTagName("Credits")[0]?.getElementsByTagName("Booking") || []).map((booking) => ({
			kto: booking.getAttribute("credit") || "",
			description: booking.getAttribute("description") || "",
			amount: numberOf(booking.getAttribute("amountValue")),
		}));
		const debits = Array.from(account.getElementsByTagName("Debits")[0]?.getElementsByTagName("Booking") || []).map((booking) => ({
			kto: booking.getAttribute("debit") || "",
			description: booking.getAttribute("description") || "",
			amount: numberOf(booking.getAttribute("amountValue")),
		}));
		return {
			name: account.getAttribute("name") || "",
			credit: numberOf(account.getAttribute("credit")),
			debit: numberOf(account.getAttribute("debit")),
			credits,
			debits,
		};
	});
}

const BookingsSheet: React.FC = () => {
	const langtext = useLangtext();
	const { formatMoney } = useTenantDisplay();
	const { lang, tenantId, yearId } = useParams();
	const [sheets, setSheets] = useState<SheetAccount[]>([]);
	const [error, setError] = useState("");
	const [loading, setLoading] = useState(true);
	const { rowProps } = useTableRowSelection();

	useEffect(() => {
		if (!tenantId || !yearId) {
			return;
		}
		let cancelled = false;
		setLoading(true);
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/bookings/sheet`)
			.then((xml) => {
				if (!cancelled) {
					setSheets(sheetFromXml(xml));
				}
			})
			.catch((err) => {
				if (!cancelled) {
					setError(err instanceof Error ? err.message : "Jahresabschluss konnte nicht geladen werden.");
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

	if (!lang || !tenantId || !yearId) {
		return <div>Parameter fehlen.</div>;
	}

	return (
		<div className="bookings-page">
			{loading && <p>{langtext("general.loading")}</p>}
			{error && <p className="save-notice">{error}</p>}
			{sheets.map((sheet) => (
				<section key={sheet.name} className="booking-sheet">
					<header>
						<strong>{sheet.name}</strong>
						<span>{formatMoney(sheet.credit)} / {formatMoney(sheet.debit)}</span>
					</header>
					<table className="booking-account-table">
						<thead>
							<tr>
								<th colSpan={3}>Soll</th>
								<th colSpan={3}>Haben</th>
							</tr>
						</thead>
						<tbody>
							{Array.from({ length: Math.max(sheet.credits.length, sheet.debits.length, 1) }, (_, index) => {
								const credit = sheet.credits[index];
								const debit = sheet.debits[index];
								return (
									<tr key={`${sheet.name}-${index}`} {...rowProps(`${sheet.name}-${index}`)}>
										<td>{credit?.kto || ""}</td>
										<td>{credit?.description || ""}</td>
										<td>{credit ? formatMoney(credit.amount) : ""}</td>
										<td>{debit?.kto || ""}</td>
										<td>{debit?.description || ""}</td>
										<td>{debit ? formatMoney(debit.amount) : ""}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</section>
			))}
			<TableLegend>
				<p>Angeklickte Zeile wird blau umrandet hervorgehoben.</p>
			</TableLegend>
		</div>
	);
};

export default BookingsSheet;
