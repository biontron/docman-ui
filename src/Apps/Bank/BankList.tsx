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

import React, { useEffect, useContext, useState } from "react";
import { observer } from "mobx-react";
import { Fragment } from "react";
import { useParams } from "react-router-dom";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import api from "../../lib/api";
import { courseFromAccountXml, monthBounds, steppedSaldo, yearDays } from "../../lib/bankCourse";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import BankBalanceGraph from "../../Components/Bank/BankBalanceGraph.Component";
import OnlineBankingUpdateDialog from "../../Components/Bank/OnlineBankingUpdateDialog";

type CoursePoint = { day: number; saldo: number; date: string; transactions: { id: string; amount: number; paymentDetail: string }[] };
type Course = { saldoInit: number; unit: string; points: CoursePoint[] };

function combineCourses(courses: Course[]): Course["points"] {
	const days = Array.from(new Set(courses.flatMap((course) => course.points.map((point) => point.day)))).sort((left, right) => left - right);
	const carried = courses.map((course) => course.saldoInit);
	return days.map((day) => {
		let date = "";
		const transactions: Course["points"][number]["transactions"] = [];
		courses.forEach((course, index) => {
			const hit = course.points.find((point) => point.day === day);
			if (!hit) {
				return;
			}
			carried[index] = hit.saldo;
			date = hit.date;
			transactions.push(...hit.transactions);
		});
		return {
			day,
			date,
			transactions,
			saldo: Math.round(carried.reduce((sum, value) => sum + value, 0) * 100) / 100,
		};
	});
}

function BankCourse({ course, pending, label, unit, year }: { course?: Course; pending: boolean; label: string; unit?: string; year: number }) {
	const { formatMoney } = useTenantDisplay();
	if (pending) {
		return <p className="bank-course-wait">Kontoverlauf wird geladen</p>;
	}
	if (!course) {
		return <p className="bank-course-wait">Kontoverlauf nicht verfügbar</p>;
	}
	const width = 640;
	const height = 200;
	const margin = 16;
	const plotWidth = width - margin;
	const plotHeight = height - 2 * margin;
	const lastDay = yearDays(year);
	const stepX = plotWidth / lastDay;
	const steps = steppedSaldo(course.saldoInit, course.points, lastDay);
	const samples = [...steps.map(([, saldo]) => saldo), 0];
	const rawMin = Math.min(...samples);
	const rawMax = Math.max(...samples);
	const pad = (rawMax - rawMin) * 0.08 || 1;
	const min = rawMin - pad;
	const max = rawMax + pad;
	const span = max - min || 1;
	const yOf = (saldo: number) => margin + plotHeight - ((saldo - min) / span) * plotHeight;
	const points = steps.map(([day, saldo]) => `${day * stepX},${yOf(saldo)}`).join(" ");
	const zeroY = yOf(0);

	return (
		<svg className="bank-course-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
			<rect width={width} height={height} fill="#eeeeee" />
			{monthBounds(year).map((month) => (
				month.start > 1 ? <line key={month.name} x1={month.start * stepX} y1={margin} x2={month.start * stepX} y2={height - margin} stroke="#808080" strokeWidth="1" strokeDasharray="1 2" /> : null
			))}
			<polyline points={points} fill="none" stroke="#0074d9" strokeWidth="1.6" />
			<line x1={0} y1={zeroY} x2={plotWidth} y2={zeroY} stroke="#000" strokeWidth="1.4" />
			<text x="6" y={margin + 13} fill="#222" fontSize="13">{formatMoney(max, unit)}</text>
			<text x="6" y={height - margin - 4} fill="#222" fontSize="13">{formatMoney(min, unit)}</text>
		</svg>
	);
}

