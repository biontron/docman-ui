import React from "react";
import { useParams } from "react-router-dom";
import { useLangtext } from "../../lib/common";

const AccountsOverview: React.FC = () => {
	const langtext = useLangtext();
	const { lang, tenantId, yearId } = useParams();
	if (!lang || !tenantId || !yearId) {
		return <div>Parameter fehlen.</div>;
	}
	const base = `/${lang}/${tenantId}/${yearId}/accounts`;
	return (
		<ul>
			<li><a href={base}>{langtext("general.section_tracking")}</a></li>
			<li><a href={`/${lang}/${tenantId}/${yearId}/contacts`}>Kontaktbuch</a></li>
			<li><a href={`/${lang}/${tenantId}/${yearId}/contacts/proposals`}>{langtext("general.section_proposals")}</a></li>
			<li><a href={`${base}/categories`}>{langtext("general.section_categories")}</a></li>
		</ul>
	);
};

export default AccountsOverview;
