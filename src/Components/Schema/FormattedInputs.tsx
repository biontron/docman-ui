import React, { useState } from "react";
import {
	FORMAT_HINT,
	datePlaceholder,
	formatAmount,
	formatIsoDate,
	isPendingNegativeAmount,
	isTypingAmount,
	parseDisplayAmount,
	parseDisplayDate,
} from "../../lib/displayFormat";
import { useTenantDisplay } from "../../lib/tenantDisplay";

type InvalidProps = {
	onInvalid?: (invalid: boolean) => void;
};

export function DateTextInput({
	iso,
	onIso,
	onInvalid,
	disabled,
	hint,
	suggested,
}: InvalidProps & {
	iso: string;
	onIso: (next: string) => void;
	disabled?: boolean;
	hint?: string;
	suggested?: boolean;
}) {
	const { dateStyle } = useTenantDisplay();
	const [draft, setDraft] = useState<string | null>(null);
	const shown = draft ?? formatIsoDate(iso, dateStyle);
	const invalid = draft !== null && draft.trim() !== "" && parseDisplayDate(draft, dateStyle) === null;
	return (
		<span className="date-field">
			<input
				type="text"
				inputMode="numeric"
				autoComplete="off"
				disabled={disabled}
				placeholder={hint || datePlaceholder(dateStyle)}
				value={shown}
				className={[invalid ? "format-invalid" : "", suggested ? "suggested" : ""].filter(Boolean).join(" ") || undefined}
				title={invalid ? FORMAT_HINT : undefined}
				aria-invalid={invalid || undefined}
				onChange={(event) => {
					const text = event.target.value;
					if (text.trim() === "") {
						setDraft(null);
						onInvalid?.(false);
						onIso("");
						return;
					}
					const parsed = parseDisplayDate(text, dateStyle);
					if (parsed) {
						setDraft(null);
						onInvalid?.(false);
						onIso(parsed);
						return;
					}
					setDraft(text);
					onInvalid?.(true);
				}}
			/>
			<input
				type="date"
				className="date-wizard"
				aria-label="Kalender"
				disabled={disabled}
				value={/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : ""}
				onChange={(event) => {
					setDraft(null);
					onInvalid?.(false);
					onIso(event.target.value);
				}}
			/>
		</span>
	);
}

export function AmountTextInput({
	value,
	onChange,
	onInvalid,
	disabled,
	hint,
	suggested,
}: InvalidProps & {
	value: string;
	onChange: (canonical: string) => void;
	disabled?: boolean;
	hint?: string;
	suggested?: boolean;
}) {
	const [draft, setDraft] = useState<string | null>(null);
	const shown = draft ?? formatAmount(value);
	const invalid = draft !== null && draft.trim() !== "" && !isPendingNegativeAmount(draft) && !isTypingAmount(draft) && parseDisplayAmount(draft) === null;
	const commit = (text: string) => {
		const parsed = parseDisplayAmount(text);
		if (parsed === null) {
			return false;
		}
		setDraft(null);
		onInvalid?.(false);
		onChange(parsed);
		return true;
	};
	return (
		<input
			type="text"
			inputMode="decimal"
			autoComplete="off"
			disabled={disabled}
			placeholder={hint || "0,00"}
			value={shown}
			className={`amount-input${invalid ? " format-invalid" : ""}${suggested ? " suggested" : ""}`}
			title={invalid ? FORMAT_HINT : undefined}
			aria-invalid={invalid || undefined}
			onBlur={(event) => {
				const text = event.currentTarget.value;
				if (!text.trim()) {
					setDraft(null);
					onInvalid?.(false);
					onChange("");
					return;
				}
				if (!commit(text)) {
					setDraft(text);
					onInvalid?.(true);
				}
			}}
			onChange={(event) => {
				const text = event.target.value;
				if (text.trim() === "") {
					setDraft(null);
					onInvalid?.(false);
					onChange("");
					return;
				}
				if (isPendingNegativeAmount(text) || isTypingAmount(text)) {
					const parsed = parseDisplayAmount(text);
					if (parsed !== null && formatAmount(parsed) === text) {
						commit(text);
						return;
					}
					setDraft(text);
					onInvalid?.(false);
					return;
				}
				setDraft(text);
				onInvalid?.(true);
			}}
		/>
	);
}

export function CurrencyMark({ unit }: { unit?: string | null }) {
	const { currencyOf } = useTenantDisplay();
	return <span className="money-unit">{currencyOf(unit)}</span>;
}

export function CurrencyUnitSelect({
	value,
	onChange,
	className,
}: {
	value: string;
	onChange: (unit: string) => void;
	className?: string;
}) {
	const { currencies } = useTenantDisplay();
	const known = currencies.some((item) => item.unit === value);
	const options = known || !value ? currencies : [{ unit: value, mark: value }, ...currencies];
	return (
		<select className={className} value={value} onChange={(event) => onChange(event.target.value)}>
			{options.map((item) => (
				<option key={item.unit} value={item.unit}>{item.mark}</option>
			))}
		</select>
	);
}