const BankList: React.FC = observer(() => {
	const { formatMoney } = useTenantDisplay();
	const rootStore = useContext(RootStoreContext);
	const { tenantId, yearId } = useParams(); // Holt tenantId aus den URL-Parametern
	const [courses, setCourses] = useState<Record<string, Course>>({});
	const [failedCourses, setFailedCourses] = useState<Record<string, true>>({});
	const [onlineUpdateFor, setOnlineUpdateFor] = useState<{ kto: string; label: string; kind: string } | null>(null);

	useEffect(() => {
		if (!tenantId || !yearId || !rootStore) {
			return;
		}
		const summary = rootStore.bankBalancesStore0;
		const current = summary.tenantId === tenantId && summary.yearId === yearId && summary.bankAccountId === "0" && !summary.isCacheExpired();
		if (!current) {
			void summary.load(tenantId, Number(yearId), "0");
		}
	}, [rootStore, tenantId, yearId]);

	useEffect(() => {
		if (!tenantId || !yearId || !rootStore) {
			return;
		}
		const accounts = Array.from(rootStore.bankListStore.banks.keys());
		if (accounts.length === 0) {
			return;
		}
		let cancelled = false;
		setCourses({});
		setFailedCourses({});
		for (const kto of accounts) {
			api.getText(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(kto)}`).then((xml) => {
				if (cancelled) {
					return;
				}
				const course = courseFromAccountXml(xml, Number(yearId));
				if (!course) {
					setFailedCourses((previous) => ({ ...previous, [kto]: true }));
					return;
				}
				setCourses((previous) => ({ ...previous, [kto]: course }));
			}).catch(() => {
				if (!cancelled) {
					setFailedCourses((previous) => ({ ...previous, [kto]: true }));
				}
			});
		}
		return () => {
			cancelled = true;
		};
	}, [rootStore, tenantId, yearId, rootStore?.bankListStore.cacheTimestamp]);

	if (!tenantId) {
		return <div>Tenant is missing.</div>;
	}
	if (!yearId) {
		return <div>Year is missing.</div>;
	}

	const banks = Array.from(rootStore!.bankListStore.banks.values()).sort((a, b) => {
		const label = (bank: typeof a) => bank.BankAccountDetail.AccountNick || bank.BankAccountDetail.AccountName || bank.kto;
		return label(a).localeCompare(label(b), "de", { sensitivity: "base", numeric: true })
			|| a.kto.localeCompare(b.kto, "de", { numeric: true });
	});
	const detailsPending = rootStore!.bankListStore.isLoading && banks.length === 0;
	const coursesReady = banks.every((bank) => courses[bank.kto] || failedCourses[bank.kto]);
	const loadedCourses = banks.flatMap((bank) => courses[bank.kto] ? [courses[bank.kto]] : []);
	const overviewSeries = coursesReady
		? [
			{
				bankAccountId: "0",
				bankName: "Summe",
				saldoInitAmount: loadedCourses.reduce((sum, course) => sum + course.saldoInit, 0),
				unit: "EUR",
				isLoading: false,
				tenantId,
				yearId,
				balances: combineCourses(loadedCourses).map((point) => ({
					day: point.day,
					saldo: point.saldo,
					date: new Date(`${point.date}T00:00:00`),
					Transactions: point.transactions,
				})),
			},
			...banks.flatMap((bank) => {
				const course = courses[bank.kto];
				if (!course) {
					return [];
				}
				return [{
					bankAccountId: bank.kto,
					bankName: bank.BankAccountDetail.AccountNick || bank.kto,
					saldoInitAmount: course.saldoInit,
					unit: course.unit,
					isLoading: false,
					tenantId,
					yearId,
					balances: course.points.map((point) => ({
						day: point.day,
						saldo: point.saldo,
						date: new Date(`${point.date}T00:00:00`),
						Transactions: point.transactions,
					})),
				}];
			}),
		]
		: [];

	const money = (value: string, unit?: string) => formatMoney(value, unit);
	const blocks = (value: string | null) => (value || "").replace(/\s/g, "").replace(/(.{4})(?=.)/g, "$1 ");
	const base = `/${rootStore!.i18nStore.lang}/${tenantId}/${yearId}/banks`;

	const settingsBanks = `/${rootStore!.i18nStore.lang}/${tenantId}/${yearId}/settings/banks`;

	return (
		<Fragment>
			<p>
				<a className="action-button" href={settingsBanks}>Kontoeinstellungen</a>
			</p>
			<h2>Übersicht aller Bankbewegungen</h2>
			<div className="bank-summary-slot">
				{overviewSeries.length > 0 ? <BankBalanceGraph stores={overviewSeries}/> : <p className="bank-course-wait">Kontoverlauf wird geladen</p>}
			</div>
			<h2>Übersicht aller Bankverbindungen</h2>
			{detailsPending ? <p>Kontodetails werden geladen</p> : null}
			{detailsPending ? null : banks.map((bank) => {
				const detail = bank.BankAccountDetail;
				const status = bank.Status;
				const unit = courses[bank.kto]?.unit || rootStore!.bankBalancesStore0.unit;
				const accountHref = `${base}/${bank.kto}`;
				const rows: Array<[string, React.ReactNode]> = [
					["Kontotyp:", bank.kind === "PayPal" ? "PayPal" : bank.kind === "Kasse" ? "Kasse" : "Bank"],
					["Bank Name:", detail.BankName],
					["Konto Name:", <a href={accountHref}>{detail.AccountName || bank.kto}</a>],
					["Konto Kurzname:", <a href={accountHref}>{detail.AccountNick || bank.kto}</a>],
					["Kontonummer:", detail.KTNR],
					["IBAN / BIC:", detail.IBAN ? <a href={accountHref}>{`${blocks(detail.IBAN)} / ${detail.BIC || ""}`}</a> : `${blocks(detail.IBAN)} / ${detail.BIC || ""}`],
					["KontoNr / BLZ:", `${blocks(detail.KTNR)} / ${detail.BLZ || ""}`],
					["Konto Inhaber Name:", detail.CustomerName],
					["Benutzerkennung:", detail.UserID || detail.CustomerID],
				];
				return (
					<section key={bank.kto} className="bank-connection">
						<h3>Bankverbindung '<a href={accountHref}>{bank.kto}</a>'</h3>
						<ul className="bank-nav">
							<li><a className="action-button" href={accountHref}>Kontoauszug anzeigen…</a></li>
							{bank.hasOnlineBanking ? (
								<li>
									<button
										type="button"
										onClick={() => setOnlineUpdateFor({
											kto: bank.kto,
											label: detail.AccountNick || detail.AccountName || bank.kto,
											kind: bank.kind || "Bank",
										})}
									>
										per Onlinebanking aktualisieren…
									</button>
								</li>
							) : null}
						</ul>
						<table className="bank-detail">
							<thead>
								<tr>
									<th colSpan={2}>Bank Stammdaten</th>
									<th>Kontobewegungen</th>
									<th>Aktivität</th>
								</tr>
							</thead>
							<tbody>
								{rows.map((row, index) => (
									<tr key={String(row[0])}>
										<th>{row[0]}</th>
										<td>{row[1]}</td>
										{index === 0 && (
											<td className="bank-course-cell" rowSpan={rows.length}>
												<BankCourse course={courses[bank.kto]} pending={!courses[bank.kto] && !failedCourses[bank.kto]} unit={unit} year={Number(yearId)} label={`Verlauf ${bank.kto}`} />
												<div className="bank-figures">
													<div><span>Startsaldo</span><strong>{status ? money(status.saldoInitAmount, unit) : ""}</strong></div>
													<div><span>Endsaldo</span><strong>{status ? money(status.saldoClosingAmount, unit) : ""}</strong></div>
													<div><span>Zahlungseingänge</span><strong>{status ? `${status.creditCount} Buchungen über insgesamt ${money(status.creditValue, unit)}` : ""}</strong></div>
													<div><span>Zahlungsausgänge</span><strong>{status ? `${status.debitCount} Buchungen über insgesamt ${money(status.debitValue, unit)}` : ""}</strong></div>
												</div>
											</td>
										)}
										{index === 0 && (
											<td className="bank-activity-cell" rowSpan={rows.length}>
												<ul className="bank-nav bank-nav-stack">
													<li><button type="button">Daueraufträge zuordnen...<br/>(Dokumente erstellen und verknüpfen)</button></li>
													<li><button type="button">Bankbewegungen Automatching...<br/>(mit Dokumenten verknüpfen)</button></li>
													<li><button type="button">Übersicht aller Daueraufträge...<br/>(mit diesem Bankkonto)</button></li>
												</ul>
											</td>
										)}
									</tr>
								))}
								<tr className="bank-edit-row">
									<th>Bearbeiten</th>
									<td className="bank-column-action">
										<a className="action-button" href={`${accountHref}/connection`}>Stammdaten bearbeiten</a>
									</td>
									<td className="bank-column-action">
										<a className="action-button" href={`${accountHref}/edit`}>Kontobewegungen bearbeiten</a>
									</td>
									<td className="bank-column-action" />
								</tr>
							</tbody>
						</table>
					</section>
				);
			})}
			{onlineUpdateFor && tenantId && yearId ? (
				<OnlineBankingUpdateDialog
					open={Boolean(onlineUpdateFor)}
					tenantId={tenantId}
					yearId={yearId}
					bankAccount={onlineUpdateFor.kto}
					bankLabel={onlineUpdateFor.label}
					kind={onlineUpdateFor.kind}
					onClose={() => setOnlineUpdateFor(null)}
					onFinished={(ok) => {
						if (!ok || !rootStore || !tenantId || !yearId) {
							return;
						}
						void rootStore.bankListStore.load(tenantId, Number(yearId));
						void rootStore.bankBalancesStore0.load(tenantId, Number(yearId), "0");
					}}
				/>
			) : null}
		</Fragment>
	);
});

export default BankList;