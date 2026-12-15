import React, { useCallback, useEffect, useState } from "react";
import api from "../../lib/api";
import { reportFailure } from "../../lib/statusMessage";
import { useTenantDisplay } from "../../lib/tenantDisplay";

type QueueItem = {
	position: string;
	tenant: string;
	year: string;
	file: string;
	status: string;
	updated: string;
};

type QueueStatus = {
	count: number;
	running: number;
	items: QueueItem[];
	active: QueueItem[];
};

function directChild(parent: Element, name: string): Element | undefined {
	return Array.from(parent.children).find((node) => node.localName === name);
}

function readItems(parent: Element | undefined, tenantId?: string): QueueItem[] {
	if (!parent) {
		return [];
	}
	return Array.from(parent.children)
		.filter((node) => node.localName === "Item")
		.map((item) => ({
			position: item.getAttribute("position") || "",
			tenant: item.getAttribute("tenant") || "",
			year: item.getAttribute("year") || "",
			file: item.getAttribute("file") || item.getAttribute("source") || "",
			status: item.getAttribute("status") || "",
			updated: item.getAttribute("updated") || "",
		}))
		.filter((item) => !tenantId || !item.tenant || item.tenant === tenantId);
}

function readTenantQueue(xml: string): QueueStatus {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	if (!root || root.localName === "error" || doc.getElementsByTagName("parsererror").length > 0) {
		throw new Error(root?.textContent?.replace(/\s+/g, " ").trim() || "Queue-Status fehlt.");
	}
	const items = readItems(root);
	const active = readItems(directChild(root, "Active"));
	const count = Number(root.getAttribute("count") || items.length);
	const running = Number(root.getAttribute("running") || active.length);
	return {
		count: Number.isFinite(count) ? count : items.length,
		running: Number.isFinite(running) ? running : active.length,
		items,
		active,
	};
}

async function loadTenantQueue(tenantId: string): Promise<QueueStatus> {
	const xml = await api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}/document-intelligence/queue`, true);
	return readTenantQueue(xml);
}

function QueueTable({ title, rows, formatStamp }: { title: string; rows: QueueItem[]; formatStamp: (value: string) => string }) {
	if (rows.length === 0) {
		return null;
	}
	return (
		<>
			<h4>{title}</h4>
			<table>
				<thead>
					<tr>
						<th>#</th>
						<th>Jahr</th>
						<th>Datei</th>
						<th>Status</th>
						<th>Aktualisiert</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((item) => (
						<tr key={`${item.position}-${item.year}-${item.file}`}>
							<td>{item.position || "—"}</td>
							<td>{item.year || "—"}</td>
							<td>{item.file}</td>
							<td>{item.status}</td>
							<td>{item.updated ? formatStamp(item.updated) : "—"}</td>
						</tr>
					))}
				</tbody>
			</table>
		</>
	);
}

const TenantMaintenanceSettings: React.FC<{ tenantId: string }> = ({ tenantId }) => {
	const { formatStamp } = useTenantDisplay(tenantId);
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [queue, setQueue] = useState<QueueStatus | null>(null);

	const loadQueue = useCallback(() => {
		setBusy(true);
		loadTenantQueue(tenantId)
			.then((status) => {
				setQueue(status);
			})
			.catch((error: unknown) => {
				setQueue(null);
				setNotice(reportFailure(error));
			})
			.finally(() => setBusy(false));
	}, [tenantId]);

	useEffect(() => {
		loadQueue();
	}, [loadQueue]);

	const reindex = async () => {
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(`/xml/tenants/${encodeURIComponent(tenantId)}/reindex`);
			setNotice("Suchindex erneuert.");
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	const clearQueue = async () => {
		if (!window.confirm("Auftragsqueue dieses Mandanten leeren? Wartende Aufträge über alle Jahre werden herausgenommen. Bereits gelesene Belege bleiben. Ein gerade laufender Auftrag wird nicht angefasst.")) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			const xml = await api.postEmpty(`/xml/tenants/${encodeURIComponent(tenantId)}/document-intelligence/queue`);
			const doc = new DOMParser().parseFromString(xml, "application/xml");
			const root = doc.documentElement;
			if (root.localName === "error") {
				setNotice(root.textContent?.trim() || "Leeren fehlgeschlagen.");
			} else if (root.localName === "cleared") {
				const count = root.getAttribute("count") || "0";
				const running = root.getAttribute("busy") || "0";
				setNotice(
					running !== "0"
						? `${count} Aufträge aus der Queue genommen. ${running} laufende Aufträge bleiben, bis der Scheduler sie fertig geschrieben hat.`
						: `${count} Aufträge aus der Queue dieses Mandanten genommen.`,
				);
			} else {
				setNotice("Auftragsqueue geleert.");
			}
			setQueue(await loadTenantQueue(tenantId));
		} catch (error) {
			setNotice(reportFailure(error));
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<section className="tenant-display">
				<h3>Suchindex</h3>
				<div className="folder-admin-add">
					<button type="button" disabled={busy} onClick={() => { void reindex(); }}>
						Suchindex erneuern
					</button>
				</div>
			</section>
			<section className="tenant-queue">
				<h3>Auftragsqueue</h3>
				<p className="tenant-display-note">
					Wartend: {queue ? queue.count : "—"}
					{" · "}
					Gerade in Arbeit: {queue ? queue.running : "—"}
				</p>
				<div className="folder-admin-add">
					<button type="button" disabled={busy} onClick={loadQueue}>
						Status aktualisieren
					</button>
					<button type="button" disabled={busy} onClick={() => { void clearQueue(); }}>
						Auftragsqueue leeren
					</button>
				</div>
				{queue ? (
					<>
						<QueueTable title={queue.count > queue.items.length ? `Wartend (erste ${queue.items.length} von ${queue.count})` : "Wartend"} rows={queue.items} formatStamp={formatStamp} />
						<QueueTable title="Gerade in Arbeit" rows={queue.active} formatStamp={formatStamp} />
					</>
				) : null}
			</section>
			{notice ? <p className="tenant-display-note">{notice}</p> : null}
		</>
	);
};

export default TenantMaintenanceSettings;
