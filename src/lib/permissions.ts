export type PermissionFlag = "SEE" | "ADD" | "CHANGE" | "DELETE";

export const PERMISSION_FLAGS: PermissionFlag[] = ["SEE", "ADD", "CHANGE", "DELETE"];

export const MODULE_PERMISSION_TYPES = [
	{ type: "user-access", label: "Benutzerverwaltung" },
	{ type: "tenant_settings", label: "Tenant-Einstellungen" },
	{ type: "email", label: "E-Mail-Konto" },
	{ type: "year_settings", label: "Jahreinstellungen" },
	{ type: "accounts", label: "Kontoverwaltung" },
	{ type: "banking", label: "Bankübersicht" },
	{ type: "documents", label: "Dokumente / Eingänge" },
	{ type: "bookings", label: "Buchhaltung" },
] as const;

export type TenantPermission = {
	type: string;
	id?: string;
	rights: PermissionFlag[];
};

export type TenantUser = {
	id: string;
	enabled: boolean | null;
	permissions: TenantPermission[];
	fullAccess: boolean;
};

export function parseRights(raw: string | null | undefined): PermissionFlag[] {
	if (!raw) {
		return [];
	}
	const tokens = raw.toUpperCase().replace(/,/g, " ").split(/\s+/).filter(Boolean);
	return PERMISSION_FLAGS.filter((flag) => tokens.includes(flag));
}

export function formatRights(flags: PermissionFlag[]): string {
	return PERMISSION_FLAGS.filter((flag) => flags.includes(flag)).join(", ");
}

export function permissionsFromXml(userEl: Element): { permissions: TenantPermission[]; fullAccess: boolean } {
	const block = Array.from(userEl.children).find((node) => node.localName === "Permissions");
	if (!block) {
		return { permissions: [], fullAccess: true };
	}
	const permissions = Array.from(block.children)
		.filter((node) => node.localName === "Permission")
		.map((node) => ({
			type: node.getAttribute("type") || "",
			id: node.getAttribute("id") || undefined,
			rights: parseRights(node.getAttribute("rights")),
		}))
		.filter((item) => item.type && item.rights.length > 0);
	return { permissions, fullAccess: false };
}

export function usersFromXml(xml: string): TenantUser[] {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	return Array.from(doc.documentElement.children)
		.filter((node) => node.localName === "User")
		.map((node) => {
			const parsed = permissionsFromXml(node);
			return {
				id: node.getAttribute("id") || "",
				enabled: node.hasAttribute("enabled") ? node.getAttribute("enabled") !== "false" : null,
				permissions: parsed.permissions,
				fullAccess: parsed.fullAccess,
			};
		})
		.filter((user) => user.id);
}

export function permissionsToXml(permissions: TenantPermission[], fullAccess: boolean): string {
	if (fullAccess) {
		return "";
	}
	const body = permissions
		.filter((item) => item.rights.length > 0)
		.map((item) => {
			const idAttr = item.id ? ` id="${escapeXml(item.id)}"` : "";
			return `<Permission type="${escapeXml(item.type)}"${idAttr} rights="${escapeXml(formatRights(item.rights))}"/>`;
		})
		.join("");
	return `<Permissions>${body}</Permissions>`;
}

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function hasPermission(
	isDba: boolean,
	permissions: TenantPermission[] | null | undefined,
	fullAccess: boolean,
	type: string,
	need: PermissionFlag,
	id?: string,
): boolean {
	if (isDba) {
		return true;
	}
	if (fullAccess || permissions == null) {
		return true;
	}
	const match = permissions.find((item) => item.type === type && (id ? item.id === id : !item.id));
	return Boolean(match && match.rights.includes(need));
}

export type MePermissions = {
	id: string;
	isDba: boolean;
	fullAccess: boolean;
	permissions: TenantPermission[];
};

export function meFromXml(xml: string): MePermissions {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const root = doc.documentElement;
	const parsed = permissionsFromXml(root);
	const groups = Array.from(root.getElementsByTagName("Group")).map((node) => node.getAttribute("id") || "");
	const isDba = root.getAttribute("isDba") === "true" || groups.includes("dba");
	return {
		id: root.getAttribute("id") || "",
		isDba,
		fullAccess: isDba || parsed.fullAccess,
		permissions: parsed.permissions,
	};
}
