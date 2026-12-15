import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../lib/api";
import { reportFailure } from "../../lib/statusMessage";
import { useWaitCursor } from "../../Components/Bank/MatchFocus";

type Fields = {
	perfectBefore: string;
	perfectAfter: string;
	potentialBefore: string;
	potentialAfter: string;
	rounding: string;
	tolerance: string;
	dunning: string;
	skonto: string;
	neighbor: string;
};

const empty: Fields = {
	perfectBefore: "14",
	perfectAfter: "21",
	potentialBefore: "45",
	potentialAfter: "60",
	rounding: "0.005",
	tolerance: "0.01",
	dunning: "99.99",
	skonto: "3",
	neighbor: "45",
};

function readFields(xml: string): Fields {
	const doc = new DOMParser().parseFromString(xml, "application/xml");
	const node = doc.getElementsByTagName("Opt")[0];
	if (!node) {
		return empty;
	}
	const value = (name: string, fallback: string) => node.getAttribute(name) || fallback;
	return {
		perfectBefore: value("perfect-before", empty.perfectBefore),
		perfectAfter: value("perfect-after", empty.perfectAfter),
		potentialBefore: value("potential-before", empty.potentialBefore),
		potentialAfter: value("potential-after", empty.potentialAfter),
		rounding: value("rounding", empty.rounding),
		tolerance: value("tolerance", empty.tolerance),
		dunning: value("dunning", empty.dunning),
		skonto: value("skonto", empty.skonto),
		neighbor: value("neighbor", empty.neighbor),
	};
}

function settingsXml(fields: Fields): string {
	return `<Opt perfect-before="${fields.perfectBefore}" perfect-after="${fields.perfectAfter}" potential-before="${fields.potentialBefore}" potential-after="${fields.potentialAfter}" rounding="${fields.rounding}" tolerance="${fields.tolerance}" dunning="${fields.dunning}" skonto="${fields.skonto}" neighbor="${fields.neighbor}"/>`;
}

const MatchingSettings: React.FC = () => {
	const { tenantId, yearId } = useParams();
	const [fields, setFields] = useState<Fields>(empty);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState("");
	useWaitCursor(loading);

	useEffect(() => {
		if (!tenantId || !yearId) {
			return;
		}
		setLoading(true);
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/matching-settings`)
			.then((xml) => {
				setFields(readFields(xml));
				setMessage("");
			})
			.catch((error) => setMessage(reportFailure(error)))
			.finally(() => setLoading(false));
	}, [tenantId, yearId]);

	const set = (key: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) => {
		setFields((current) => ({ ...current, [key]: event.target.value }));
	};

	const save = (event: React.FormEvent) => {
		event.preventDefault();
		if (!tenantId || !yearId) {
			return;
		}
		setLoading(true);
		api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/matching-settings`, settingsXml(fields))
			.then((xml) => {
				setFields(readFields(xml));
				setMessage("Die Parameter sind für dieses Jahr gespeichert.");
			})
			.catch((error) => setMessage(reportFailure(error)))
			.finally(() => setLoading(false));
	};

	return (
		<form className="match-window" onSubmit={save}>
			<p>Diese Parameter gelten für die Einzelansicht und für den Stapel dieses Jahres.</p>
			<label>
				Perfektes Fenster, Tage davor
				<input value={fields.perfectBefore} onChange={set("perfectBefore")} />
			</label>
			<label>
				Perfektes Fenster, Tage danach
				<input value={fields.perfectAfter} onChange={set("perfectAfter")} />
			</label>
			<label>
				Potentielles Fenster, Tage davor
				<input value={fields.potentialBefore} onChange={set("potentialBefore")} />
			</label>
			<label>
				Potentielles Fenster, Tage danach
				<input value={fields.potentialAfter} onChange={set("potentialAfter")} />
			</label>
			<label>
				Rundung je Einzelbetrag
				<input value={fields.rounding} onChange={set("rounding")} />
			</label>
			<label>
				Toleranz der Summe, EUR
				<input value={fields.tolerance} onChange={set("tolerance")} />
			</label>
			<label>
				Akzeptable Mahngebühr, EUR
				<input value={fields.dunning} onChange={set("dunning")} />
			</label>
			<label>
				Skonto, Prozent des Postens
				<input value={fields.skonto} onChange={set("skonto")} />
			</label>
			<label>
				Tage ins Vorjahr und ins Folgejahr
				<input value={fields.neighbor} onChange={set("neighbor")} />
			</label>
			<button type="submit">Speichern</button>
			{message ? <p>{message}</p> : null}
		</form>
	);
};

export default MatchingSettings;
