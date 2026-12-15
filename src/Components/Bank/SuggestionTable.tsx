import React, { useEffect, useRef, useState } from "react";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { MatchCheck, MatchGroup, MatchHit, MatchProcess, dayLabel, hitTitle, levelLabel, matchGroupKey, markLevel } from "../../lib/suggestions";

type Props = {
	lang: string;
	tenantId: string;
	yearId: string;
	groups: MatchGroup[];
	loading?: boolean;
	busy: string;
	onCommit: (group: MatchGroup) => void;
	onInvite: (group: MatchGroup, task: string) => void;
	onPattern: (owner: string) => void;
	onReject?: (group: MatchGroup) => void;
	check: MatchCheck | null;
	partial: boolean;
	onCheck: (postenIds: string[], partial: boolean) => void;
	onPartial: (partial: boolean) => void;
	onSkip: () => void;
};

type GroupProps = {
	lang: string;
	tenantId: string;
	yearId: string;
	group: MatchGroup;
	busy: string;
	picked: boolean;
	onPick: (picked: boolean) => void;
	onCommit: (group: MatchGroup) => void;
	onInvite: (group: MatchGroup, task: string) => void;
	onPattern: (owner: string) => void;
	onReject?: (group: MatchGroup) => void;
	canCommit: boolean;
	cursor: boolean;
};

function tone(level: string): string {
	if (level === "done") {
		return "match-done";
	}
	if (level === "part") {
		return "match-part";
	}
	if (level === "none") {
		return "match-miss";
	}
	return "";
}

function cellTone(process: MatchProcess, field: string): string {
	const mark = process.marks.find((item) => item.field === field);
	return mark ? tone(mark.level) : "";
}

function reason(group: MatchGroup, field: string): string {
	return group.reasons.find((item) => item.field === field)?.text || "";
}

function markNote(process: MatchProcess, field: string): string {
	const mark = process.marks.find((item) => item.field === field);
	if (!mark) {
		return "";
	}
	const label = levelLabel(mark.level);
	const hit = mark.hits[0] ? hitTitle(mark.hits[0]) : "";
	return [label, hit].filter(Boolean).join(" · ");
}

function markText(text: string, hits: MatchHit[], level: string): React.ReactNode {
	const needle = hits.map((hit) => hit.want || hit.text).find((value) => value && text.toLowerCase().includes(value.toLowerCase().slice(0, Math.min(12, value.length))));
	if (!needle) {
		return text;
	}
	const at = text.toLowerCase().indexOf(needle.toLowerCase().slice(0, Math.min(needle.length, 24)));
	if (at < 0) {
		return text;
	}
	const end = at + Math.min(needle.length, text.length - at);
	const className = hits.some((hit) => hit.kind === "ocr") ? "match-hit is-ocr" : level === "done" ? "match-hit is-done" : "match-hit is-part";
	return <>{text.slice(0, at)}<mark className={className} title={hits.map(hitTitle).filter(Boolean).join(" · ")}>{text.slice(at, end)}</mark>{text.slice(end)}</>;
}

const classTitle: Record<string, string> = {
	full: "Full-Match",
	single: "Single-Match",
	group: "Group-Match",
	partly: "Partly-Match",
};

