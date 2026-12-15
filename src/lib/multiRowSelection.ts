import { useCallback, useState } from "react";

export function useMultiRowSelection() {
	const [selectedIds, setSelectedIds] = useState<string[]>([]);

	const selected = useCallback((id: string) => selectedIds.includes(id), [selectedIds]);

	const toggle = useCallback((id: string) => {
		setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : current.concat(id)));
	}, []);

	const setVisible = useCallback((ids: string[], on: boolean) => {
		setSelectedIds((current) => {
			const rest = current.filter((id) => !ids.includes(id));
			return on ? rest.concat(ids) : rest;
		});
	}, []);

	const clear = useCallback(() => setSelectedIds([]), []);

	const replace = useCallback((ids: string[]) => setSelectedIds(ids), []);

	return { selectedIds, selected, toggle, setVisible, clear, replace };
}
