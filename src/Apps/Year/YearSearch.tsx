import React from "react";
import ResourceSearch from "../../Components/Search/ResourceSearch";

const YearSearch: React.FC<{ tenantId: string; yearId: string }> = ({ tenantId, yearId }) => (
	<ResourceSearch tenantId={tenantId} yearId={yearId} scope="all" title={`Suche ${yearId}`} />
);

export default YearSearch;
