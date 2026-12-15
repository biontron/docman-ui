import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../lib/api";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { reportFailure } from "../../lib/statusMessage";


const TenantNewYearSettings: React.FC<{ tenantId: string }> = ({ tenantId }) => {
	const rootStore = useContext(RootStoreContext);
	const navigate = useNavigate();
	const yearStore = rootStore?.yearListStore;
	const [fromYear, setFromYear] = useState("");
	const [toYear, setToYear] = useState("");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [ok, setOk] = useState(false);

	const existingYears = useMemo(() => {
		if (!yearStore) {
			return [] as number[];
		}
		return Array.from(yearStore.years.keys())
			.map((id) => Number(id))
			.filter((year) => Number.isInteger(year))
			.sort((left, right) => right - left);
	}, [yearStore, yearStore?.years.size, yearStore?.cacheTimestamp]);

	useEffect(() => {
		if (!yearStore) {
			return;
		}
		if (yearStore.years.size === 0 || yearStore.isCacheExpired()) {
			void yearStore.load(tenantId);
		}
	}, [tenantId, yearStore]);

	useEffect(() => {
		const calendar = new Date().getFullYear();
		const from = existingYears.includes(calendar) ? calendar : (existingYears[0] ?? calendar);
		setFromYear(String(from));
		setToYear(String(from + 1));
	}, [tenantId, existingYears.join(",")]);

	const create = async () => {
		const from = Number(fromYear);
		const to = Number(toYear);
		if (!Number.isInteger(from) || from < 1900 || from > 2100) {
			setNotice("Bitte ein gültiges Von-Jahr angeben.");
			setOk(false);
			return;
		}
		if (!Number.isInteger(to) || to < 1900 || to > 2100) {
			setNotice("Bitte ein gültiges Zieljahr angeben.");
			setOk(false);
			return;
		}
		if (to === from) {
			setNotice("Zieljahr und Von-Jahr müssen verschieden sein.");
			setOk(false);
			return;
		}
		setBusy(true);
		setNotice("");
		setOk(false);
		try {
			await api.createYear(tenantId, to, from);
			await yearStore?.load(tenantId);
			setNotice(`Jahr ${to} aus ${from} übernommen.`);
			setOk(true);
			navigate(`/${rootStore?.i18nStore.lang || "de"}/${tenantId}/${to}`);
		} catch (error) {
			setNotice(reportFailure(error));
			setOk(false);
		} finally {
			setBusy(false);
		}
	};

	return (
		<section className="tenant-display tenant-new-year">
			<h2>Neues Jahr einrichten</h2>
			<p className="tenant-display-note">
				Übernimmt Konten, Ordnerstruktur und Bankverbindungen vom Quelljahr ins Zieljahr und setzt die Eröffnungssalden.
			</p>
			<div className="tenant-year-transfer">
				<label>
					Von-Jahr
					<input
						value={fromYear}
						inputMode="numeric"
						disabled={busy}
						onChange={(event) => setFromYear(event.target.value)}
						list="tenant-existing-years"
					/>
				</label>
				<span className="tenant-year-arrow" aria-hidden="true">auf</span>
				<label>
					Zieljahr
					<input
						value={toYear}
						inputMode="numeric"
						disabled={busy}
						onChange={(event) => setToYear(event.target.value)}
					/>
				</label>
				<button type="button" disabled={busy} onClick={() => void create()}>
					{busy ? "Übernehme…" : "Übernehmen"}
				</button>
			</div>
			<datalist id="tenant-existing-years">
				{existingYears.map((year) => (
					<option key={year} value={year} />
				))}
			</datalist>
			{notice ? <p className={ok ? "save-notice ok" : "save-notice"}>{notice}</p> : null}
		</section>
	);
};

export default TenantNewYearSettings;
