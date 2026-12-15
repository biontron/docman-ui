import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../../lib/api";
import { clearBinderDocuments } from "../../lib/binderDocuments";
import { linkMatchGroup, rejectMatchGroup } from "../../lib/linkPayment";
import { MatchCheck, MatchGroup, MatchPayment, MatchSuggestions, matchGroupKey, readCheck, readSuggestions, xmlError } from "../../lib/suggestions";
import { reportError, reportFailure } from "../../lib/statusMessage";
import SuggestionTable from "../../Components/Bank/SuggestionTable";
import { MovementCard, MovementFocus, readMovement, useWaitCursor } from "../../Components/Bank/MatchFocus";

const empty: MatchSuggestions = { daysBefore: "14", daysAfter: "21", cluster: "0", next: "", remaining: "0", groups: [] };

const AssignPayment: React.FC = () => {
	const { lang, tenantId, yearId, bankId, accountingId } = useParams();
	const navigate = useNavigate();
	const [data, setData] = useState<MatchSuggestions>(empty);
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState("");
	const [movement, setMovement] = useState<MovementCard | null>(null);
	const [suggestionsLoading, setSuggestionsLoading] = useState(true);
	const [cardLoading, setCardLoading] = useState(true);
	const [check, setCheck] = useState<MatchCheck | null>(null);
	const [partial, setPartial] = useState(false);
	const [selection, setSelection] = useState<string[]>([]);
	useWaitCursor(suggestionsLoading || cardLoading);

	const load = () => {
		if (!tenantId || !yearId || !bankId || !accountingId) {
			return;
		}
		setSuggestionsLoading(true);
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bankId)}/accountings/${encodeURIComponent(accountingId)}/suggestions`)
			.then((xml) => {
				setData(readSuggestions(xml));
				setMessage("");
			})
			.catch((error) => setMessage(reportFailure(error)))
			.finally(() => setSuggestionsLoading(false));
	};

	useEffect(() => {
		load();
	}, [tenantId, yearId, bankId, accountingId]);

	useEffect(() => {
		if (!tenantId || !yearId || !bankId || !accountingId) {
			return;
		}
		setCardLoading(true);
		api.getText(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bankId)}/accountings`)
			.then((xml) => setMovement(readMovement(xml, accountingId)))
			.catch(() => setMovement(null))
			.finally(() => setCardLoading(false));
	}, [tenantId, yearId, bankId, accountingId]);

	const apply = async (payment: MatchPayment, busyId = payment.id) => {
		if (!tenantId || !yearId) {
			return;
		}
		setBusy(busyId);
		setMessage("");
		try {
			const xml = await api.postRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(payment.bank)}/accountings/${encodeURIComponent(payment.id)}/suggestions`,
				"<apply/>",
			);
			const errors = Array.from(new DOMParser().parseFromString(xml, "application/xml").getElementsByTagName("Applied"))
				.map((node) => node.getAttribute("error"))
				.filter((text): text is string => Boolean(text));
			clearBinderDocuments();
			if (errors.length > 0) {
				const text = errors.join(" ");
				reportError(text);
				setMessage(text);
			} else {
				setMessage("Die sichere Zuordnung ist gespeichert.");
			}
			load();
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy("");
		}
	};

	const commit = async (group: MatchGroup) => {
		if (!tenantId || !yearId) {
			return;
		}
		const payment = group.payments[0];
		if (group.auto && payment) {
			await apply(payment, matchGroupKey(group));
			return;
		}
		setBusy(matchGroupKey(group));
		setMessage("");
		try {
			const paymentId = group.payments[0]?.id || "";
			const bank = group.payments[0]?.bank || "";
			const ids = selection.length > 0 ? selection : group.posten.map((post) => post.id);
			const body = `<check payment="${paymentId}" partial="${partial ? "true" : "false"}">${ids.map((id) => `<Posten id="${id}"/>`).join("")}</check>`;
			const result = ids.length > 0
				? await api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(bank)}/accountings/${encodeURIComponent(paymentId)}/match-commit`, body)
				: "";
			const failure = xmlError(result);
			if (failure) {
				throw new Error(failure);
			}
			if (ids.length === 0) {
				await linkMatchGroup(tenantId, yearId, group.processes, group.payments);
			}
			const one = group.processes.length === 1 && group.payments.length === 1;
			setMessage(one ? "Die Zahlung ist mit dem Vorgang verknüpft." : "Die Gruppe ist verknüpft.");
			load();
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy("");
		}
	};

	const invite = async (group: MatchGroup, task: string) => {
		const item = group.invites.find((entry) => entry.task === task);
		const payment = group.payments[0];
		if (!tenantId || !yearId || !item || !payment || item.blocked) {
			return;
		}
		setBusy(matchGroupKey(group));
		setMessage("");
		try {
			const body = `<Invite task="${item.task}" storno="${item.storno ? "true" : "false"}" amount="${item.amount}" process="${item.process}" source="${item.source}" payment="${payment.id}" bank="${payment.bank}" text="${payment.purpose.replace(/[<&>]/g, "")}"/>`;
			const result = await api.postRawXml(
				`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(payment.bank)}/accountings/${encodeURIComponent(payment.id)}/match-invite`,
				body,
			);
			const failure = xmlError(result);
			if (failure) {
				throw new Error(failure);
			}
			setMessage(item.task === "CommodityTask" ? "Die Gutschrift ist angelegt." : "Der Task ist angelegt.");
			load();
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy("");
		}
	};

	const reject = async (group: MatchGroup) => {
		if (!tenantId || !yearId) {
			return;
		}
		setBusy(matchGroupKey(group));
		setMessage("");
		try {
			await rejectMatchGroup(tenantId, yearId, group.processes, group.payments);
			setMessage("Der Vorschlag ist abgelehnt und erscheint nicht wieder.");
			load();
		} catch (error) {
			setMessage(reportFailure(error));
		} finally {
			setBusy("");
		}
	};

	const pattern = async (owner: string) => {
		if (!tenantId || !yearId) {
			return;
		}
		const lang = window.location.pathname.split("/")[1] || "de";
		window.location.assign(`/${lang}/${tenantId}/${yearId}/contacts/proposals?kto=${encodeURIComponent(owner)}`);
	};

	const onCheck = (ids: string[], part: boolean) => {
		setSelection(ids);
		const payment = data.groups[0]?.payments[0];
		if (!tenantId || !yearId || !payment) {
			setCheck(null);
			return;
		}
		const body = `<check payment="${payment.id}" partial="${part ? "true" : "false"}">${ids.map((id) => `<Posten id="${id}"/>`).join("")}</check>`;
		api.postRawXml(`/xml/tenants/${tenantId}/years/${yearId}/banks/${encodeURIComponent(payment.bank)}/accountings/${encodeURIComponent(payment.id)}/match-check`, body)
			.then((xml) => setCheck(readCheck(xml)))
			.catch(() => setCheck(null));
	};

	const skip = () => {
		if (lang && tenantId && yearId && bankId && data.next) {
			navigate(`/${lang}/${tenantId}/${yearId}/banks/${bankId}/assign/${data.next}`);
		}
	};

	if (!lang || !tenantId || !yearId) {
		return null;
	}
	const twin = data.groups.map((group) => group.payments[0]).find((payment) => payment && payment.id !== accountingId);
	return (
		<div>
			<h2>Vorlage</h2>
			{movement ? <MovementFocus card={movement} twinHref={twin ? `/${lang}/${tenantId}/${yearId}/banks/${twin.bank}/assign/${twin.id}` : undefined} twinText={twin ? `${twin.date} ${twin.amount} ${twin.recipient}` : undefined} /> : null}
			{data.next ? <p><button type="button" onClick={skip}>Nächste offene Bewegung ({data.remaining} offen)</button></p> : null}
			{message ? <p>{message}</p> : null}
			<SuggestionTable
				lang={lang}
				tenantId={tenantId}
				yearId={yearId}
				groups={data.groups}
				loading={suggestionsLoading}
				busy={busy}
				check={check}
				partial={partial}
				onCommit={(group) => { void commit(group); }}
				onInvite={(group, task) => { void invite(group, task); }}
				onPattern={(owner) => { void pattern(owner); }}
				onReject={(group) => { void reject(group); }}
				onCheck={onCheck}
				onPartial={setPartial}
				onSkip={skip}
			/>
		</div>
	);
};

export default AssignPayment;
