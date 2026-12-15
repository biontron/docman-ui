import React, { useEffect, useRef, useState } from "react";
import api from "../../lib/api";

export function downloadFileName(name: string): string {
	return name.split("/").filter(Boolean).pop() || "datei";
}

export function fileLoadError(error: unknown): string {
	const text = error instanceof Error ? error.message : "";
	const status = text.match(/HTTP return code:\s*(\d+)/);
	if (status) {
		return `Die Datei konnte nicht geladen werden (HTTP ${status[1]}).`;
	}
	return "Die Datei konnte nicht geladen werden.";
}

function previewType(name: string, blob: Blob): string {
	const lower = name.toLowerCase();
	if (lower.endsWith(".pdf")) {
		return "application/pdf";
	}
	if (lower.endsWith(".png")) {
		return "image/png";
	}
	if (lower.endsWith(".gif")) {
		return "image/gif";
	}
	if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
		return "image/jpeg";
	}
	if (lower.endsWith(".tif") || lower.endsWith(".tiff")) {
		return "image/tiff";
	}
	return blob.type || "application/octet-stream";
}

const FilePreview: React.FC<{ url: string; name: string; minHeight?: string; quiet?: boolean; fallbackUrl?: string; onSize?: (bytes: number) => void; header?: (objectUrl: string) => React.ReactNode; onObjectUrl?: (objectUrl: string) => void; onError?: (message: string) => void }> = ({ url, name, minHeight = "70vh", quiet = false, fallbackUrl = "", onSize, header, onObjectUrl, onError }) => {
	const [src, setSrc] = useState("");
	const [kind, setKind] = useState("");
	const [error, setError] = useState("");
	const onSizeRef = useRef(onSize);
	const onObjectUrlRef = useRef(onObjectUrl);
	const onErrorRef = useRef(onError);
	onSizeRef.current = onSize;
	onObjectUrlRef.current = onObjectUrl;
	onErrorRef.current = onError;
	useEffect(() => {
		let objectUrl = "";
		let active = true;
		setSrc("");
		setError("");
		const fail = (reason: unknown) => {
			if (!active) {
				return;
			}
			const message = fileLoadError(reason);
			setError(message);
			onErrorRef.current?.(message);
		};
		if (!url) {
			fail(new Error("Die Datei konnte nicht geladen werden."));
			return () => {
				active = false;
			};
		}
		api.getBlob(url).catch((reason) => fallbackUrl ? api.getBlob(fallbackUrl) : Promise.reject(reason)).then(async (blob) => {
			if (!active) {
				return;
			}
			const type = previewType(name, blob);
			const typed = blob.type === type ? blob : new Blob([await blob.arrayBuffer()], { type });
			objectUrl = URL.createObjectURL(typed);
			setKind(type);
			setSrc(objectUrl);
			setError("");
			onObjectUrlRef.current?.(objectUrl);
			onErrorRef.current?.("");
			onSizeRef.current?.(typed.size);
		}).catch(fail);
		return () => {
			active = false;
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
			}
		};
	}, [url, name, fallbackUrl]);
	const fileName = header ? header(src) : quiet ? null : (
		<p className="file-place">
			{src
				? <a className="file-download" href={src} download={downloadFileName(name)}>{name}</a>
				: name}
		</p>
	);
	const failure = !quiet && error ? <p className="file-preview-error" role="alert">{error}</p> : null;
	if (!src) {
		if (!fileName && !failure) {
			return null;
		}
		return <>{fileName}{failure}</>;
	}
	const view = kind.startsWith("image/")
		? <img src={src} alt={name} style={{ maxWidth: "100%" }} />
		: <iframe title={name} src={src} style={{ width: "100%", minHeight, border: 0 }} />;
	if (!fileName && !failure) {
		return view;
	}
	return (
		<>
			{fileName}
			{failure}
			{view}
		</>
	);
};

export default FilePreview;
