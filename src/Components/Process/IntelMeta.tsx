import React, { useState } from "react";
import { Popover } from "antd";
import { CopyOutlined } from "@ant-design/icons";
import { prettyBody } from "../../lib/prettyXml";
import {
	DocumentSuggestions,
	IntelApplyTarget,
	IntelFieldRow,
	intelFieldRows,
	suggestionsFromSidecar,
} from "../../lib/documentIntelligence";

export type IntelTone = "good" | "empty" | "missing";

export const INTEL_TONE_RANK: Record<IntelTone, number> = { missing: 0, empty: 1, good: 2 };

export function intelTone(metadata: string): IntelTone {
	const raw = metadata.trim();
	if (!raw) {
		return "missing";
	}
	const withoutComments = raw.replace(/<!--[\s\S]*?-->/g, "");
	try {
		const doc = new DOMParser().parseFromString(withoutComments, "application/xml");
		if (doc.getElementsByTagName("parsererror").length > 0) {
			return "empty";
		}
		const root = doc.documentElement;
		if (!root || root.localName !== "DocmanIntelligence") {
			return "empty";
		}
		const account = Array.from(root.getElementsByTagName("*")).find((node) => node.localName === "Account");
		if ((account?.getAttribute("id") || "").trim()) {
			return "good";
		}
		const hasValue = Array.from(root.getElementsByTagName("*")).some((node) => {
			const value = (node.getAttribute("value") || "").trim();
			return value !== "";
		});
		if (hasValue) {
			return "good";
		}
		const text = Array.from(root.getElementsByTagName("*")).find((node) => node.localName === "Text");
		if ((text?.textContent || "").trim()) {
			return "good";
		}
		const lines = Array.from(root.getElementsByTagName("*")).find((node) => node.localName === "Lines");
		if (lines && Array.from(lines.children).some((child) => child.localName === "Line")) {
			return "good";
		}
		return "empty";
	} catch {
		return "empty";
	}
}

export function IntelIcon({ tone }: { tone: IntelTone }) {
	return (
		<svg className={`transfer-intel-icon transfer-intel-icon-${tone}`} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
			<path fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" d="M4 12.2 10.2 6h9.3v12.4H10.2z" />
			<circle cx="15.6" cy="12.2" r="1.35" fill="currentColor" />
		</svg>
	);
}

async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		try {
			const area = document.createElement("textarea");
			area.value = text;
			area.setAttribute("readonly", "true");
			area.style.position = "fixed";
			area.style.left = "-9999px";
			document.body.appendChild(area);
			area.select();
			const ok = document.execCommand("copy");
			area.remove();
			return ok;
		} catch {
			return false;
		}
	}
}

function parseIntel(metadata: string): { suggestions: DocumentSuggestions | null; rows: IntelFieldRow[]; body: string } {
	const raw = metadata.trim();
	const body = raw ? prettyBody(raw) : "";
	const suggestions = raw ? suggestionsFromSidecar(raw) : null;
	return { suggestions, rows: suggestions ? intelFieldRows(suggestions) : [], body };
}

function IntelFieldList({
	rows,
	onApply,
	copiedId,
	onCopied,
}: {
	rows: IntelFieldRow[];
	onApply?: (target: IntelApplyTarget, value: string) => void;
	copiedId: string;
	onCopied: (id: string) => void;
}) {
	return (
		<ul className="intel-field-list">
			{rows.map((row) => (
				<li key={row.id} className="intel-field-row">
					<span className="intel-field-label">{row.label}</span>
					<span className="intel-field-value-wrap">
						<button
							type="button"
							className="intel-field-value"
							title="In Zwischenablage kopieren"
							onClick={async () => {
								if (await copyText(row.value)) {
									onCopied(row.id);
								}
							}}
						>
							{row.value}
						</button>
						<button
							type="button"
							className="icon-button intel-copy"
							title="In Zwischenablage kopieren"
							aria-label={`${row.label} kopieren`}
							onClick={async () => {
								if (await copyText(row.value)) {
									onCopied(row.id);
								}
							}}
						>
							<CopyOutlined />
						</button>
						{onApply && row.apply ? (
							<button
								type="button"
								className="intel-apply"
								title="In Formularfeld übernehmen"
								onClick={() => onApply(row.apply!, row.value)}
							>
								Übernehmen
							</button>
						) : null}
						{copiedId === row.id ? <span className="intel-copied">kopiert</span> : null}
					</span>
				</li>
			))}
		</ul>
	);
}

export function IntelMetaPanel({
	metadata,
	title = "Erkannte Metadaten",
	creditorKto,
	storno,
	onApply,
	showRaw = true,
}: {
	metadata: string;
	title?: string;
	creditorKto?: string;
	storno?: boolean;
	onApply?: (target: IntelApplyTarget, value: string) => void;
	showRaw?: boolean;
}) {
	const [copiedId, setCopiedId] = useState("");
	const raw = metadata.trim();
	const suggestions = raw ? suggestionsFromSidecar(raw) : null;
	const rows = suggestions ? intelFieldRows(suggestions, { creditorKto, storno }) : [];
	const body = raw ? prettyBody(raw) : "";
	const tone = intelTone(metadata);

	const markCopied = (id: string) => {
		setCopiedId(id);
		window.setTimeout(() => setCopiedId((current) => (current === id ? "" : current)), 1200);
	};

	return (
		<section className="intel-meta-panel">
			<header className="intel-meta-head">
				<IntelIcon tone={tone} />
				<h2>{title}</h2>
			</header>
			{!raw ? (
				<p className="intel-meta-empty">Keine Metadaten.</p>
			) : rows.length === 0 ? (
				<p className="intel-meta-empty">Keine strukturierten Werte erkannt.</p>
			) : (
				<IntelFieldList rows={rows} onApply={onApply} copiedId={copiedId} onCopied={markCopied} />
			)}
			{showRaw && body ? (
				<details className="intel-raw">
					<summary>Rohdaten (XML)</summary>
					<pre className="transfer-intel">{body}</pre>
				</details>
			) : null}
		</section>
	);
}

export function IntelMetaButton({ metadata, title = "Document-Intelligence Metadaten" }: { metadata: string; title?: string }) {
	const tone = intelTone(metadata);
	const { rows, body } = parseIntel(metadata);
	const [copiedId, setCopiedId] = useState("");
	const markCopied = (id: string) => {
		setCopiedId(id);
		window.setTimeout(() => setCopiedId((current) => (current === id ? "" : current)), 1200);
	};
	const content = !metadata.trim() ? (
		<p className="intel-meta-empty">Keine Metadaten.</p>
	) : rows.length > 0 ? (
		<div className="intel-meta-popover">
			<IntelFieldList rows={rows} copiedId={copiedId} onCopied={markCopied} />
			{body ? (
				<details className="intel-raw">
					<summary>Rohdaten (XML)</summary>
					<pre className="transfer-intel process-intel-hover">{body}</pre>
				</details>
			) : null}
		</div>
	) : (
		<pre className="transfer-intel process-intel-hover">{body || "Keine Metadaten."}</pre>
	);
	return (
		<Popover trigger={["hover"]} placement="left" overlayStyle={{ maxWidth: 720 }} content={content}>
			<button type="button" className="icon-button" title={title} aria-label={title} onClick={(event) => event.stopPropagation()}>
				<IntelIcon tone={tone} />
			</button>
		</Popover>
	);
}