const SuggestionTable: React.FC<Props> = ({ lang, tenantId, yearId, groups, loading = false, busy, onCommit, onInvite, onPattern, onReject, check, partial, onCheck, onPartial, onSkip }) => {
	const { formatMoney } = useTenantDisplay(tenantId);
	const [picked, setPicked] = useState<Record<string, boolean>>({});
	const [query, setQuery] = useState("");
	const [cursor, setCursor] = useState(0);
	const onCheckRef = useRef(onCheck);
	onCheckRef.current = onCheck;
	useEffect(() => {
		const best = groups.find((group) => group.className === "full")
			|| groups.find((group) => group.className === "single")
			|| groups.find((group) => group.className === "group")
			|| groups[0];
		setPicked(best ? { [matchGroupKey(best)]: true } : {});
		setCursor(0);
	}, [groups]);
	const bands = ["full", "single", "group", "partly"].map((key) => ({
		title: classTitle[key],
		groups: groups.filter((group) => (group.className || "partly") === key),
	})).map((band) => ({
		...band,
		groups: band.groups.filter((group) => {
			const hay = [group.payments[0]?.purpose, group.payments[0]?.recipient, group.processes[0]?.name, group.processes[0]?.ownerName, group.processes[0]?.ref, group.posten.map((post) => post.text).join(" ")].join(" ").toLowerCase();
			return query.trim() === "" || hay.includes(query.trim().toLowerCase());
		}),
	})).filter((band) => band.groups.length > 0);
	const visible = bands.flatMap((band) => band.groups);
	useEffect(() => {
		const ids = groups.filter((group) => picked[matchGroupKey(group)]).flatMap((group) => group.posten.map((post) => post.id));
		onCheckRef.current(ids, partial);
	}, [picked, partial, groups]);
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
				return;
			}
			if (event.key === "ArrowDown" || event.key === "ArrowUp") {
				event.preventDefault();
				setCursor((current) => {
					if (visible.length === 0) {
						return 0;
					}
					const next = event.key === "ArrowDown" ? current + 1 : current - 1;
					return (next + visible.length) % visible.length;
				});
			} else if (event.key === " ") {
				event.preventDefault();
				const group = visible[cursor];
				if (group) {
					const key = matchGroupKey(group);
					setPicked((current) => ({ ...current, [key]: !current[key] }));
				}
			} else if (event.key === "Enter") {
				const group = visible[cursor];
				if (group && (group.auto || (picked[matchGroupKey(group)] && check?.commit))) {
					event.preventDefault();
					onCommit(group);
				}
			} else if (event.key === "Escape") {
				event.preventDefault();
				onSkip();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [visible, cursor, picked, check, onCommit, onSkip]);
	const saldoClass = check?.level === "done" ? "match-saldo is-done" : "match-saldo";
	return (
		<div className="match-groups">
			<form className="match-window" onSubmit={(event) => event.preventDefault()}>
				<label>
					Suche
					<input type="search" value={query} placeholder="Geber, Betrag, Belegnummer" onChange={(event) => setQuery(event.target.value)} />
				</label>
			</form>
			<p className={saldoClass}>
				Bewegung {formatMoney(groups[0]?.payments[0]?.amount || 0)} · gewählt {formatMoney(check?.sum || 0)} · Rest {formatMoney(check?.rest || 0)}
				<button type="button" onClick={() => onPartial(!partial)}>{partial ? "Teilzahlung ist gesetzt" : "Teilzahlung"}</button>
			</p>
			{check && check.preview.length > 0 ? (
				<section className="match-preview">
					<h2>Buchungsvorschau</h2>
					<ul>
						{check.preview.map((line) => (
							<li key={`${line.process}-${line.posten}`}>Zahlung {formatMoney(line.amount)} · Soll {line.debit} · Haben {line.credit}</li>
						))}
					</ul>
				</section>
			) : null}
			{!loading && groups.length === 0 ? <p>Es gibt keinen Vorschlag.</p> : null}
			{bands.map((band, index) => (
				<section key={band.title}>
					{index > 0 ? <hr className="match-split" /> : null}
					<h2>{band.title}</h2>
					{band.groups.map((group) => (
						<GroupTable
							key={matchGroupKey(group)}
							lang={lang}
							tenantId={tenantId}
							yearId={yearId}
							group={group}
							busy={busy}
							picked={Boolean(picked[matchGroupKey(group)])}
							canCommit={group.auto || (Boolean(picked[matchGroupKey(group)]) && Boolean(check?.commit))}
							cursor={visible[cursor] ? matchGroupKey(visible[cursor]) === matchGroupKey(group) : false}
							onPick={(value) => setPicked((current) => ({ ...current, [matchGroupKey(group)]: value }))}
							onCommit={onCommit}
							onInvite={onInvite}
							onPattern={onPattern}
							onReject={onReject}
						/>
					))}
				</section>
			))}
			<aside className="match-legend">
				<p><strong>Legende</strong></p>
				<p><span className="match-swatch is-bank" /> Die blaue Zeile ist die Kontobewegung. Sie ist die Vorlage und wird nicht bewertet.</p>
				<p><span className="match-swatch is-done" /> Grün: der Indikator trifft die Vorlage. Beim Betrag heißt das betragsgenau, bis auf einen halben Cent Rundung.</p>
				<p><span className="match-swatch is-done" /> Grün beim Datum: die Zahlung liegt im perfekten Fenster.</p>
				<p><span className="match-swatch is-part" /> Gelb: der Indikator trifft teilweise. Beim Datum heißt das: nur im weiteren, potentiellen Fenster.</p>
				<p><span className="match-swatch is-miss" /> Rot: der Indikator trifft nicht. Beim Datum liegt die Zahlung außerhalb beider Fenster.</p>
				<p>Full-Match: der Betrag geht auf, das Datum liegt im perfekten Fenster, Nummer oder Geber, Text und Gegenkonto sind grün, die Gruppe ist eindeutig und lädt nichts ein. Single-Match: ein Posten, der Betrag geht auf den Cent auf, andere Felder dürfen gelb oder rot sein. Group-Match: mehrere gleichgerichtete Posten desselben Gebers, die Summe geht auf. Partly-Match: es fehlt ein Betrag. Der fehlende Euro-Betrag steht in der Zeile, der Betrag wird nicht grün.</p>
				<p>Verknüpfen steht in der ersten Spalte. Bei einem Eintrag gilt der Button für diesen Eintrag, bei mehreren Zeilen für die ganze Gruppe. Der Sammelklick schreibt nur ein Full-Match. Gutschrift, Mahngebühr und Skonto legt nur ein Klick an.</p>
				<p>Neben der Farbe steht „voll“, „teil“ oder „fehlt“. Die graue Zeile „Beleg“ zeigt Werte aus der Document Intelligence. Fuzzy- und OCR-Treffer sind gelb bzw. unterstrichen; die Quelle steht als Tooltip und unter dem Wert.</p>
			</aside>
		</div>
	);
};

