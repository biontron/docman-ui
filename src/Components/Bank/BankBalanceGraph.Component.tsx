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

import React, { useEffect, useContext, useMemo, useState } from "react";
import { RootStoreContext } from "../../Stores/Root.StoreContext"; // Verwende den Kontext, um auf den Store zuzugreifen
import { Instance } from "mobx-state-tree";
import { BankBalancesStore, BalanceModel, TransactionModel } from "../../Stores/BankBalances.Store";
import { useLangtext } from "../../lib/common";
import { monthBounds, steppedSaldo, yearDays } from "../../lib/bankCourse";
import { useTenantDisplay } from "../../lib/tenantDisplay";

/* can be used like this:
	const stores: Instance<typeof BankBalancesStore>[] = [];
	if (rootStore?.bankBalancesStore) {
		stores.push(rootStore?.bankBalancesStore);
	}
	<BankBalanceGraph stores={stores}/>
*/

type GraphTransaction = { id: string; amount: number; paymentDetail: string };
type GraphBalance = { day: number; saldo: number; date: Date; Transactions: GraphTransaction[] };
type GraphStore = {
	bankAccountId: string;
	bankName?: string;
	saldoInitAmount: number;
	isLoading?: boolean;
	tenantId?: string | null;
	yearId?: string | null;
	unit?: string;
	balances: GraphBalance[];
};

interface BankBalanceProps {
	stores: Array<GraphStore | Instance<typeof BankBalancesStore>>;
}

