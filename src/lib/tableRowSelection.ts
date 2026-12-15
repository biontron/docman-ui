import { useCallback, useState, KeyboardEvent, MouseEvent } from "react";

const INTERACTIVE = "a, button, input, select, textarea, label, [contenteditable='true']";

/**
 * Zeilenauswahl für Datentabellen: Klick markiert die Zeile, erneuter Klick hebt auf.
 * Klicks auf Links/Buttons/Inputs ändern die Auswahl nicht.
 */
export function useTableRowSelection(initial: string | null = null) {
	const [selectedId, setSelectedId] = useState<string | null>(initial);

	const rowProps = useCallback((id: string, className?: string) => {
		const selected = selectedId === id;
		return {
			className: [className, "row-selectable", selected ? "row-selected" : ""].filter(Boolean).join(" "),
			tabIndex: 0 as const,
			"aria-selected": selected,
			onClick: (event: MouseEvent<HTMLTableRowElement>) => {
				const target = event.target as HTMLElement | null;
				if (target?.closest(INTERACTIVE)) {
					return;
				}
				setSelectedId((current) => (current === id ? null : id));
			},
			onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
				if (event.key !== "Enter" && event.key !== " ") {
					return;
				}
				if (event.target !== event.currentTarget) {
					return;
				}
				event.preventDefault();
				setSelectedId((current) => (current === id ? null : id));
			},
		};
	}, [selectedId]);

	return { selectedId, setSelectedId, rowProps };
}
