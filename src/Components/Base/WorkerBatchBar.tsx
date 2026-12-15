import React from "react";

export type BatchAction = {
	label: string;
	onClick: () => void;
	disabled?: boolean;
	title?: string;
	detail?: string;
};

const WorkerBatchBar: React.FC<{ count: number; busy?: boolean; actions: BatchAction[] }> = ({ count, busy = false, actions }) => (
	<div className="worker-batch" role="toolbar" aria-label="Sammelaktionen">
		<span className="worker-batch-count">{count === 1 ? "1 Zeile" : `${count} Zeilen`}</span>
		{actions.map((action) => (
			<span key={action.label} className="worker-batch-action">
				<button type="button" title={action.title} disabled={busy || count === 0 || action.disabled} onClick={action.onClick}>
					{action.label}
				</button>
				{action.detail ? <span className="worker-batch-detail">{action.detail}</span> : null}
			</span>
		))}
	</div>
);

export default WorkerBatchBar;
