const tls = require("tls");
const { createProxyMiddleware } = require("http-proxy-middleware");

function apiOrigin() {
	const raw = String(process.env.DOCMAN_API_ORIGIN || "").trim().replace(/\/$/, "");
	return /^https?:\/\//.test(raw) ? raw : "";
}

module.exports = function setupProxy(app) {
	const origin = apiOrigin();
	if (origin) {
		const proxy = { target: origin, changeOrigin: true, secure: true };
		app.use("/api", createProxyMiddleware(proxy));
		app.use("/app", createProxyMiddleware(proxy));
	}
	app.get("/docman-tls", (_req, res) => {
		let host = "";
		try {
			host = new URL(origin).hostname;
		} catch (error) {
			host = "";
		}
		const finish = (status, body) => {
			if (!res.headersSent) {
				res.status(status).json(body);
			}
		};
		if (!host) {
			finish(404, { error: true });
			return;
		}
		const socket = tls.connect({ host, port: 443, servername: host, timeout: 4000 }, () => {
			const cert = socket.getPeerCertificate();
			const alt = String(cert.subjectaltname || "");
			const names = alt.split(",").map((item) => item.trim().replace(/^DNS:/i, ""));
			const cn = cert.subject && cert.subject.CN ? String(cert.subject.CN) : "";
			socket.end();
			if (!cert.valid_to) {
				finish(502, { error: true });
				return;
			}
			finish(200, {
				validFrom: new Date(cert.valid_from).toISOString(),
				validTo: new Date(cert.valid_to).toISOString(),
				covers: names.includes(host) || cn === host,
			});
		});
		socket.on("timeout", () => {
			socket.destroy();
			finish(504, { error: true });
		});
		socket.on("error", () => {
			finish(502, { error: true });
		});
	});
};
