import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { useTenantDisplay } from "../../lib/tenantDisplay";

type FileRow = { name: string; size: string; created: string };

function readFiles(xml: string): FileRow[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.getElementsByTagName("File")).map((file) => ({
		name: file.getAttribute("name") || "",
		size: file.getAttribute("size") || "",
		created: file.getAttribute("created") || "",
	}));
}

const TrashList: React.FC = () => {
	const { formatStamp } = useTenantDisplay();
	const { tenantId } = useParams();
	const [rows, setRows] = useState<FileRow[]>([]);
	const [message, setMessage] = useState("");

	useEffect(() => {
		if (!tenantId) {
			return;
		}
		api.getText(`/xml/tenants/${tenantId}/trash`)
			.then((xml) => setRows(readFiles(xml)))
			.catch((error: Error) => setMessage(error.message));
	}, [tenantId]);

	return (
		<div>
			{message && <p>{message}</p>}
			<table className="trash-files">
				<thead>
					<tr>
						<th>#</th>
						<th>Name</th>
						<th>Größe</th>
						<th>Datum</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((file, index) => (
						<tr key={file.name} className={index % 2 === 0 ? "even" : "odd"}>
							<td>{index + 1}</td>
							<td>{file.name}</td>
							<td>{Number(file.size).toLocaleString("de-DE")}</td>
							<td>{formatStamp(file.created)}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
};

export default TrashList;
