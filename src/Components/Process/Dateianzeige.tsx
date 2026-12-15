import React, { useEffect, useState } from "react";
import { FileTypeSelect } from "../../Apps/Process/processModules";
import FilePreview, { downloadFileName } from "./FilePreview";

const Dateianzeige: React.FC<{
	title: string;
	name: string;
	url: string;
	file?: Element | null;
	taskId?: string;
	selected?: boolean;
	onSelect?: () => void;
	onChange: () => void;
}> = ({ title, name, url, file, taskId = "", selected = false, onSelect, onChange }) => {
	const [href, setHref] = useState("");
	const [error, setError] = useState("");
	useEffect(() => {
		setHref("");
		setError(url ? "" : "Die Datei konnte nicht geladen werden.");
	}, [url, name]);
	return (
		<section className={`dateianzeige${selected ? " is-selected" : ""}`} data-task={taskId} onClick={onSelect}>
			<p className="dateianzeige-art">Dokumentenart: {title}</p>
			<label className="schema-field derived">
				<span>Dateiname</span>
				<span className="field-box">
					{href
						? <a className="file-download" href={href} download={downloadFileName(name)}>{name}</a>
						: <span className="schema-value">{name}</span>}
				</span>
				<span />
			</label>
			<FileTypeSelect file={file} onChange={onChange} />
			{error ? <p className="file-preview-error" role="alert">{error}</p> : null}
			{url ? (
				<FilePreview
					quiet
					name={name}
					url={url}
					minHeight="42vh"
					onObjectUrl={setHref}
					onError={setError}
				/>
			) : null}
		</section>
	);
};

export default Dateianzeige;
