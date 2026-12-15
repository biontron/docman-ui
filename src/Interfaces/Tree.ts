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

import React from "react";

export type ITreeNode = {
	key: string;
	title: string | React.ReactNode;
	baseType: string | undefined;
	subType: string | undefined;
	children?: ITreeNode[];
	disabled?: boolean;
	selectable?: boolean;
	/* transfer data */
	class: string | undefined;
	description: string | undefined;
  status: string | undefined;
};