const BankBalanceGraph: React.FC<BankBalanceProps> = ({ stores }) => {
	const langtext = useLangtext();
	const { formatJsDate, formatMoney } = useTenantDisplay();
	const rootStore = useContext(RootStoreContext);
	const margin = 15;
	const width = 1000 - 2 * margin;
	const height = 320 - 2 * margin;

	const [tooltipData, setTooltipData] = useState<{
		x: number;
		y: number;
		date: Date;
		start: number;
		end: number;
		transactions: GraphTransaction[];
		tenantId: string;
		yearId: string;
		bankAccountId: string;
		unit?: string;
	} | null>(null);

	// Berechne min/max Saldo und den Bereich
	const { min, max } = useMemo(() => {
		const samples = stores.flatMap(store => [store.saldoInitAmount, ...store.balances.map(balance => balance.saldo), 0]);
		const rawMin = samples.length ? Math.min(...samples) : 0;
		const rawMax = samples.length ? Math.max(...samples) : 1;
		const pad = (rawMax - rawMin) * 0.08 || 1;
		return {
			min: rawMin - pad,
			max: rawMax + pad,
		};
	}, [stores]);

	const anyStoreLoading = stores.some(store => store.isLoading);
	if (rootStore!.bankListStore.isLoading || anyStoreLoading) {
		return <div>{langtext("general.loading")}</div>;	// Ladeanzeige, wenn Daten geladen werden
	}

	const range = max - min;
	const year = Number(stores.find((store) => store.yearId)?.yearId) || new Date().getFullYear();
	const lastDay = yearDays(year);
	const stepX = width / lastDay;
	const stepY = height / range; // Skalierung der Y-Werte basierend auf dem Gesamtsaldo-Bereich
	const yZero = height + margin - ((0 - min) * stepY); // Berechne die Position der 0-Linie unter Berücksichtigung von margin
	const axisUnits = stores.map((store) => ("unit" in store ? store.unit : undefined)).filter((unit): unit is string => Boolean(unit));
	const axisUnit = axisUnits.length > 0 && axisUnits.every((unit) => unit === axisUnits[0]) ? axisUnits[0] : undefined;

	// Anzeige und Verbergen der Details (Tooltip)
	const showDetails = (
		x: number,
		y: number,
		date: Date,
		start: number,
		end: number,
		transactions: GraphTransaction[],
		tenantId: string,
		yearId: string,
		bankAccountId: string,
		unit?: string
	) => {
		setTooltipData({ x, y, date, start, end, transactions, tenantId, yearId, bankAccountId, unit });
	};

	const hideDetails = () => {
		setTooltipData(null);
	};

	// Berechne SVG-Punkte für die Verlaufskurve
	const yOf = (saldo: number) => height + margin - ((saldo - min) * stepY);
	const generateCurvePoints = (balances: GraphBalance[], saldoInitAmount: number) => {
		return steppedSaldo(saldoInitAmount, balances, lastDay)
			.map(([day, saldo]) => `${day * stepX},${yOf(saldo)}`)
			.join(" ");
	};

	// Berechne Punkte für die vertikalen Zuwachslinien und Transaktionskreise
	const generateTransactionElements = (
		balances: GraphBalance[],
		saldoInitAmount: number,
		color: string,
		tenantId: string,
		yearId: string,
		bankAccountId: string,
		unit?: string
	) => {
		return balances.map((balance, index) => {
			const x = balance.day * stepX;
			const y = height + margin - ((balance.saldo - min) * stepY);
			const amountStart = index === 0 ? saldoInitAmount : balances[index - 1].saldo;
			const amountEnd = balance.saldo;
			const hasTransactions = balance.Transactions && balance.Transactions.length > 0;

			return (
				<g key={index}
					onClick={() =>
						showDetails(x, y, balance.date, amountStart, amountEnd, balance.Transactions, tenantId, yearId, bankAccountId, unit)
					}
				>

					{/* Punkt für den Tag der Transaktion */}
					<circle
						cx={x}
						cy={y}
						r={2}
						stroke={hasTransactions ? "red" : "magenta"}
						strokeWidth={hasTransactions ? 0.2 : 0.1}
						fill={color}
					/>

					{/* Vertikale Linie für Zuwachs/Abnahme */}
					<line
						x1={x}
						y1={height + margin - ((amountStart - min) * stepY)} // Beginn der Linie beim vorherigen Betrag mit margin
						x2={x}
						y2={height + margin - ((amountEnd - min) * stepY)} // Ende der Linie beim aktuellen Saldo mit margin
						stroke={color}
						strokeWidth={1}
						fillOpacity={0.4}
					/>
				</g>
			);
		});
	};

	// Bereich unter der Kurve füllen für Konto "0"
	const fillUnderCurveForAccountZero = (balances: GraphBalance[], saldoInitAmount: number) => {
		const points = steppedSaldo(saldoInitAmount, balances, lastDay)
			.map(([day, saldo]) => `${day * stepX},${yOf(saldo)}`);
		points.push(`${lastDay * stepX},${yZero}`);
		points.push(`0,${yZero}`);
		return points.join(" ");
	};

	// Definiere Farben für verschiedene Banken (z.B. verschiedene Linienfarben)
	const colors = ["#0074d9", "#d97400", "#003366", "#00d974", "#006633", "#996633", "#663399", "#999933"];

	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox={`0 0 ${width} ${height + 2 * margin}`}
			style={{ fontSize: "65%", width: "100%", height: "auto" }}
		>
			{/* Hintergrund */}
			<rect width={width} height={height + 2 * margin} style={{ fill: "#eeeeee" }} />

			{/* Monatslinien und Beschriftungen */}
			<g>
				{monthBounds(year).map((month) => {
					const monthX = month.start * stepX;
					const labelX = ((month.start + month.end) / 2) * stepX;
					return (
						<g key={month.name}>
							{month.start > 1 && (
								<line
									x1={monthX}
									y1={margin}
									x2={monthX}
									y2={height + 2 * margin}
									style={{ stroke: "rgb(128,128,128)", strokeWidth: 1, strokeDasharray: "1,2" }}
								/>
							)}
							<text x={labelX} y={height + 2 * margin - 2.5} textAnchor="middle" style={{ fill: "#999" }}>
								{month.name}
							</text>
						</g>
					);
				})}
			</g>

			{/* Verlaufskurven */}
			{stores.map((store, index) => {
				const color = colors[index % colors.length];

				return (
					<g key={store.bankAccountId} className={`Konto${store.bankAccountId}`}>
						{/* Fülle den Bereich unter der Kurve für Konto "0" */}
						{store.bankAccountId === "0" && (
							<polygon
								points={fillUnderCurveForAccountZero(store.balances, store.saldoInitAmount)}
								fill="#d3d3d3"
								stroke="none"
							/>
						)}

						{/* Verlaufskurve */}
						<polyline
							points={generateCurvePoints(store.balances, store.saldoInitAmount)}
							fill="none"
							stroke={color}
							strokeWidth={0.5}
						/>

						{/* Zuwachslinien und Punkte für alle anderen Konten */}
						{store.bankAccountId !== "0" && generateTransactionElements(store.balances, store.saldoInitAmount, color, store.tenantId!, store.yearId!, store.bankAccountId, "unit" in store ? store.unit : undefined)}
					</g>
				);
			})}

			{/* Tooltip */}
			{tooltipData && (
				<g className="tooltip" style={{ cursor: "pointer" }}>
					<rect x={tooltipData.x} y={tooltipData.y - 60} width={250} height={80 + tooltipData.transactions.length * 20} fill="#fffaa0" style={{ cursor: "pointer" }}/>

					{/* Schließen-Button */}
					<text x={tooltipData.x + 180} y={tooltipData.y - 45} fill="red" onClick={hideDetails} style={{ cursor: "pointer" }}>
						[X]
					</text>

					<text x={tooltipData.x + 10} y={tooltipData.y - 30} fill="#000">
						{`Date: ${formatJsDate(tooltipData.date)}`}
					</text>
					<text x={tooltipData.x + 10} y={tooltipData.y - 10} fill="#000">
						{`Start: ${formatMoney(tooltipData.start, tooltipData.unit)}`}
					</text>
					<text x={tooltipData.x + 10} y={tooltipData.y + 10} fill="#000">
						{`End: ${formatMoney(tooltipData.end, tooltipData.unit)}`}
					</text>
					{/* Links zu den Transaktionen */}
					{tooltipData.transactions.map((transaction, i) => (
						<a
							key={i}
							href={`/de/tenants/${tooltipData.tenantId}/years/${tooltipData.yearId}/banks/${tooltipData.bankAccountId}/${transaction.id}/details`}
							target="_blank"
							rel="noopener noreferrer"
						>
							<text x={tooltipData.x + 10} y={tooltipData.y + 30 + i * 20} fill="#0074d9">
								{`${transaction.paymentDetail} - ${formatMoney(transaction.amount, tooltipData.unit)}`}
							</text>
						</a>
					))}
				</g>
			)}

			{/* Legende */}
			<rect x="0" y="0" width={width} height={margin} fill="#ccc" />
			{stores.map((store, index) => {
				const label = store.bankName || `Bank ${store.bankAccountId}`;
				const columnWidth = width / stores.length;
				return (
					<g key={store.bankAccountId} className="GraphAgenda" transform={`translate(${index * columnWidth}, 0)`}>
						<line x1="2" y1="7" x2="12" y2="7" style={{ stroke: colors[index % colors.length], strokeWidth: 2 }} />
						<text x="16" y="11" fill={colors[index % colors.length]}>
							{label.length > 18 ? `${label.slice(0, 17)}…` : label}
						</text>
					</g>
				);
			})}

			<g>
				<line x1="0" y1={margin} x2={width} y2={margin} style={{ stroke: "rgb(102,102,102)", strokeWidth: 1 }} />
				<line x1="0" y1={yZero} x2={width} y2={yZero} stroke="#000" strokeWidth="1.6" />
				<line x1="0" y1={height + margin} x2={width} y2={height + margin} style={{ stroke: "rgb(102,102,102)", strokeWidth: 1.5 }} />
				<text x="6" y={margin + 14} fill="#222" fontSize="13">{formatMoney(max, axisUnit)}</text>
				<text x="6" y={height + margin - 6} fill="#222" fontSize="13">{formatMoney(min, axisUnit)}</text>
			</g>
		</svg>
	);
};

export default BankBalanceGraph;
