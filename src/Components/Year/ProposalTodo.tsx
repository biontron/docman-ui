import React, { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { rootStore } from "../../Stores/Root.Store";
import { loadProposals, proposalKindLabel, proposalKinds, ProposalList } from "../../lib/proposals";

/** Offene Stammdaten-Vorschläge: zu erledigen, deshalb getrennt von den Anomalien im NoticeBoard. */
const ProposalTodo: React.FC<{ tenantId: string; yearId: string }> = observer(({ tenantId, yearId }) => {
	const lang = rootStore.i18nStore.lang;
	const [list, setList] = useState<ProposalList | null>(null);
	const [failed, setFailed] = useState("");

	useEffect(() => {
		let cancelled = false;
		setList(null);
		setFailed("");
		loadProposals(tenantId, yearId)
			.then((value) => {
				if (!cancelled) {
					setList(value);
				}
			})
			.catch((error) => {
				if (!cancelled) {
					setFailed(error instanceof Error ? error.message : String(error));
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId]);

	const base = `/${lang}/${tenantId}/${yearId}/contacts/proposals`;
	const top = (list?.items || []).slice().sort((left, right) => right.weight - left.weight).slice(0, 5);

	return (
		<section className="notice-board proposal-todo">
			<h3><a href={base}>Zu erledigen: Stammdaten-Vorschläge</a></h3>
			{!list && !failed ? <p>Vorschläge werden ermittelt …</p> : null}
			{failed ? <p>{failed}</p> : null}
			{list && list.items.length === 0 ? <p>Keine offenen Vorschläge.</p> : null}
			{list && list.items.length > 0 ? (
				<>
					<p>
						{proposalKinds
							.filter((kind) => (list.counts[kind] || 0) > 0)
							.map((kind) => (
								<span key={kind} className="proposal-count">
									<a href={`${base}?kind=${kind}`}>{proposalKindLabel[kind]}: {list.counts[kind]}</a>{" "}
								</span>
							))}
					</p>
					<ul>
						{top.map((item) => (
							<li key={item.id}>
								<a href={item.kto && item.kind !== "party-new" ? `${base}?kto=${encodeURIComponent(item.kto)}` : `${base}?kind=${item.kind}`}>{item.title}</a>
								<span className="proposal-meta"> · {item.count} Belege</span>
							</li>
						))}
					</ul>
				</>
			) : null}
		</section>
	);
});

export default ProposalTodo;
