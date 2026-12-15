import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { MatchGroup, readGroup } from "../../lib/suggestions";
import { reportFailure } from "../../lib/statusMessage";
import { MatchComparison } from "../../Components/Bank/SuggestionTable";
import { useWaitCursor } from "../../Components/Bank/MatchFocus";
import { useTenantDisplay } from "../../lib/tenantDisplay";

type StackRow = {
	className: string;
	rest: string;
	bank: string;
	id: string;
	date: string;
	amount: string;
	recipient: string;
	purpose: string;
	binder: string;
	paymentId: string;
	paymentBank: string;
	documents: string;
	posten: string[];
	group: MatchGroup | null;
};

type Stack = {
	open: string;
	explained: string;
	rest: string;
	rows: StackRow[];
};

const classTitle: Record<string, string> = {
	full: "Full-Match",
	single: "Single-Match",
	group: "Group-Match",
	partly: "Partly-Match",
	none: "ohne Gegenstück",
};

function text(node: Element, name: string): string {
	return node.getAttribute(name) || "";
}

function readStack(xml: string): Stack {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.getElementsByTagName("Stack")[0];
	if (!root) {
		return { open: "0.00", explained: "0.00", rest: "0.00", rows: [] };
	}
	const rows = Array.from(root.children).filter((node) => node.localName === "Row").map((row) => {
		const group = Array.from(row.children).find((node) => node.localName === "Group");
		const payment = group ? Array.from(group.children).find((node) => node.localName === "Payment") : undefined;
		const processes = group ? Array.from(group.children).filter((node) => node.localName === "Process") : [];
		const posten = processes.flatMap((process) => Array.from(process.children).filter((node) => node.localName === "Posten").map((item) => item.getAttribute("id") || "")).filter(Boolean);
		return {
			className: text(row, "class"),
			rest: text(row, "rest"),
			bank: text(row, "bank"),
			id: text(row, "id"),
			date: text(row, "date"),
			amount: text(row, "amount"),
			recipient: text(row, "recipient"),
			purpose: text(row, "purpose"),
			binder: text(row, "binder"),
			paymentId: payment?.getAttribute("id") || text(row, "id"),
			paymentBank: payment?.getAttribute("bank") || text(row, "bank"),
			documents: processes.map((process) => process.getAttribute("name") || process.getAttribute("description") || process.getAttribute("id") || "").filter(Boolean).join(", "),
			posten,
			group: group ? readGroup(group) : null,
		};
	});
	return {
		open: text(root, "open"),
		explained: text(root, "explained"),
		rest: text(root, "rest"),
		rows,
	};
}

