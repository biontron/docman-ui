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

import React, { useState, useContext, useEffect } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router-dom";
import { Card, Form, Input, Button, Typography } from "antd";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import authStore from "../../Stores/Auth.Store";
import { useLangtext } from "../../lib/common";
import { prefetchAppPages } from "../../appPages";

const { Text, Title, Paragraph } = Typography;

const CustomerLogin: React.FC = observer(() => {
	const navigate = useNavigate();
	const [form] = Form.useForm();
	const langtext = useLangtext();
	const rootStore = useContext(RootStoreContext);

	useEffect(() => {
		prefetchAppPages();
	}, []);

	const handleLogin = async (values: any) => {
		const { username, password } = values;
		try {
			await authStore.login(username, password);
			if (authStore.isLoggedIn()){
				navigate(`/${rootStore!.i18nStore.lang}/`);
			} else {
				console.warn("Login access denied.");
			}
		} catch (error) {
			// Handle authentication error here, display an error message, etc.
			// TODO: Ant Designs message oder notification
			console.error("Authentication failed:", error);
		}
	};

	return (
		<div className="login-screen" style={{ backgroundImage: "url('/login-background.svg')" }}>
			<Card className="login-card">
				<img className="login-logo" src="/logo.svg" alt="Docman" />
				<Form form={form} onFinish={handleLogin} layout="vertical">
					<Form.Item label={langtext("general.account_username")} name="username" rules={[{ required: true, message: "Please input your username" }]}>
						<Input name="username"/>
					</Form.Item>
					<Form.Item label={langtext("general.account_password")} name="password" rules={[{ required: true, message: "Please input your password" }]}>
						<Input.Password name="password"/>
					</Form.Item>
					{/*
					<Form.Item label={langtext("general.account_domain")} name="domain" initialValue={rootStore!.config.domain} rules={[{ required: true, message: "Please input you domain." }]}>
						<Input name="domain"/>
					</Form.Item>
					*/}
					<Form.Item>
						<Button type="primary" name="login" htmlType="submit">{langtext("general.account_login")}</Button>
					</Form.Item>
					{(rootStore?.uiStore.messages.length !== 0) &&
						<ul>
							{rootStore?.uiStore.messages.map((msg, index) => (
								<li key={index}>
									{msg.message}
								</li>
							))}
						</ul>
					}
				</Form>
			</Card>
		</div>
	);
});

export default CustomerLogin;