const GroupTable: React.FC<GroupProps> = ({ lang, tenantId, yearId, group, busy, picked, canCommit, cursor, onPick, onCommit, onInvite, onPattern, onReject }) => {
	const { formatDate, formatMoney } = useTenantDisplay(tenantId);
	const payment = group.payments[0];
	if (!payment) {
		return null;
	}
	const note = group.reasons.filter((item) => item.field === "unique" || item.field === "bundle" || item.field === "direction" || item.field === "counterparty" || item.field === "offset" || item.field === "template" || item.field === "learned" || item.field === "amount").map((item) => item.text).join(" ");
	const key = matchGroupKey(group);
	const several = group.processes.length > 1 || group.payments.length > 1;
	return (
		<section>
			{note ? <p>{note}</p> : null}
			{group.offset ? <p>Hebt sich auf mit {formatDate(group.offset.date)} {formatMoney(group.offset.amount)} {group.offset.recipient}.</p> : null}
			{group.processes[0]?.owner ? <button type="button" disabled={busy !== ""} onClick={() => onPattern(group.processes[0].owner)}>Zahlungsmuster vorschlagen</button> : null}
			{group.invites.map((invite) => (
				invite.blocked ? <p key={invite.task}>Mahngebühr {invite.amount} liegt über dem Limit von {invite.limit} EUR.</p>
				: <button key={`${invite.task}-${invite.source}`} type="button" disabled={busy !== ""} onClick={() => onInvite(group, invite.task)}>
					{invite.task === "CommodityTask" ? "Gutschrift anlegen" : invite.task === "DiscountTask" ? "Skonto anlegen" : invite.task === "PeriodicPayment" ? "Dauerbezug anlegen" : "Mahngebühr anlegen"}
				</button>
			))}
			<MatchComparison
				lang={lang}
				tenantId={tenantId}
				yearId={yearId}
				group={group}
				picked={picked}
				cursor={cursor}
				actions={(
					<>
						<input type="checkbox" checked={picked} aria-label="Diese Zuordnung auswählen" onChange={(event) => onPick(event.target.checked)} />
						<button type="button" disabled={busy !== "" || !canCommit} aria-label={several ? "Ganze Gruppe verknüpfen" : "Diesen Eintrag verknüpfen"} onClick={() => onCommit(group)}>
							{busy === key ? "Verknüpfen…" : "Verknüpfen"}
						</button>
						{onReject && group.processes.length > 0 ? (
							<button type="button" disabled={busy !== ""} title="Dieser Vorgang gehört nicht zu dieser Zahlung. Der Vorschlag erscheint nicht wieder." onClick={() => onReject(group)}>
								Passt nicht
							</button>
						) : null}
					</>
				)}
			/>
		</section>
	);
};

