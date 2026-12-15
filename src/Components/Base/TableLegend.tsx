import React from "react";

type Props = {
	children: React.ReactNode;
	label?: string;
};

/** Kompakte Legende unter Tabellen; Volltext erscheint beim Hover/Fokus. */
const TableLegend: React.FC<Props> = ({ children, label = "Legende" }) => (
	<div className="table-legend">
		<span className="table-legend-label" tabIndex={0}>{label}</span>
		<div className="table-legend-panel" role="note">{children}</div>
	</div>
);

export default TableLegend;
