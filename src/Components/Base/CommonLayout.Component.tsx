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

import React, { ReactNode, useContext } from "react";
import { useNavigate } from "react-router";
import { Menu, Dropdown } from "antd";
import { DownOutlined } from "@ant-design/icons";
import { RootStoreContext } from "../../Stores/Root.StoreContext";
import { Link } from "react-router-dom";
import authStore from "../../Stores/Auth.Store";
import { useLangtext } from "../../lib/common";
import BreadcrumbNav from "./Breadcrumb.Component";

interface CommonLayoutProps {
	children: ReactNode;
}

const CommonLayout: React.FC<CommonLayoutProps> = ({ children }) => {
	const rootStore = useContext(RootStoreContext);
	return (
		<div className="app-shell">
			<header>
				<BreadcrumbNav />
			</header>
			<main>{children}</main>
		</div>
	);
};

export default CommonLayout;