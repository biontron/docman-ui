import React, { useEffect, useState } from "react";
import api from "../../lib/api";

type Completion = {
	total: number;
	mapped: number;
	documentsOpen: number;
	bankingsOpen: number;
	transfer: number;
	email: number;
	partial: boolean;
};

type Segment = { index: number; name: string; count: number; percent: number; color: string };

const COLORS = ["rgb(0, 192, 0)", "rgb(255, 204, 80)", "rgb(255, 204, 170)", "rgb(255, 100, 0)", "rgb(192, 64, 0)"];

function numberOf(parent: Element, name: string): number {
	const node = Array.from(parent.children).find((child) => child.localName === name);
	return Number(node?.textContent || 0);
}

function fromDashboardXml(xml: string): Completion | null {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const overall = doc.getElementsByTagName("OverallCount")[0];
	if (!overall) {
		return null;
	}
	return {
		total: Number(overall.getAttribute("count") || 0),
		mapped: numberOf(overall, "Mapped"),
		documentsOpen: numberOf(overall, "DocumentsOpen"),
		bankingsOpen: numberOf(overall, "BankingsOpen"),
		transfer: numberOf(overall, "Transfer"),
		email: numberOf(overall, "Email"),
		partial: false,
	};
}

function countAccountings(xml: string): { total: number; booked: number } {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const rows = Array.from(doc.getElementsByTagName("Accounting"));
	return {
		total: rows.length,
		booked: rows.filter((row) => row.getAttribute("booked")).length,
	};
}

async function fromExistingResources(tenantId: string, yearId: string, banks: string[]): Promise<Completion> {
	const transferXml = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/transfer`);
	const transfer = new DOMParser().parseFromString(transferXml, "application/xml").getElementsByTagName("File").length;
	const counts = await Promise.all(banks.filter((bank) => bank && bank !== "0").map(async (bank) => {
		const xml = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bank)}/accountings`);
		return countAccountings(xml);
	}));
	const booked = counts.reduce((sum, item) => sum + item.booked, 0);
	const open = counts.reduce((sum, item) => sum + item.total, 0) - booked;
	return {
		total: booked + open + transfer,
		mapped: booked,
		documentsOpen: 0,
		bankingsOpen: open,
		transfer,
		email: 0,
		partial: true,
	};
}

function segmentsOf(completion: Completion): Segment[] {
	const names = [
		"Verbucht",
		"Vorgänge ohne Verknüpfung",
		"Unverknüpfte Bankbewegungen",
		"Transfer-Ordner",
		"E-Mails unerledigt",
	];
	const counts = [completion.mapped, completion.documentsOpen, completion.bankingsOpen, completion.transfer, completion.email];
	const total = completion.total || counts.reduce((sum, count) => sum + count, 0);
	return names.map((name, index) => ({
		index: index + 1,
		name,
		count: counts[index],
		percent: total > 0 ? (counts[index] * 100) / total : 0,
		color: COLORS[index],
	}));
}

function piePath(percentStart: number, percent: number, radius: number): string {
	if (percent >= 99.9) {
		return `M ${radius},0 A ${radius},${radius} 0 1 1 ${-radius},0 A ${radius},${radius} 0 1 1 ${radius},0 L 0,0 z`;
	}
	const angle = (2 * Math.PI * percent) / 100;
	const large = percent > 50 ? 1 : 0;
	const x = Math.round(Math.cos(angle) * radius);
	const y = Math.round(Math.sin(angle) * radius);
	return `M ${radius},0 A ${radius},${radius} 0 ${large} 1 ${x},${y} L 0,0 z`;
}

const CompletionDashboard: React.FC<{ tenantId: string; yearId: string; banks: string[] }> = ({ tenantId, yearId, banks }) => {
	const [completion, setCompletion] = useState<Completion | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let cancelled = false;
		setCompletion(null);
		setFailed(false);
		const load = async () => {
			try {
				const xml = await api.getText(`/xml/tenants/${tenantId}/years/${yearId}/dashboard`);
				const parsed = fromDashboardXml(xml);
				if (!parsed) {
					throw new Error("dashboard");
				}
				return parsed;
			} catch {
				return fromExistingResources(tenantId, yearId, banks);
			}
		};
		load().then((value) => {
			if (!cancelled) {
				setCompletion(value);
			}
		}).catch(() => {
			if (!cancelled) {
				setFailed(true);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, banks.join("|")]);

	const segments = completion ? segmentsOf(completion).filter((segment) => !(completion.partial && segment.index === 2)) : [];
	const radius = 100;
	const centre = 120;
	const emptyPie = Boolean(completion && completion.total <= 0);
	return (
		<section className="year-dashboard">
			<h2>Statusübersicht</h2>
			{!completion && !failed && <p>Lade Daten...</p>}
			{failed && <p>Keine Angaben zum Fertigstellungsgrad.</p>}
			{completion && (
				<>
					<svg className="completion-chart" viewBox="0 0 680 250" role="img" aria-label="Fertigstellungsgrad">
						{emptyPie ? (
							<circle cx={centre} cy={centre} r={radius} fill="#e8e8e8" stroke="#ccc" strokeWidth="1" />
						) : (
							segments.map((segment) => {
								const start = segments.slice(0, segment.index - 1).reduce((sum, item) => sum + item.percent, 0);
								if (segment.percent <= 0) {
									return null;
								}
								const mid = ((start + segment.percent / 2) * Math.PI * 2) / 100;
								return (
									<g key={segment.index}>
										<path
											d={piePath(start, segment.percent, radius)}
											fill={segment.color}
											transform={`translate(${centre} ${centre}) rotate(${(360 * start) / 100})`}
										/>
										{segment.percent >= 4 && (
											<text
												textAnchor="middle"
												x={centre + Math.round(Math.cos(mid) * radius / 1.6)}
												y={centre + Math.round(Math.sin(mid) * radius / 1.6)}
											>
												{segment.percent.toFixed(2)}%
											</text>
										)}
									</g>
								);
							})
						)}
						<g transform="translate(250, 36)">
							<rect className="completion-legend" width="410" height={(segments.length + 1) * 22 + 16} />
							{segments.map((segment) => (
								<g key={segment.name}>
									<rect x="12" y={segment.index * 22 - 12} width="28" height="14" fill={segment.color} />
									<text x="50" y={segment.index * 22}>{segment.name} [{segment.count}]</text>
								</g>
							))}
							<text x="50" y={(segments.length + 1) * 22}>Gesamt: [{completion.total}] Stück</text>
						</g>
					</svg>
					{completion.partial && <p className="dashboard-note">Die offenen Vorgänge fehlen hier noch, weil der Server die Dashboard-Angabe noch nicht ausliefert. Gezählt sind Bankbewegungen und der Transfer-Ordner.</p>}
				</>
			)}
		</section>
	);
};

export default CompletionDashboard;
