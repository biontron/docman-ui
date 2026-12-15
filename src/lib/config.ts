function apiRoot(): string {
	const fromEnv = process.env.REACT_APP_API_ROOT;
	if (fromEnv) {
		return fromEnv.replace(/^https:\/(?!\/)/, "https://").replace(/^http:\/(?!\/)/, "http://");
	}
	return "/api";
}

export default {
	apiRoot: apiRoot(),
};
