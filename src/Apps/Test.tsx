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

import React, { useState, useContext } from "react";
import { Input, Button, Form, message, Card, Typography } from "antd";
import { RootStoreContext } from "../Stores/Root.StoreContext";

/* Testdata:
{
    "data": [
        {
            "MainId": 1111,
            "firstName": "Sherlock",
            "lastName": "Homes",
            "categories": [
                {
                    "CategoryID": 1,
                    "CategoryName": "Example"
                }
            ]
        },
        {
            "MainId": 122,
            "firstName": "James",
            "lastName": "Watson",
            "categories": [
                {
                    "CategoryID": 2,
                    "CategoryName": "Example2"
                }
            ]
        }
    ],
    "messages": [], // blank json
    "success": true // boolean value
}
*/


const { Text, Title } = Typography;

interface Field {
	order: number;
	label: string;
	fieldname: string;
	fieldtype: string;
	rules: string;
	default: string;
	example: string;
	flags: any;
	minUsage: number;
	maxUsage: number;
}

interface Group {
	order: number;
	label: string;
	fieldname: string;
	minUsage: number;
	maxUsage: number;
	entities: (Field | Group)[];
}

interface DynamicFormSchema {
	type: string;
	name: string;
	order: number;
	description: string;
	entities: (Field | Group)[];
}

const Test: React.FC = () => {
	const rootStore = useContext(RootStoreContext);
	const [jsonInput, setJsonInput] = useState("");
	const [dynamicFormSchema, setDynamicFormSchema] = useState<any | null>(null);

	const convertJsonToDynamicFormSchema = (jsonData: any): DynamicFormSchema => {
		const convertProperties = (properties: any): (Field | Group)[] => {
			return Object.keys(properties).map((propertyName, index) => {
				const propertyValue = properties[propertyName];

				if (typeof propertyValue === "object" && propertyValue !== null) {
					return {
						order: index + 1,
						label: propertyName,
						fieldname: propertyName,
						fieldtype: "object",
						rules: "",
						default: "",
						example: "",
						flags: {},
						minUsage: 1,
						maxUsage: 1,
						entities: convertProperties(propertyValue),
					};
				}

				return {
					order: index + 1,
					label: propertyName,
					fieldname: propertyName,
					fieldtype: typeof propertyValue,
					rules: "",
					default: "",
					example: "",
					flags: {},
					minUsage: 1,
					maxUsage: 1,
				};
			});
		};

		const result: DynamicFormSchema = {
			type: "dynamicForm", // Provide a suitable type
			name: "Dynamic Form", // Provide a suitable name
			order: 1, // Provide a suitable order value
			description: "Dynamic Form generated from JSON", // Provide a suitable description
			entities: convertProperties(jsonData),
		};

		return result;
	};

	const handleJsonInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
		setJsonInput(e.target.value);
	};

	const handleConvertClick = () => {
		try {
			const jsonData = JSON.parse(jsonInput);
			const convertedSchema = convertJsonToDynamicFormSchema(jsonData);
			setDynamicFormSchema(convertedSchema);
		} catch (error) {
			message.error("Error parsing JSON or converting to Dynamic Form Schema");
		}
	};

	return (
		<Card title="JSON to Dynamic Form Converter" style={{ width: "500px", margin: "20px" }}>
			<Form>
				<Form.Item label="Paste JSON data">
					<Input.TextArea rows={8} value={jsonInput} onChange={handleJsonInputChange} />
				</Form.Item>
				<Form.Item>
					<Button type="primary" onClick={handleConvertClick}>
						Convert to Dynamic Form Schema
					</Button>
				</Form.Item>
			</Form>
			{dynamicFormSchema && (
				<div>
					<Title level={4}>Converted Dynamic Form Schema:</Title>
					<pre>{JSON.stringify(dynamicFormSchema, null, 2)}</pre>
				</div>
			)}
		</Card>
	);
};

export default Test;