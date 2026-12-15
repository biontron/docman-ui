import { MePermissions } from "./permissions";

export const globalUserCache = { me: null as MePermissions | null, loaded: false };
export const tenantPermissionCache = new Map<string, MePermissions>();

export function clearPermissionCaches() {
	globalUserCache.me = null;
	globalUserCache.loaded = false;
	tenantPermissionCache.clear();
}