const Matchings: React.FC = () => {
	const { lang, tenantId, yearId } = useParams();
	const { formatDate, formatMoney } = useTenantDisplay(tenantId);
	const [side, setSide] = useState("payment");
	const [bank, setBank] = useState("");
	const [banks, setBanks] = useState<string[]>([]);
	const [kind, setKind] = useState("");
	const [data, setData] = useState<Stack>({ open: "0.00", explained: "0.00", rest: "0.00", rows: [] });
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState("");
	const [tick, setTick] = useState(0);
	useWaitCursor(loading);

	useEffect(() => {
		if (!tenantId || !yearId) {
			return;
		}
		const ctrl = new AbortController();
		let active = true;
		setLoading(true);
		const params = new URLSearchParams();
		params.set("side", side);
		if (bank) {
			params.set("banks", bank);
		}
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/matchings?${params.toString()}`, false, ctrl.signal)
			.then((xml) => {
				if (!active) {
					return;
				}
				const stack = readStack(xml);
				setData(stack);
				if (!bank) {
					setBanks(Array.from(new Set(stack.rows.map((row) => row.bank).filter(Boolean))).sort());
				}
				setMessage("");
			})
			.catch((error) => {
				if (!active || (error instanceof DOMException && error.name === "AbortError")) {
					return;
				}
				setMessage(reportFailure(error));
			})
			.finally(() => {
				if (active) {
					setLoading(false);
				}
			});
		return () => {
			active = false;
			ctrl.abort();
		};
	}, [tenantId, yearId, side, bank, tick]);

	const visible = data.rows.filter((row) => kind === "" || row.className === kind);
	const finished = data.rows.filter((row) => row.className === "full");

	const linkFor = (row: StackRow) => {
		if (!lang || !tenantId || !yearId) {
			return "#";
		}
		if (side === "process") {
			return `/${lang}/${tenantId}/${yearId}/binders/${row.binder}/processes/${row.id}/payment`;
		}
		return `/${lang}/${tenantId}/${yearId}/banks/${row.bank}/assign/${row.id}`;
	};

	const commitRow = async (row: StackRow) => {
		if (!tenantId || !yearId || row.posten.length === 0) {
			return;
		}
		setLoading(true);
		const body = `<check payment="${row.paymentId}" partial="false">${row.posten.map((id) => `<Posten id="${id}"/>`).join("")}</check>`;
		try {
			await api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(row.paymentBank)}/accountings/${encodeURIComponent(row.paymentId)}/match-commit`, body);
			setMessage("Das Stück ist verknüpft.");
			setTick((current) => current + 1);
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setLoading(false);
		}
	};

	const commitFinished = async () => {
		if (!tenantId || !yearId || finished.length === 0) {
			return;
		}
		setLoading(true);
		try {
			const xml = await api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/matchings/apply`, "<apply/>");
			const root = new DOMParser().parseFromString(xml, "application/xml").documentElement;
			const written = root?.getAttribute("written") || "0";
			const skipped = root?.getAttribute("skipped") || "0";
			setMessage(`Stapellauf: ${written} geschrieben, ${skipped} übersprungen.`);
			setTick((current) => current + 1);
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setLoading(false);
		}
	};

	const saldoDone = Number(data.rest) === 0;
	return (
		<div>
			{loading ? (
				<p className="bank-course-wait" role="status">
					<span className="mail-wait">
						<span className="mail-wait-icon" aria-hidden="true" />
						Zuordnungen werden geladen
					</span>
				</p>
			) : (
				<p className={saldoDone ? "match-saldo is-done" : "match-saldo"}>
					Offene Bank {formatMoney(data.open)} · davon exakt erklärt {formatMoney(data.explained)} · noch offen {formatMoney(data.rest)}
				</p>
			)}
			<form className="match-window" onSubmit={(event) => event.preventDefault()}>
				<label>
					Seite
					<select value={side} onChange={(event) => setSide(event.target.value)}>
						<option value="payment">Offene Bank</option>
						<option value="process">Offene Belege</option>
					</select>
				</label>
				<label>
					Bankverbindung
					<select value={bank} onChange={(event) => setBank(event.target.value)}>
						<option value="">Alle</option>
						{banks.map((item) => <option key={item} value={item}>{item}</option>)}
					</select>
				</label>
				<label>
					Match-Art
					<select value={kind} onChange={(event) => setKind(event.target.value)}>
						<option value="">Alle</option>
						<option value="full">Full-Match</option>
						<option value="single">Single-Match</option>
						<option value="group">Group-Match</option>
						<option value="partly">Partly-Match</option>
						<option value="none">ohne Gegenstück</option>
					</select>
				</label>
				<button type="button" disabled={finished.length === 0 || loading} onClick={() => { void commitFinished(); }}>Fertige Stücke verknüpfen</button>
			</form>
			{message ? <p>{message}</p> : null}
			{loading ? null : (
			<>
			<aside className="match-legend">
				<p><span className="match-swatch is-bank" /> Die blaue Zeile ist die Kontobewegung und wird nicht bewertet.</p>
				<p><span className="match-swatch is-done" /> Grün: der Indikator trifft. Beim Datum liegt die Zahlung im perfekten Fenster.</p>
				<p><span className="match-swatch is-part" /> Gelb: der Indikator trifft teilweise. Beim Datum nur im weiteren Fenster.</p>
				<p><span className="match-swatch is-miss" /> Rot: der Indikator trifft nicht.</p>
			</aside>
			<table className="match-stack">
				<thead>
					<tr>
						<th>Datum</th>
						<th>Betrag</th>
						<th>Empfänger</th>
						<th>Match-Art</th>
						<th>Belege</th>
						<th>Rest</th>
					</tr>
				</thead>
				<tbody>
					{visible.map((row) => {
						const linkable = row.className === "single" || row.className === "group" || row.className === "full";
						return (
						<React.Fragment key={`${row.bank}-${row.id}`}>
							<tr>
								<td>{formatDate(row.date)}</td>
								<td>{formatMoney(row.amount)}</td>
								<td>{row.recipient}</td>
								<td>{classTitle[row.className] || row.className}</td>
								<td>{row.documents}</td>
								<td>{formatMoney(row.rest)}</td>
							</tr>
							{row.group && lang && tenantId && yearId ? (
								<tr className="match-stack-compare">
									<td colSpan={6}>
										{row.group.reasons.length > 0 ? <p>{row.group.reasons.map((item) => item.text).join(" ")}</p> : null}
										<MatchComparison
											lang={lang}
											tenantId={tenantId}
											yearId={yearId}
											group={row.group}
											actions={linkable ? (
												<button type="button" onClick={() => { void commitRow(row); }}>Verknüpfen</button>
											) : (
												<a href={linkFor(row)}>Rest schließen</a>
											)}
										/>
									</td>
								</tr>
							) : (
								<tr className="match-stack-compare">
									<td colSpan={6}><a href={linkFor(row)}>Rest schließen</a></td>
								</tr>
							)}
						</React.Fragment>
						);
					})}
				</tbody>
			</table>
			</>
			)}
		</div>
	);
};

export default Matchings;
