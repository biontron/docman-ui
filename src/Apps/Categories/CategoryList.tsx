import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useLangtext } from "../../lib/common";
import { useTenantDisplay } from "../../lib/tenantDisplay";
import { useBudgetCategories } from "../../lib/budgetCategories";
import {
	categoryUsageMap,
	loadAllBankAccountings,
	type BankMovementRow,
} from "../../lib/bankAccountingSummary";
import { useMultiRowSelection } from "../../lib/multiRowSelection";
import WorkerBatchBar from "../../Components/Base/WorkerBatchBar";

const CategoryList: React.FC = () => {
	const langtext = useLangtext();
	const { formatMoney } = useTenantDisplay();
	const { lang, tenantId, yearId } = useParams();
	const { categories, domain, loading, error, save } = useBudgetCategories(tenantId, yearId);
	const { selectedIds, selected, toggle, setVisible, clear } = useMultiRowSelection();
	const [removing, setRemoving] = useState(false);
	const [movements, setMovements] = useState<BankMovementRow[]>([]);
	const [movementsLoading, setMovementsLoading] = useState(true);
	const [message, setMessage] = useState("");

	useEffect(() => {
		if (!tenantId || !yearId) {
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
	}, [tenantId, yearId]);

	const usage = useMemo(() => categoryUsageMap(movements, categories), [movements, categories]);
	const base = `/${lang}/${tenantId}/${yearId}/accounts/categories`;

	const visibleIds = categories.map((category) => category.id);
	const chosenIds = visibleIds.filter((id) => selectedIds.includes(id));
	const removeSelected = async () => {
		if (chosenIds.length === 0) {
			return;
		}
		if (categories.length - chosenIds.length < 1) {
			setMessage("Die letzte Kategorie kann nicht gelöscht werden (Schema verlangt mindestens eine).");
			return;
		}
		const label = chosenIds.length === 1 ? `Kategorie „${chosenIds[0]}“ wirklich löschen?` : `${chosenIds.length} Kategorien wirklich löschen?`;
		if (!window.confirm(label)) {
			return;
		}
		setRemoving(true);
		try {
			await save({ domain, categories: categories.filter((category) => !chosenIds.includes(category.id)) });
			clear();
			setMessage(langtext("general.edit_store"));
		} catch (err) {
			setMessage(err instanceof Error ? err.message : String(err));
		} finally {
			setRemoving(false);
		}
	};

	if (!tenantId || !yearId) {
		return <div>Tenant/Jahr fehlen.</div>;
	}
	if (loading) {
		return <div>{langtext("general.loading")}</div>;
	}

	return (
		<div>
			{error ? <p>{error}</p> : null}
			{message ? <p>{message}</p> : null}
			{movementsLoading ? <p>{langtext("general.loading")}</p> : null}
			<table className="account-rows">
				<thead>
					<tr>
						<th className="col-select">
							<input
								type="checkbox"
								aria-label="Alle sichtbaren Zeilen"
								checked={visibleIds.length > 0 && visibleIds.every((id) => selected(id))}
								onChange={(event) => setVisible(visibleIds, event.target.checked)}
							/>
						</th>
						<th>#</th>
						<th>ID</th>
						<th>Name</th>
						<th>Anzahl</th>
						<th>Summe</th>
						<th>Funktion</th>
					</tr>
				</thead>
				<tbody>
					{categories.map((category, index) => {
						const summary = usage.get(category.id);
						return (
							<tr key={category.id} className={`${index % 2 === 0 ? "even" : "odd"}${selected(category.id) ? " row-selected" : ""}`}>
								<td className="col-select">
									<input type="checkbox" aria-label={`${category.name || category.id} auswählen`} checked={selected(category.id)} onChange={() => toggle(category.id)} />
								</td>
								<td>{index + 1}</td>
								<td>
									<Link to={`${base}/${encodeURIComponent(category.id)}`}>{category.id}</Link>
								</td>
								<td>
									<Link to={`${base}/${encodeURIComponent(category.id)}`}>{category.name}</Link>
								</td>
								<td>{summary?.count ?? 0}</td>
								<td className="Money">{formatMoney(summary?.sum ?? 0)}</td>
								<td className="col-activity">
									<a className="action-button" href={`${base}/${encodeURIComponent(category.id)}`}>Anzeigen...</a>
									<a className="action-button" href={`${base}/${encodeURIComponent(category.id)}`}>Bearbeiten...</a>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			<WorkerBatchBar
				count={chosenIds.length}
				busy={removing}
				actions={[{ label: "löschen...", onClick: () => { void removeSelected(); } }]}
			/>
			<p>
				<a className="action-button" href={`${base}/neu`}>Neue Kategorie...</a>
			</p>
		</div>
	);
};

export default CategoryList;
