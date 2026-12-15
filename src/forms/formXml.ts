/*
  Formular-Schemas als Bundle-Inhalt.
  Kein HTTP-Fetch nötig — funktioniert lokal und im Server-Build gleich.
*/

export const formXml: Record<string, string> = {
	Process: `<FormularSchema id="Process">
  <Group itemName="kopf" label="Vorgang">
    <Field xpath="@name" fieldType="string" label="Vorgang Name" minUsage="1" maxUsage="1" readonly="true" hint="Langname aus Datum, Art, Kreditor, Rechnungsnummer, Bestellnummer und Inhaltsangabe."/>
    <Field xpath="@date" fieldType="date" label="Datum" minUsage="1" maxUsage="1" hint="Das Datum muss in der aktuellen Periode liegen."/>
    <Field xpath="@binder" fieldType="string" wizardType="binder" label="Ablageordner" minUsage="1" maxUsage="1" hint="Logische Gruppierung, in der Regel der Buchungsmonat."/>
    <Field xpath="TotalAmount/@value" fieldType="decimal" label="Gesamtbetrag" minUsage="1" maxUsage="1" hint="Summe der Positionen, als negativer Betrag (bei STORNO positiv)."/>
    <Field xpath="Notes" fieldType="textarea" label="Besondere Hinweise" minUsage="0" maxUsage="1" hint="Besondere Hinweise zu diesem Vorgang."/>
  </Group>
</FormularSchema>
`,

	InvoiceIn: `<FormularSchema id="InvoiceIn" task="InvoiceInTask">
  <Group itemName="rechnung" label="Rechnung eing.">
    <Field xpath="@date" fieldType="date" label="Belegdatum" minUsage="1" maxUsage="1" hint="Monat und Jahr müssen zum Buchungsjahr passen."/>
    <Field xpath="@isStorno" fieldType="boolean" label="STORNO" minUsage="1" maxUsage="1"/>
    <Field xpath="Owner" fieldType="string" wizardType="kreditor" label="Halter (Kreditor)" minUsage="1" maxUsage="1" breakAfter="true" hint="Der Halter ist der Kreditor dieser Rechnung."/>
    <Field xpath="RefID" fieldType="string" label="Rechnungsnummer" minUsage="1" maxUsage="1" hint="In der Regel die Rechnungsnummer." emptyError="Wenn es keine Belegnummer gibt, einfach # eintragen"/>
    <Field xpath="TransactionID" fieldType="string" label="Bestellnummer" minUsage="0" maxUsage="1" hint="In der Regel die Bestellnummer."/>
    <Field xpath="Description" fieldType="textarea" label="Inhaltsangabe / Kurzbeschreibung" minUsage="1" maxUsage="1" breakAfter="true" hint="Kurze Darstellung, was in der Rechnung enthalten ist."/>
    <Field xpath="Notes" fieldType="textarea" label="Notizen" minUsage="0" maxUsage="1" hint="Besondere Hinweise."/>
  </Group>
</FormularSchema>
`,

	Account: `<FormularSchema id="Account">
  <Group itemName="id" label="ID">
    <Field xpath="@id" fieldType="string" label="ID" minUsage="1" maxUsage="1" readonly="true"/>
  </Group>
  <Group itemName="name" label="Kurzname">
    <Field xpath="Name" fieldType="string" label="Kurzname" minUsage="1" maxUsage="1"/>
  </Group>
  <Group itemName="owner" label="Inhaber / Eigentümer">
    <Field xpath="Company/Name" fieldType="string" label="Firmenname" minUsage="0" maxUsage="1"/>
    <Field xpath="Person/Vorname" fieldType="string" label="Vorname" minUsage="0" maxUsage="1"/>
    <Field xpath="Person/Nachname" fieldType="string" label="Nachname" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="contact" label="Kontaktdaten">
    <Field xpath="Contact/Vorname" fieldType="string" label="Vorname" minUsage="0" maxUsage="1"/>
    <Field xpath="Contact/Nachname" fieldType="string" label="Nachname" minUsage="0" maxUsage="1"/>
    <Field xpath="Contact/Email" fieldType="string" label="E-Mail" minUsage="0" maxUsage="1"/>
    <Field xpath="Contact/Website" fieldType="string" label="Webseite" minUsage="0" maxUsage="1"/>
    <Field xpath="Contact/Telefon" fieldType="string" label="Telefon" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="service" label="Leistung / Service">
    <Field xpath="Service" fieldType="string" label="Leistung / Service" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="customer" label="Kundennummer">
    <Field xpath="CustomerID" fieldType="string" label="Kundennummer" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="notes" label="Notizen">
    <Field xpath="Notes" fieldType="textarea" label="Notizen" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="kto" label="Konto Nr.">
    <Field xpath="@kto" fieldType="string" label="Kontonummer" minUsage="1" maxUsage="1" hint="Nummer dieses Jahres. Die Spannen im Kontenbuch bleiben davon unberührt."/>
  </Group>
  <Group itemName="Number" label="Kontonummern im Buch" addLabel="Nummer hinzufügen" minUsage="0" maxUsage="20">
    <Field xpath="@kto" fieldType="string" label="Kontonummer" minUsage="1" maxUsage="1"/>
    <Field xpath="@valid-from" fieldType="date" label="Gültig ab" minUsage="1" maxUsage="1"/>
    <Field xpath="@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="type" label="Konto Art">
    <Field xpath="@type" fieldType="select" label="Buchungsart" minUsage="1" maxUsage="1">
      <Option value="ledger_account" label="Personenkonto"/>
      <Option value="nominal_account" label="Sachkonto"/>
      <Option value="bank_account" label="Bankkonto"/>
      <Option value="info" label="Infokonto"/>
    </Field>
  </Group>
  <Group itemName="classes" label="Konto Klassen">
    <Field xpath="@classes" fieldType="select" label="Bilanzart" minUsage="1" maxUsage="1">
      <Option value="creditor" label="Kreditor"/>
      <Option value="debitor" label="Debitor"/>
      <Option value="expenses" label="Aufwands-Konto"/>
      <Option value="revenues" label="Ertrags-Konto"/>
      <Option value="assets" label="Aktiva-Konto"/>
      <Option value="liabilities" label="Passiva-Konto"/>
      <Option value="bank" label="Bank"/>
      <Option value="self" label="Die eigene Firma"/>
    </Field>
  </Group>
  <Group itemName="ProcessTemplate" label="Buchungsvorlagen" addLabel="Vorlage hinzufügen" minUsage="0" maxUsage="50">
    <Field xpath="@valid-from" fieldType="date" label="Gültig ab" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
    <Field xpath="Other/@kto" fieldType="string" wizardType="nominal" label="Gegenkonto" minUsage="0" maxUsage="1"/>
    <Field xpath="RefID" fieldType="string" label="Belegnummer" minUsage="0" maxUsage="1"/>
    <Field xpath="TransactionID" fieldType="string" label="Vorgangsnummer" minUsage="0" maxUsage="1"/>
    <Field xpath="TotalAmount/@value" fieldType="decimal" label="Gesamtbetrag" minUsage="0" maxUsage="1"/>
    <Field xpath="TotalAmount/@unit" fieldType="select" label="Währung" minUsage="0" maxUsage="1">
      <Option value="EUR" label="EUR"/>
      <Option value="CHF" label="CHF"/>
      <Option value="USD" label="USD"/>
    </Field>
    <Field xpath="Tax/@region" fieldType="select" label="Steuergebiet" minUsage="0" maxUsage="1">
      <Option value="inland" label="Inlandsgeschäft"/>
      <Option value="EU" label="EU-Geschäft"/>
      <Option value="international" label="International"/>
    </Field>
    <Field xpath="Tax/@key" fieldType="select" label="Steuer" minUsage="0" maxUsage="1">
      <Option value="L+U-0" label="Inland · unbekannt"/>
      <Option value="L+X-0" label="Inland · Gemischt"/>
      <Option value="L-0" label="Inland · Steuerfrei"/>
      <Option value="L-19" label="Inland · Vorst. 19%"/>
      <Option value="L-7" label="Inland · Vorst. 7%"/>
      <Option value="EU+U-0" label="EU · unbekannt"/>
      <Option value="EU+X-0" label="EU · Gemischt"/>
      <Option value="EU-0" label="EU · Steuerfrei"/>
      <Option value="EU-19" label="EU · I.g.E. 19%"/>
      <Option value="EU-7" label="EU · I.g.E. 7%"/>
      <Option value="EU+RC-19" label="EU · Reverse Charge 19%"/>
      <Option value="EU+RC-7" label="EU · Reverse Charge 7%"/>
      <Option value="I-0" label="International · Steuerfrei"/>
    </Field>
    <Field xpath="Tax/@type" fieldType="select" label="Steuerart" minUsage="0" maxUsage="1">
      <Option value="" label=""/>
      <Option value="GOODS" label="Warenlieferung"/>
      <Option value="SERVICE" label="Dienstleistung"/>
      <Option value="VIRTUAL" label="Virtuelle Güter"/>
    </Field>
    <Field xpath="Description" fieldType="string" label="Beleg Inhalt" minUsage="0" maxUsage="1"/>
    <Field xpath="Notes" fieldType="textarea" label="Notizen" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="BankAccount" label="Bankverbindung(en)" addLabel="Bankverbindung hinzufügen" minUsage="0" maxUsage="20">
    <Field xpath="@name" fieldType="string" label="Begünstigter / Auftraggeber" minUsage="0" maxUsage="1"/>
    <Field xpath="@iban" fieldType="string" label="IBAN" minUsage="1" maxUsage="1"/>
    <Field xpath="@bic" fieldType="string" label="BIC" minUsage="0" maxUsage="1"/>
    <Field xpath="@usage" fieldType="string" label="Verwendungszweck" minUsage="0" maxUsage="1"/>
    <Field xpath="@customerRef" fieldType="string" label="Kundenreferenz" minUsage="0" maxUsage="1"/>
    <Field xpath="@mandateRef" fieldType="string" label="Mandatsreferenz" minUsage="0" maxUsage="1"/>
    <Field xpath="@creditorId" fieldType="string" label="Gläubiger-ID" minUsage="0" maxUsage="1"/>
    <Field xpath="@notes" fieldType="string" label="Notizen" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-from" fieldType="date" label="Gültig ab" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="PeriodicPayment" label="Zahlungsintervalle / Dauerbezug" addLabel="Zahlungsintervall hinzufügen" minUsage="0" maxUsage="30">
    <Field xpath="Name" fieldType="string" label="Bezeichnung" minUsage="1" maxUsage="1" hint="Kurzname der Erwartungsregel (kein Dauerauftrag bei der Bank), z. B. Miete oder Gehalt."/>
    <Field xpath="Period/@interval" fieldType="select" label="Intervall" minUsage="1" maxUsage="1" hint="Turnus, in dem eine Bankposition erwartet wird.">
      <Option value="weekly" label="wöchentlich"/>
      <Option value="biweekly" label="zweiwöchentlich"/>
      <Option value="monthly" label="monatlich"/>
      <Option value="quarterly" label="vierteljährlich"/>
      <Option value="semiannual" label="halbjährlich"/>
      <Option value="annually" label="jährlich"/>
      <Option value="yearly" label="jährlich (yearly)"/>
    </Field>
    <Field xpath="Period/@min" fieldType="string" label="Anzahl min." minUsage="0" maxUsage="1" hint="Mindestanzahl Zahlungen pro Intervall."/>
    <Field xpath="Period/@max" fieldType="string" label="Anzahl max." minUsage="0" maxUsage="1" hint="Höchstanzahl Zahlungen pro Intervall."/>
    <Field xpath="Period/@amount-min" fieldType="decimal" label="Mindestbetrag" minUsage="0" maxUsage="1" hint="Untergrenze des Betrags. Leer lässt die Untergrenze offen."/>
    <Field xpath="Period/@amount-max" fieldType="decimal" label="Höchstbetrag" minUsage="0" maxUsage="1" hint="Obergrenze des Betrags. Leer lässt die Obergrenze offen."/>
    <Field xpath="Period/@valid-from" fieldType="date" label="Gültig ab" minUsage="0" maxUsage="1"/>
    <Field xpath="Period/@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
    <Field xpath="DocumentTemplate/Description" fieldType="string" label="Beleg Inhalt (Vorlage)" minUsage="0" maxUsage="1" hint="Vorlagentext für die automatische Verbuchung." breakAfter="true"/>
    <Field xpath="DocumentTemplate/Other/@kto" fieldType="string" label="Gegenkonto (Vorlage)" minUsage="0" maxUsage="1" hint="Personenkonto für die Auto-Buchung."/>
    <Field xpath="DocumentTemplate/Tax/@key" fieldType="string" label="Steuerschlüssel (Vorlage)" minUsage="0" maxUsage="1" hint="z. B. L-19 oder V-0."/>
    <Group itemName="PaymentRule" label="Regelset (Verwendungszweck)" addLabel="Regel/Bedingung hinzufügen" minUsage="0" maxUsage="50">
      <Field xpath="@type" fieldType="select" label="Regeltyp" minUsage="1" maxUsage="1" hint="Textsuche oder RegEx müssen im Verwendungszweck enthalten sein bzw. matchen.">
        <Option value="SEPA_PAYMENT-DETAILS_ASCII" label="SEPA Zahlungsdetails - Textsuche"/>
        <Option value="SEPA_PAYMENT-DETAILS_REGEX" label="SEPA Zahlungsdetails - RegEx-Suche"/>
        <Option value="SEPA_CREDIT-TRANSFER_IBAN" label="SEPA Überweisung - IBAN"/>
        <Option value="SEPA_DIRECT-DEBIT_IBAN" label="SEPA Einzugsverfahren - IBAN"/>
        <Option value="SEPA_DIRECT-DEBIT_CREDITOR-ID" label="SEPA Einzugsverfahren - Gläubiger ID"/>
        <Option value="PAYER_BANK-ACCOUNT_CONCERNED" label="Eigenes Bankkonto (Zahlung von)"/>
      </Field>
      <Field xpath="@use" fieldType="select" label="Bedingung" minUsage="0" maxUsage="1" hint="Pflicht: muss immer zutreffen. Wahl: von mehreren Wahlregeln genügt eine, solange es keine Pflichtregel gibt.">
        <Option value="required" label="Pflicht"/>
        <Option value="optional" label="Wahl"/>
      </Field>
      <Field xpath="." fieldType="textarea" label="Wert / Suche Verwendungszweck" minUsage="0" maxUsage="1" hint="Bei Text/RegEx: Muster für den Verwendungszweck. Bei IBAN/Konto: der entsprechende Wert."/>
    </Group>
  </Group>
  <Group itemName="Hint" label="Feldhinweise" addLabel="Feldhinweis hinzufügen" minUsage="0" maxUsage="50">
    <Field xpath="@field" fieldType="select" label="Typ" minUsage="1" maxUsage="1" hint="Document-Intelligence-Feld oder party.self zur Konto-Erkennung. Text ODER Regex setzen.">
      <Option value="party.self" label="Partei selbst (Namensvariante)"/>
      <Option value="invoice.customer.id" label="unsere Kundennummer beim Lieferanten"/>
      <Option value="invoice.id" label="Rechnungsnummer"/>
      <Option value="invoice.date" label="Rechnungsdatum"/>
      <Option value="invoice.date.service" label="Leistungsdatum"/>
      <Option value="invoice.date.due" label="Fälligkeit"/>
      <Option value="invoice.amount.payable" label="Zahlbetrag"/>
      <Option value="invoice.amount.brutto" label="Brutto"/>
      <Option value="invoice.amount.netto" label="Netto"/>
      <Option value="invoice.amount.skonto" label="Skontobetrag"/>
      <Option value="invoice.amount.discount" label="Rabatt"/>
      <Option value="invoice.amount.dunning" label="Mahngebühr"/>
      <Option value="invoice.skonto.rate" label="Skontosatz"/>
      <Option value="invoice.skonto.until" label="Skontofrist"/>
      <Option value="invoice.tax.rate" label="MwSt-Satz"/>
      <Option value="sender.name" label="Absender Name"/>
      <Option value="sender.vat" label="USt-IdNr."/>
      <Option value="sender.iban" label="IBAN"/>
      <Option value="sender.bic" label="BIC"/>
    </Field>
    <Field xpath="@label" fieldType="string" label="Text" minUsage="0" maxUsage="1" hint="Referenztext auf dem Beleg (oder leer, wenn Regex gesetzt). Mehrere party.self-Zeilen = Namensvarianten."/>
    <Field xpath="@pattern" fieldType="string" label="Regex" minUsage="0" maxUsage="1" hint="Regex statt Text. Entweder Text oder Regex."/>
    <Field xpath="@region" fieldType="select" label="Bereich" minUsage="0" maxUsage="1" hint="Optionaler Bereich auf dem Beleg.">
      <Option value="" label=""/>
      <Option value="invoice.header" label="Rechnungskopf"/>
      <Option value="invoice.amounts" label="Summen"/>
      <Option value="article.lines" label="Positionen"/>
      <Option value="sender.payment" label="Zahlung"/>
      <Option value="near:invoice.id" label="neben Rechnungsnummer"/>
    </Field>
  </Group>
</FormularSchema>
`,

	Contact: `<FormularSchema id="Contact">
  <Group itemName="stamm" label="Kontakt">
    <Field xpath="Name" fieldType="string" label="Bezeichner" minUsage="1" maxUsage="1"/>
    <Field xpath="" fieldType="party" label="Art" minUsage="0" maxUsage="1">
      <Option value="company" label="Firma"/>
      <Option value="person" label="Person"/>
    </Field>
    <Field xpath="Company/Name" fieldType="string" label="Firmenname" minUsage="0" maxUsage="1" when="company"/>
    <Field xpath="Person/Vorname" fieldType="string" label="Vorname" minUsage="0" maxUsage="1" when="person"/>
    <Field xpath="Person/Nachname" fieldType="string" label="Name" minUsage="0" maxUsage="1" when="person"/>
    <Field xpath="Alias" fieldType="string" label="Alternativer Name" minUsage="0" maxUsage="1" hint="Weiterer Suchname, z. B. Marke oder Kurzform. Geht in die Ähnlichkeitssuche ein."/>
    <Field xpath="Notes" fieldType="textarea" label="Notizen" minUsage="0" maxUsage="1" note="true"/>
    <Field xpath="@valid-from" fieldType="date" label="Gültig von" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="leistung" label="Leistung / Kunde">
    <Field xpath="Service" fieldType="string" label="Leistung / Service" minUsage="0" maxUsage="1"/>
    <Field xpath="CustomerID" fieldType="string" label="Kundennummer" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="contact" label="Kontakte" addLabel="Kontakt hinzufügen" minUsage="0" maxUsage="30">
    <Field xpath="@type" fieldType="select" label="Art" minUsage="1" maxUsage="1">
      <Option value="email" label="E-Mail"/>
      <Option value="phone" label="Telefon"/>
      <Option value="website" label="Webseite"/>
      <Option value="address" label="Adresse"/>
      <Option value="person" label="Ansprechpartner"/>
    </Field>
    <Field xpath="." fieldType="string" label="E-Mail" minUsage="0" maxUsage="1" when="@type=email"/>
    <Field xpath="." fieldType="string" label="Telefon" minUsage="0" maxUsage="1" when="@type=phone"/>
    <Field xpath="." fieldType="string" label="Webseite" minUsage="0" maxUsage="1" when="@type=website"/>
    <Field xpath="Vorname" fieldType="string" label="Vorname" minUsage="0" maxUsage="1" when="@type=person"/>
    <Field xpath="Nachname" fieldType="string" label="Name" minUsage="0" maxUsage="1" when="@type=person"/>
    <Field xpath="Strasse" fieldType="string" label="Straße" minUsage="0" maxUsage="1" when="@type=address"/>
    <Field xpath="PLZ" fieldType="string" label="PLZ" minUsage="0" maxUsage="1" when="@type=address"/>
    <Field xpath="Ort" fieldType="string" label="Ort" minUsage="0" maxUsage="1" when="@type=address"/>
    <Field xpath="Land" fieldType="string" label="Land" minUsage="0" maxUsage="1" when="@type=address"/>
  </Group>
  <Group itemName="BankAccount" label="Bankverbindungen" addLabel="Bankverbindung hinzufügen" minUsage="0" maxUsage="20">
    <Field xpath="@name" fieldType="string" label="Begünstigter / Auftraggeber" minUsage="0" maxUsage="1"/>
    <Field xpath="@iban" fieldType="string" label="IBAN" minUsage="1" maxUsage="1"/>
    <Field xpath="@bic" fieldType="string" label="BIC" minUsage="0" maxUsage="1"/>
    <Field xpath="@usage" fieldType="string" label="Verwendungszweck" minUsage="0" maxUsage="1"/>
    <Field xpath="@customerRef" fieldType="string" label="Kundenreferenz" minUsage="0" maxUsage="1"/>
    <Field xpath="@mandateRef" fieldType="string" label="Mandatsreferenz" minUsage="0" maxUsage="1"/>
    <Field xpath="@creditorId" fieldType="string" label="Gläubiger-ID" minUsage="0" maxUsage="1"/>
    <Field xpath="@notes" fieldType="string" label="Notizen" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-from" fieldType="date" label="Gültig ab" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
  </Group>
  <Group itemName="PeriodicPayment" label="Zahlungsintervalle / Dauerbezug" addLabel="Zahlungsintervall hinzufügen" minUsage="0" maxUsage="30">
    <Field xpath="Name" fieldType="string" label="Bezeichnung" minUsage="1" maxUsage="1" hint="Erwartungsregel am Kontakt, kein Dauerauftrag bei der Bank."/>
    <Field xpath="Period/@interval" fieldType="select" label="Intervall" minUsage="1" maxUsage="1">
      <Option value="weekly" label="wöchentlich"/>
      <Option value="biweekly" label="zweiwöchentlich"/>
      <Option value="monthly" label="monatlich"/>
      <Option value="quarterly" label="vierteljährlich"/>
      <Option value="semiannual" label="halbjährlich"/>
      <Option value="annually" label="jährlich"/>
      <Option value="yearly" label="jährlich (yearly)"/>
    </Field>
    <Field xpath="Period/@min" fieldType="string" label="Anzahl min." minUsage="0" maxUsage="1"/>
    <Field xpath="Period/@max" fieldType="string" label="Anzahl max." minUsage="0" maxUsage="1"/>
    <Field xpath="Period/@amount-min" fieldType="decimal" label="Mindestbetrag" minUsage="0" maxUsage="1"/>
    <Field xpath="Period/@amount-max" fieldType="decimal" label="Höchstbetrag" minUsage="0" maxUsage="1"/>
    <Field xpath="Period/@valid-from" fieldType="date" label="Gültig ab" minUsage="0" maxUsage="1"/>
    <Field xpath="Period/@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
    <Field xpath="DocumentTemplate/Description" fieldType="string" label="Beleg Inhalt (Vorlage)" minUsage="0" maxUsage="1"/>
    <Field xpath="DocumentTemplate/Other/@kto" fieldType="string" label="Gegenkonto (Vorlage)" minUsage="0" maxUsage="1"/>
    <Field xpath="DocumentTemplate/Tax/@key" fieldType="string" label="Steuerschlüssel (Vorlage)" minUsage="0" maxUsage="1"/>
    <Group itemName="PaymentRule" label="Regelset (Verwendungszweck)" addLabel="Regel/Bedingung hinzufügen" minUsage="0" maxUsage="50">
      <Field xpath="@type" fieldType="select" label="Regeltyp" minUsage="1" maxUsage="1">
        <Option value="SEPA_PAYMENT-DETAILS_ASCII" label="SEPA Zahlungsdetails - Textsuche"/>
        <Option value="SEPA_PAYMENT-DETAILS_REGEX" label="SEPA Zahlungsdetails - RegEx-Suche"/>
        <Option value="SEPA_CREDIT-TRANSFER_IBAN" label="SEPA Überweisung - IBAN"/>
        <Option value="SEPA_DIRECT-DEBIT_IBAN" label="SEPA Einzugsverfahren - IBAN"/>
        <Option value="SEPA_DIRECT-DEBIT_CREDITOR-ID" label="SEPA Einzugsverfahren - Gläubiger ID"/>
        <Option value="PAYER_BANK-ACCOUNT_CONCERNED" label="Eigenes Bankkonto (Zahlung von)"/>
      </Field>
      <Field xpath="@use" fieldType="select" label="Bedingung" minUsage="0" maxUsage="1">
        <Option value="required" label="Pflicht"/>
        <Option value="optional" label="Wahl"/>
      </Field>
      <Field xpath="." fieldType="textarea" label="Wert / Suche Verwendungszweck" minUsage="0" maxUsage="1"/>
    </Group>
  </Group>
  <Group itemName="ProcessTemplate" label="Buchungsvorlagen" addLabel="Vorlage hinzufügen" minUsage="0" maxUsage="50">
    <Field xpath="@valid-from" fieldType="date" label="Gültig ab" minUsage="0" maxUsage="1"/>
    <Field xpath="@valid-till" fieldType="date" label="Gültig bis" minUsage="0" maxUsage="1"/>
    <Field xpath="Other/@kto" fieldType="string" wizardType="nominal" label="Gegenkonto" minUsage="0" maxUsage="1"/>
    <Field xpath="RefID" fieldType="string" label="Belegnummer" minUsage="0" maxUsage="1"/>
    <Field xpath="TransactionID" fieldType="string" label="Vorgangsnummer" minUsage="0" maxUsage="1"/>
    <Field xpath="TotalAmount/@value" fieldType="decimal" label="Gesamtbetrag" minUsage="0" maxUsage="1"/>
    <Field xpath="TotalAmount/@unit" fieldType="select" label="Währung" minUsage="0" maxUsage="1">
      <Option value="EUR" label="EUR"/>
      <Option value="CHF" label="CHF"/>
      <Option value="USD" label="USD"/>
    </Field>
    <Field xpath="Tax/@region" fieldType="select" label="Steuergebiet" minUsage="0" maxUsage="1">
      <Option value="inland" label="Inlandsgeschäft"/>
      <Option value="EU" label="EU-Geschäft"/>
      <Option value="international" label="International"/>
    </Field>
    <Field xpath="Tax/@key" fieldType="select" label="Steuer" minUsage="0" maxUsage="1">
      <Option value="L+U-0" label="Inland · unbekannt"/>
      <Option value="L+X-0" label="Inland · Gemischt"/>
      <Option value="L-0" label="Inland · Steuerfrei"/>
      <Option value="L-19" label="Inland · Vorst. 19%"/>
      <Option value="L-7" label="Inland · Vorst. 7%"/>
      <Option value="EU+U-0" label="EU · unbekannt"/>
      <Option value="EU+X-0" label="EU · Gemischt"/>
      <Option value="EU-0" label="EU · Steuerfrei"/>
      <Option value="EU-19" label="EU · I.g.E. 19%"/>
      <Option value="EU-7" label="EU · I.g.E. 7%"/>
      <Option value="EU+RC-19" label="EU · Reverse Charge 19%"/>
      <Option value="EU+RC-7" label="EU · Reverse Charge 7%"/>
      <Option value="I-0" label="International · Steuerfrei"/>
    </Field>
    <Field xpath="Tax/@type" fieldType="select" label="Steuerart" minUsage="0" maxUsage="1">
      <Option value="" label=""/>
      <Option value="GOODS" label="Warenlieferung"/>
      <Option value="SERVICE" label="Dienstleistung"/>
      <Option value="VIRTUAL" label="Virtuelle Güter"/>
    </Field>
    <Field xpath="Description" fieldType="string" label="Beleg Inhalt" minUsage="0" maxUsage="1"/>
    <Field xpath="Notes" fieldType="textarea" label="Notizen" minUsage="0" maxUsage="1"/>
  </Group>
</FormularSchema>
`,
};
