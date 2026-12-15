export function prettyBody(body: string): string {
	const trimmed = body.trim();
	if (!trimmed) {
		return body;
	}
	if (trimmed.startsWith("<")) {
		return prettyXml(body);
	}
	if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
		try {
			return JSON.stringify(JSON.parse(trimmed), null, 2);
		} catch {
			return body;
		}
	}
	return body;
}

export function prettyXml(xml: string): string {
	const trimmed = xml.trim();
	if (!trimmed.startsWith("<")) {
		return xml;
	}
	const doc = new DOMParser().parseFromString(trimmed, "application/xml");
	if (doc.getElementsByTagName("parsererror").length > 0) {
		if (/<html[\s>]/i.test(trimmed.slice(0, 300))) {
			const html = new DOMParser().parseFromString(trimmed, "text/html");
			return serializeNode(html.documentElement, 0);
		}
		return xml;
	}
	return serializeNode(doc.documentElement, 0);
}

function serializeNode(node: Node, depth: number): string {
	const pad = "  ".repeat(depth);
	if (node.nodeType === Node.TEXT_NODE) {
		const text = node.textContent?.replace(/\s+/g, " ").trim() ?? "";
		return text ? `${pad}${text}\n` : "";
	}
	if (node.nodeType !== Node.ELEMENT_NODE) {
		return "";
	}
	const el = node as Element;
	const name = el.localName || el.tagName;
	const attrs = Array.from(el.attributes)
		.map((attr) => ` ${attr.name}="${attr.value}"`)
		.join("");
	const children = Array.from(el.childNodes).filter(
		(child) => !(child.nodeType === Node.TEXT_NODE && !(child.textContent || "").trim())
	);
	if (children.length === 0) {
		return `${pad}<${name}${attrs}/>\n`;
	}
	const inner = children.map((child) => serializeNode(child, depth + 1)).join("");
	if (children.length === 1 && children[0].nodeType === Node.TEXT_NODE) {
		const text = children[0].textContent?.trim() ?? "";
		return `${pad}<${name}${attrs}>${text}</${name}>\n`;
	}
	return `${pad}<${name}${attrs}>\n${inner}${pad}</${name}>\n`;
}
