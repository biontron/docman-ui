import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../../lib/api";
import { useLangtext } from "../../lib/common";

const BookingsRefresh: React.FC = () => {
	const langtext = useLangtext();
	const { lang, tenantId, yearId } = useParams();
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [ok, setOk] = useState(false);

	const run = async () => {
		if (!tenantId || !yearId) {
			return;
		}
		setBusy(true);
		setNotice("");
		try {
			await api.postEmpty(`/xml/tenants/${tenantId}/years/${yearId}/bookings/refresh`);
			setOk(true);
			setNotice("Summen und Salden wurden aktualisiert.");
		} catch (error) {
			setOk(false);
			setNotice(error instanceof Error ? error.message : "Aktualisierung fehlgeschlagen.");
		} finally {
			setBusy(false);
		}
	};

	if (!lang || !tenantId || !yearId) {
		return <div>Parameter fehlen.</div>;
	}

	return (
		<div className="bookings-page">
			<p>Berechnet die Kredit- und Debit-Summen je Konto aus den Buchungssätzen neu.</p>
			<button type="button" disabled={busy} onClick={() => void run()}>
				{busy ? "Aktualisiere…" : "Jetzt aktualisieren"}
			</button>
			{notice ? <p className={ok ? "save-notice ok" : "save-notice"}>{notice}</p> : null}
			{ok && (
				<ul>
					<li><Link to={`/${lang}/${tenantId}/${yearId}/bookings/accounts`}>{langtext("general.section_bookings_ledger")}</Link></li>
					<li><Link to={`/${lang}/${tenantId}/${yearId}/bookings/sheet`}>{langtext("general.section_bookings_sheet")}</Link></li>
				</ul>
			)}
		</div>
	);
};

export default BookingsRefresh;
