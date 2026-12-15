import React, { useEffect, useState } from "react";
import { FiledCopy, hashCount, loadFiledCopies } from "../../lib/filedCopies";

export type FileWarn = "" | "filed" | "transfer" | "binder";

const TEXT: Record<Exclude<FileWarn, "">, { label: string; title: string }> = {
	filed: { label: "Bereits verbucht", title: "Diese Datei wurde bereits verbucht." },
	transfer: { label: "Mehrfach im Transfer", title: "Diese Datei liegt mehrfach im Transfer-Ordner" },
	binder: { label: "Mehrfach hinterlegt", title: "Diese Datei wurde mehrfach hinterlegt" },
};

export function FileDuplicateMark({ warn }: { warn: FileWarn }) {
	if (!warn) {
		return null;
	}
	const text = TEXT[warn];
	return <span className={`file-warn file-warn-${warn}`} title={text.title}>{text.label}</span>;
}

export function useFiledCopies(tenant?: string, year?: string): FiledCopy[] | null {
	const [copies, setCopies] = useState<FiledCopy[] | null>(null);
	useEffect(() => {
		if (!tenant || !year) {
			setCopies(null);
			return;
		}
		let cancel = false;
		loadFiledCopies(tenant, year)
			.then((list) => {
				if (!cancel) {
					setCopies(list);
				}
			})
			.catch(() => {
				if (!cancel) {
					setCopies([]);
				}
			});
		return () => {
			cancel = true;
		};
	}, [tenant, year]);
	return copies;
}

export function binderWarn(copies: FiledCopy[] | null, hash: string): FileWarn {
	return copies && hashCount(copies, hash) > 1 ? "binder" : "";
}
