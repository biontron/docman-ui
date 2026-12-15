/*
  ========================================================================
  LICENSE AGREEMENT:
  This software is distributed WITHOUT ANY WARRANTY and without even the
  implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
  ========================================================================
  This copy of an ISR (a kind of extended InfraStructure Repository)
  is licensed under the Affero General Public License (AGPL) v3
  ("the License"). See the License for details about distribution rights,
  modification and transformation of it.

  ========================================================================
  All rights reserved by bintellix GmbH, Germany
  ========================================================================
*/

import { action, makeObservable, observable } from "mobx";
import { rootStore } from "./Root.Store";
import api from "../lib/api";
import { restLogStore } from "./RestLog.Store";
import { clearPermissionCaches } from "../lib/permissionCache";


export class AuthStore {
	isAuthenticated: boolean = false;
	protected lastMessage: string = "";
	username: string = "";

	constructor() {
		makeObservable(this, {
			isAuthenticated: observable,
			username: observable,
			isLoggedIn: action,
			getUsername: action,
			login: action,
			logout: action,
			invalidate: action,
		});
		this.loadFromLocalStorage();
	}

	/**
	 * load state from localStorage
	 */
	private loadFromLocalStorage() {
		const isAuthenticated = localStorage.getItem("isAuthenticated") === "true";
		const token = localStorage.getItem("token");
		const username = localStorage.getItem("username");
		// Ohne API-Token nicht als eingeloggt behandeln (verhindert frühe /users/me-Calls).
		if (isAuthenticated && token) {
			this.isAuthenticated = true;
			if (username) {
				this.username = username;
			}
		} else {
			this.isAuthenticated = false;
			this.username = "";
			this.clearLocalStorage();
			localStorage.removeItem("token");
		}
	}

	/**
	 * save state to localStorage
	 */
	private saveToLocalStorage() {
		localStorage.setItem("isAuthenticated", this.isAuthenticated.toString());
		localStorage.setItem("username", this.username.toString());
	}

	/**
	 * delete state at localStorage
	 */
	private clearLocalStorage() {
		localStorage.removeItem("isAuthenticated");
		localStorage.removeItem("username");
	}

	/**
	 * Anmeldung mit Benutzername und Passwort; API stellt opaken Bearer-Token aus
	 */
	public async login(username: string, password: string) {
		this.lastMessage = "Test";

		try {
			const loginSuccess = await api.login(username, password);

			if (loginSuccess) {
				this.isAuthenticated = true;
				this.username = username;
				clearPermissionCaches();
				restLogStore.clear();
				rootStore.uiStore.setLastMessage(rootStore.i18nStore.text("general.login_success"));
				this.saveToLocalStorage();
			} else {
				rootStore.uiStore.setLastMessage(rootStore.i18nStore.text("general.login_denied"));
			}
		} catch (error) {
			rootStore.uiStore.setLastMessage(`${rootStore.i18nStore.text("general.login_error")}: ${error}`);
			throw error;
		}
	}

	/**
	 * Abmeldung und Widerruf des API-Tokens
	 */
	public logout = async () => {
		try {
			const logoutResponse = await api.logout();
			if (logoutResponse) {
				this.isAuthenticated = false;
				this.username = "";
				this.clearLocalStorage();
				rootStore.uiStore.setLastMessage("");
			} else {
				throw new Error("Abmeldung fehlgeschlagen");
			}
		} catch (error) {
			this.isAuthenticated = false;
			this.username = "";
			console.error("Abmeldung fehlgeschlagen:", error);
			throw error;
		}
	};

	public getUsername() {
		return this.username;
	}

	public isLoggedIn() {
		return this.isAuthenticated;
	}

	/**
	 * Lokale Sitzung verwerfen, ohne den Server zu rufen.
	 * Ein abgelaufener Token würde den Logout-Call selbst mit 401 beantworten.
	 */
	public invalidate() {
		this.isAuthenticated = false;
		this.username = "";
		this.clearLocalStorage();
		localStorage.removeItem("token");
		clearPermissionCaches();
	}
}

const authStore = new AuthStore();

export default authStore;
