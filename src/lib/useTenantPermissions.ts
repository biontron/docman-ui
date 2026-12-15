import { useEffect, useState } from "react";
import api from "./api";
import authStore from "../Stores/Auth.Store";
import { MePermissions, PermissionFlag, hasPermission, meFromXml } from "./permissions";
import { clearPermissionCaches, globalUserCache, tenantPermissionCache } from "./permissionCache";

function followRedirect(error: unknown): boolean {
	if (!(error instanceof Response)) {
		return false;
	}
	const location = error.headers.get("Location");
	if (location) {
		window.location.assign(location);
		return true;
	}
	return error.status === 401;
}

/** Aktueller Benutzer (kontobezogen). */
export function useCurrentUser() {
	const loggedIn = authStore.isLoggedIn();
	const [me, setMe] = useState<MePermissions | null>(globalUserCache.me);
	const [ready, setReady] = useState(globalUserCache.loaded);

	useEffect(() => {
		if (!loggedIn) {
			clearPermissionCaches();
			setMe(null);
			setReady(true);
			return;
		}
		let cancelled = false;
		if (globalUserCache.loaded && globalUserCache.me) {
			setMe(globalUserCache.me);
			setReady(true);
		}
		api.getText("/xml/users/me")
			.then((xml) => {
				if (cancelled) {
					return;
				}
				const next = meFromXml(xml);
				globalUserCache.me = next;
				globalUserCache.loaded = true;
				setMe(next);
				setReady(true);
			})
			.catch((error) => {
				if (followRedirect(error) || cancelled) {
					return;
				}
				setMe({ id: "", isDba: false, fullAccess: true, permissions: [] });
				setReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, [loggedIn]);

	return { me, ready, isDba: Boolean(me?.isDba) };
}

export function useTenantPermissions(tenantId: string | undefined) {
	const { me: globalMe, ready: globalReady, isDba } = useCurrentUser();
	const [me, setMe] = useState<MePermissions | null>(tenantId ? tenantPermissionCache.get(tenantId) || null : null);
	const [ready, setReady] = useState(Boolean(!tenantId || (tenantId && tenantPermissionCache.has(tenantId))));

	useEffect(() => {
		if (!tenantId || !authStore.isLoggedIn()) {
			setMe(null);
			setReady(true);
			return;
		}
		let cancelled = false;
		const cached = tenantPermissionCache.get(tenantId);
		if (cached) {
			setMe(cached);
			setReady(true);
		}
		api.getText(`/xml/tenants/${encodeURIComponent(tenantId)}/users/me`)
			.then((xml) => {
				if (cancelled) {
					return;
				}
				const next = meFromXml(xml);
				tenantPermissionCache.set(tenantId, next);
				setMe(next);
				setReady(true);
			})
			.catch((error) => {
				if (followRedirect(error) || cancelled) {
					return;
				}
				setMe(globalMe || { id: "", isDba: false, fullAccess: true, permissions: [] });
				setReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, [tenantId, globalMe]);

	const effective = me || globalMe;
	const can = (type: string, need: PermissionFlag, id?: string) =>
		hasPermission(Boolean(effective?.isDba || isDba), effective?.permissions, Boolean(effective?.fullAccess), type, need, id);

	return { me: effective, ready: globalReady && ready, can, isDba: Boolean(effective?.isDba || isDba) };
}

export { clearPermissionCaches };