export const MatchComparison: React.FC<{
	lang: string;
	tenantId: string;
	yearId: string;
	group: MatchGroup;
	picked?: boolean;
	cursor?: boolean;
	actions?: React.ReactNode;
}> = ({ lang, tenantId, yearId, group, picked = false, cursor = false, actions }) => {
	const { formatDate, formatMoney } = useTenantDisplay(tenantId);
	const [openHits, setOpenHits] = useState(false);
	const payment = group.payments[0];
	if (!payment) {
		return null;
	}
	const amountReason = reason(group, "amount");
	const quality = group.level === "done" || group.level === "part" || group.level === "none" ? group.level : "";
	const evidenceRows = group.processes.filter((process) => process.evidenceRow);
	const allHits = group.processes.flatMap((process) => process.marks.flatMap((mark) => mark.hits.map((hit) => ({ field: mark.field, hit }))));
	const span = group.payments.length + evidenceRows.length + Math.max(group.posten.length, group.processes.length) + (group.sum ? 1 : 0) + (openHits && allHits.length > 0 ? 1 : 0);
	let pickPlaced = false;
	const pickCell = actions ? (
		<td className={quality ? `match-pick match-pick-${quality}` : "match-pick"} rowSpan={span}>
			{actions}
		</td>
	) : null;
	const purposeHits = group.processes.flatMap((process) => process.marks.find((mark) => mark.field === "purpose")?.hits || []);
	return (
			<table className={`match-group${picked ? " is-picked" : ""}${cursor ? " is-cursor" : ""}`}>
				<thead>
					<tr>
						{actions ? <th>Auswahl</th> : null}
						<th>Eintrag</th>
						<th>Betrag</th>
						<th>Datum</th>
						<th>Belegnummer</th>
						<th>Vorgangsnummer</th>
						<th>Text</th>
						<th>Gegenkonto</th>
					</tr>
				</thead>
				<tbody>
					{group.payments.map((row) => (
						<tr key={row.id} className="match-bank">
							{actions && !pickPlaced ? (pickPlaced = true, pickCell) : null}
							<td>
								<a href={`/${lang}/${tenantId}/${yearId}/banks/${row.bank}/assign/${row.id}`}>{row.id}</a>
							</td>
							<td>{formatMoney(row.amount, row.unit)}</td>
							<td>{formatDate(row.date)}</td>
							<td>{row.customer}</td>
							<td>{row.endtoend}</td>
							<td title={purposeHits.map(hitTitle).filter(Boolean).join(" · ")}>{markText(row.purpose, purposeHits, purposeHits.some((hit) => hit.kind === "exact" || hit.source === "rule") ? "done" : "part")}</td>
							<td>
								{row.iban}
								{row.iban && row.creditor ? <br /> : null}
								{row.creditor}
								{row.recipient ? <><br />{row.recipient}</> : null}
							</td>
						</tr>
					))}
					{evidenceRows.map((row) => {
						const evidence = row.evidenceRow!;
						return (
							<tr key={`evidence-${row.id}`} className="match-evidence">
								<td>Beleg<span className="match-note">{evidence.quality ? `Qualität ${evidence.quality}` : ""}</span></td>
								<td>{evidence.payable ? formatMoney(evidence.payable) : ""}</td>
								<td>{evidence.date ? formatDate(evidence.date) : ""}{evidence.due ? <span className="match-note">fällig {formatDate(evidence.due)}</span> : null}</td>
								<td>{evidence.invoiceId}</td>
								<td>{evidence.customer}</td>
								<td>{evidence.iban}</td>
								<td />
							</tr>
						);
					})}
					{(group.posten.length > 0 ? group.posten : []).map((post) => {
						const row = group.processes.find((process) => process.id === post.processId) || group.processes[0];
						if (!row) {
							return null;
						}
						return (
							<tr key={post.id} className={quality ? `match-quality-${quality}` : undefined}>
								<td>
									<a href={`/${lang}/${tenantId}/${yearId}/binders/${row.binder}/processes/${row.id}`}>{row.name || row.id}</a>
									<span className="match-note">{post.task}</span>
									{allHits.length > 0 ? <button type="button" className="match-note" onClick={() => setOpenHits((value) => !value)}>{openHits ? "Treffer schließen" : "Treffer zeigen"}</button> : null}
								</td>
								<td className={cellTone(row, "amount")} title={markNote(row, "amount")}>
									{post.role === "storno" ? "Storno " : ""}
									{formatMoney(post.amount)}
									<span className="match-note">{[levelLabel(markLevel(row, "amount")), amountReason].filter(Boolean).join(" · ")}</span>
								</td>
								<td className={cellTone(row, "date")} title={markNote(row, "date")}>
									{formatDate(post.date || row.date)}
									<span className="match-note">{[levelLabel(markLevel(row, "date")), dayLabel(row.distance)].filter(Boolean).join(" · ")}</span>
								</td>
								<td className={cellTone(row, "reference")} title={markNote(row, "reference")}>{row.salary ? "keine Nummer" : post.ref || row.ref}<span className="match-note">{levelLabel(markLevel(row, "reference"))}</span></td>
								<td className={cellTone(row, "transaction")} title={markNote(row, "transaction")}>{row.salary ? "keine Nummer" : post.trans || row.trans}<span className="match-note">{levelLabel(markLevel(row, "transaction"))}</span></td>
								<td className={cellTone(row, "purpose")} title={markNote(row, "purpose")}>{markText(post.text || row.description, row.marks.find((mark) => mark.field === "purpose")?.hits || [], markLevel(row, "purpose"))}<span className="match-note">{markNote(row, "purpose")}</span></td>
								<td className={cellTone(row, "counterparty")} title={markNote(row, "counterparty")}>
									{row.ownerName}
									<span className="match-note">{[row.owner, markNote(row, "counterparty")].filter(Boolean).join(" · ")}</span>
								</td>
							</tr>
						);
					})}
					{group.posten.length === 0 ? group.processes.map((row) => (
						<tr key={row.id} className={quality ? `match-quality-${quality}` : undefined}>
							<td>
								<a href={`/${lang}/${tenantId}/${yearId}/binders/${row.binder}/processes/${row.id}`}>{row.name || row.id}</a>
								{allHits.length > 0 ? <button type="button" className="match-note" onClick={() => setOpenHits((value) => !value)}>{openHits ? "Treffer schließen" : "Treffer zeigen"}</button> : null}
							</td>
							<td className={cellTone(row, "amount")} title={markNote(row, "amount")}>{formatMoney(row.amount)}<span className="match-note">{levelLabel(markLevel(row, "amount"))}</span></td>
							<td className={cellTone(row, "date")} title={markNote(row, "date")}>{formatDate(row.date)}<span className="match-note">{[levelLabel(markLevel(row, "date")), dayLabel(row.distance)].filter(Boolean).join(" · ")}</span></td>
							<td className={cellTone(row, "reference")} title={markNote(row, "reference")}>{row.salary ? "keine Nummer" : row.ref}<span className="match-note">{levelLabel(markLevel(row, "reference"))}</span></td>
							<td className={cellTone(row, "transaction")} title={markNote(row, "transaction")}>{row.salary ? "keine Nummer" : row.trans}<span className="match-note">{levelLabel(markLevel(row, "transaction"))}</span></td>
							<td className={cellTone(row, "purpose")} title={markNote(row, "purpose")}>{markText(row.description, row.marks.find((mark) => mark.field === "purpose")?.hits || [], markLevel(row, "purpose"))}<span className="match-note">{markNote(row, "purpose")}</span></td>
							<td className={cellTone(row, "counterparty")} title={markNote(row, "counterparty")}>{row.ownerName}<span className="match-note">{[row.owner, markNote(row, "counterparty")].filter(Boolean).join(" · ")}</span></td>
						</tr>
					)) : null}
					{openHits && allHits.length > 0 ? (
						<tr className="match-hits">
							<td colSpan={7}>
								<ul>
									{allHits.map((item, index) => (
										<li key={`${item.field}-${index}`}>{item.field}: {hitTitle(item.hit) || item.hit.text}</li>
									))}
								</ul>
							</td>
						</tr>
					) : null}
					{group.sum ? (
						<tr className={quality ? `match-sum match-quality-${quality}` : "match-sum"}>
							<td>Summe</td>
							<td className={tone(group.sum.level)}>
								{formatMoney(group.sum.amount)}
								{amountReason ? <span className="match-note">{amountReason}</span> : null}
							</td>
							<td colSpan={5} />
						</tr>
					) : null}
				</tbody>
			</table>
	);
};

export default SuggestionTable;
