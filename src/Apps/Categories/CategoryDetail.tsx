import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLangtext } from "../../lib/common";
import { useBudgetCategories } from "../../lib/budgetCategories";
import {
	filterByBudgetCategory,
	loadAllBankAccountings,
	type BankMovementRow,
} from "../../lib/bankAccountingSummary";
import BankMovementsSummaryTable from "../../Components/Bank/BankMovementsSummaryTable";

const ID_PATTERN = /^[A-Z-]{3,}$/;

const CategoryDetail: React.FC = () => {
	const langtext = useLangtext();
	const navigate = useNavigate();
	const { lang, tenantId, yearId, categoryId } = useParams();
	const isNew = categoryId === "neu";
	const { domain, categories, loading, error, save } = useBudgetCategories(tenantId, yearId);
	const existing = categories.find((category) => category.id === categoryId);
	const [id, setId] = useState("");
	const [name, setName] = useState("");
	const [message, setMessage] = useState("");
	const [movements, setMovements] = useState<BankMovementRow[]>([]);
	const [movementsLoading, setMovementsLoading] = useState(true);

	useEffect(() => {
		if (isNew) {
			setId("");
			setName("");
			return;
		}
		if (existing) {
			setId(existing.id);
			setName(existing.name);
		}
	}, [isNew, existing]);

	useEffect(() => {
		if (!tenantId || !yearId || isNew) {
			setMovements([]);
			setMovementsLoading(false);
			return;
		}
		let cancelled = false;
		setMovementsLoading(true);
		loadAllBankAccountings(tenantId, yearId)
			.then((rows) => {
				if (!cancelled) {
					setMovements(rows);
				}
			})
			.catch((err: Error) => {
				if (!cancelled) {
					setMessage(err.message);
				}
			})
			.finally(() => {
				if (!cancelled) {
					setMovementsLoading(false);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, yearId, isNew]);

	const summary = useMemo(
		() => filterByBudgetCategory(movements, categoryId || id),
		[movements, categoryId, id],
	);
	const categoryNames = useMemo(
		() => new Map(categories.map((category) => [category.id, category.name])),
		[categories],
	);

	const onSave = async () => {
		const nextId = id.trim().toUpperCase();
		const nextName = name.trim();
		if (!ID_PATTERN.test(nextId)) {
			setMessage("ID: mindestens 3 Zeichen, nur A–Z und -");
			return;
		}
		if (nextName.length < 3) {
			setMessage("Name: mindestens 3 Zeichen");
			return;
		}
		const duplicate = categories.some((category) => category.id === nextId && (isNew || category.id !== categoryId));
		if (duplicate) {
			setMessage("ID bereits vergeben");
			return;
		}
		const nextCategories = isNew
			? [...categories, { id: nextId, name: nextName }]
			: categories.map((category) => (
				category.id === categoryId ? { id: nextId, name: nextName } : category
			));
		try {
			await save({ domain, categories: nextCategories });
			setMessage(langtext("general.edit_store"));
			if (isNew || nextId !== categoryId) {
				navigate(`/${lang}/${tenantId}/${yearId}/accounts/categories/${encodeURIComponent(nextId)}`);
			}
		} catch (err) {
			setMessage(err instanceof Error ? err.message : String(err));
		}
	};

	if (!tenantId || !yearId) {
		return <div>Tenant/Jahr fehlen.</div>;
	}
	if (loading) {
		return <div>{langtext("general.loading")}</div>;
	}
	if (!isNew && !existing && !loading) {
		return <div>Kategorie nicht gefunden. {error}</div>;
	}

	return (
		<div>
			<h1>{isNew ? "Neue Kategorie" : (existing?.name || id)}</h1>
			<p>
				<Link to={`/${lang}/${tenantId}/${yearId}/accounts/categories`}>← {langtext("general.section_categories")}</Link>
			</p>
			{error ? <p>{error}</p> : null}
			{message ? <p>{message}</p> : null}
			<div className="schema-field">
				<span>ID</span>
				<input
					value={id}
					disabled={!isNew}
					onChange={(event) => setId(event.target.value.toUpperCase())}
					placeholder="ABC"
				/>
			</div>
			<div className="schema-field">
				<span>Name</span>
				<input value={name} onChange={(event) => setName(event.target.value)} />
			</div>
			<button type="button" onClick={() => { void onSave(); }}>{langtext("general.edit_store")}</button>

			{!isNew ? (
				<section style={{ marginTop: "2rem" }}>
					<h2>Kontobewegungen</h2>
					{movementsLoading ? <p>{langtext("general.loading")}</p> : (
						<BankMovementsSummaryTable
							rows={summary.rows}
							sum={summary.sum}
							categoryNames={categoryNames}
						/>
					)}
				</section>
			) : null}
		</div>
	);
};

export default CategoryDetail;
