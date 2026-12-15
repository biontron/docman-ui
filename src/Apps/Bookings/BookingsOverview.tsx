import React from "react";
import { useParams } from "react-router-dom";
import { useLangtext } from "../../lib/common";

const BookingsOverview: React.FC = () => {
	const langtext = useLangtext();
	const { lang, tenantId, yearId } = useParams();
	if (!lang || !tenantId || !yearId) {
		return <div>Parameter fehlen.</div>;
	}
	const base = `/${lang}/${tenantId}/${yearId}/bookings`;
	return (
		<div>
			<h1>{langtext("general.section_bookings")}</h1>
			<p>Verbuchung aller Geschäftsvorfälle und Jahresabschluss.</p>
			<ul>
				<li><a href={`${base}/accounts`}>{langtext("general.section_bookings_ledger")}</a></li>
				<li><a href={`${base}/sheet`}>{langtext("general.section_bookings_sheet")}</a></li>
				<li><a href={`${base}/refresh`}>{langtext("general.section_bookings_refresh")}</a></li>
			</ul>
		</div>
	);
};

export default BookingsOverview;
