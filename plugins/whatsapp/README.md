# WhatsApp

Mitarbeiter schreiben einem KI-Mitarbeiter per WhatsApp, die Antwort kommt automatisch zurück. Text, Sprachnachrichten, Bilder und PDF. Mit dem Werkzeug **Whatsapp Send** kann ein KI-Mitarbeiter eingetragenen Personen auch von sich aus schreiben. Das Plugin nutzt die WhatsApp Cloud API mit eurer eigenen Meta-App.

**Aufwand:** etwa 30 Minuten (Meta-App, Nummer, Webhook).

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 6 (Kern-Workflow *Plugin Ingress*), Rolle Administrator.
- Öffentlich erreichbare n8n-Adresse mit https.
- Meta-Unternehmensportfolio und eine Telefonnummer für WhatsApp Business. Die Nummer darf nicht gleichzeitig in der normalen WhatsApp-App genutzt werden. Für den Anfang reicht die kostenlose Testnummer von Meta.
- Der KI-Mitarbeiter läuft auf der gemeinsamen Runtime (alle im Portal angelegten).
- Für Sprachnachrichten: OpenAI unter *System Setup → KI-Anbieter* (Systemmodell Transkription).

**Eine Nummer gehört zu genau einem KI-Mitarbeiter.** Weitere KI-Mitarbeiter brauchen weitere Nummern im selben WhatsApp-Business-Konto.

## Schritt 1 · Meta-App anlegen
1. [Meta-Apps](https://developers.facebook.com/apps/) → *App erstellen* → Anwendungsfall *Über WhatsApp mit Kunden verbinden*. Der App-Name darf nicht „WhatsApp“ enthalten.
2. In der App: *App-Einstellungen → Allgemeines* → **App-Geheimcode** anzeigen und kopieren.
3. *Anwendungsfälle → Auf WhatsApp verbinden → Anpassen → Schritt 1: Ausprobieren*: **ID des WhatsApp-Business-Kontos** kopieren. Meta nennt sie inzwischen auch „ID des Messaging-Kontos“. Mit der Testnummer hier auch die eigenen Handynummern als Empfänger eintragen.
4. **Zugangstoken:** in den Unternehmenseinstellungen einen Systemnutzer anlegen, ihm die App und das WhatsApp-Konto zuweisen und ein Token ohne Ablauf mit `whatsapp_business_messaging` und `whatsapp_business_management` erzeugen. Das Token der Seite *Ausprobieren* läuft nach kurzer Zeit ab und taugt nur für einen ersten Versuch.
5. **Eigene Nummer** (mit der Testnummer überspringen): im [WhatsApp Manager](https://business.facebook.com/wa/manage/phone-numbers/) hinzufügen und per SMS oder Anruf bestätigen. Freigeschaltet wird sie danach auf der Plugin-Seite, siehe Schritt 2.

## Schritt 2 · Plugin installieren und verbinden
*Einstellungen → Plugins → Verfügbar → WhatsApp → Installieren*, Zugriffe bestätigen, dann *Installiert → Setup*. Konto-ID, Zugangstoken und App-Geheimcode eintragen, **Verbinden**. Das Plugin speichert beide Geheimnisse in eigenen n8n-Zugängen, verbindet das Konto mit der App und zeigt die Nummern an.

Metas Testnummer registriert Meta normalerweise selbst. Steht eine Nummer trotzdem auf „Nicht registriert“, erscheint das Formular **Nummer bei Meta registrieren**: sechsstellige PIN eintragen und registrieren. Hat die Nummer schon eine PIN, genau diese verwenden, sonst eine neue wählen und sicher notieren. Meta erlaubt zehn Versuche in 72 Stunden.

## Schritt 3 · Webhook bei Meta eintragen
In der Meta-App *Anwendungsfälle → Auf WhatsApp verbinden → Anpassen → Schritt 2: Produktionseinrichtung*: **Callback-URL** und **Verifizierungstoken** von der Plugin-Seite einfügen, *Bestätigen und speichern*, danach das Feld **messages** abonnieren.

- Eine Meta-App hat genau eine Webhook-Adresse. Läuft die App schon mit einem anderen System, ersetzt dieser Schritt dessen Eintrag.
- Echte Nachrichten stellt Meta erst zu, wenn die App **veröffentlicht** ist: im Meta-Dashboard links *Veröffentlichen*. Meta verlangt dafür die Adresse einer Datenschutzerklärung unter *App-Einstellungen → Allgemeines*. Vorher kommen nur Testereignisse aus dem Meta-Dashboard an.

## Schritt 4 · KI-Mitarbeiter und Absender
1. Personalakte des KI-Mitarbeiters → *Fähigkeiten → Auslöser → Auslöser hinzufügen → WhatsApp-Nachrichten*; als Kennung beim Anbieter die **Telefonnummer-ID** aus der Nummernliste der Plugin-Seite.
2. *System Setup → E-Mail → Whitelist*: Handynummer jedes erlaubten Absenders, zum Beispiel `+4917012345678`, Art *Intern*, Verwendung *Absender*. Die Whitelist ist ab E-Mail-Modus 2 sichtbar (Standard).

Jetzt der Nummer schreiben. Die Plugin-Seite zeigt je Nummer, wann die letzte Nachricht kam und was daraus wurde.

## Was passiert mit einer Nachricht
1. Das Plugin prüft die Signatur von Meta. Anfragen ohne gültige Signatur verwirft es still.
2. Der Kern prüft Absender, Duplikate und Mengenbremse und startet den zugeordneten KI-Mitarbeiter. Sprachnachrichten, Bilder und PDF lädt das Plugin erst, wenn der Absender freigegeben ist. Unbekannte Absender bekommen keine Antwort; der Versuch steht im Eingangsprotokoll.
3. Die Antwort geht an den Absender. Überschriften, Fettschrift und Tabellen werden ins WhatsApp-Format übertragen; lange Antworten kommen in bis zu vier Nachrichten.

Startet n8n neu, während der KI-Mitarbeiter arbeitet, bekommt der Absender den Hinweis, die Nachricht noch einmal zu schicken. Sie wird nicht von selbst wiederholt, weil ein Auftrag schon teilweise ausgeführt sein kann.

Je Absender führt der KI-Mitarbeiter einen fortlaufenden Dialog. Bilder und PDF gehen bis 20 MB, Bilder als PNG oder JPEG. Videos, Sticker, Standorte, Reaktionen und Gruppen werden ignoriert.

## Werkzeug Whatsapp Send
Für Benachrichtigungen von sich aus, zum Beispiel „Der Bericht ist fertig“. Für normale Antworten ist es nicht nötig.

1. Auf der Plugin-Seite unter *Optional · Benachrichtigungen von sich aus* Personen eintragen: KI-Mitarbeiter, Absendernummer, Name, WhatsApp-Nummer (höchstens zehn je KI-Mitarbeiter).
2. In der Personalakte unter *Fähigkeiten* **Whatsapp Send** freigeben. Die Wirkung ist *intern*: Auf den Autonomiestufen 2 und 3 braucht jede Nachricht eine Freigabe, auf Stufe 1 ist sie gesperrt. Wird spät freigegeben, kann das 24-Stunden-Fenster schon zu sein.

Der KI-Mitarbeiter kennt nur die Namen, nicht die Nummern. **WhatsApp erlaubt freie Nachrichten nur binnen 24 Stunden, nachdem die Person dieser Nummer zuletzt geschrieben hat.** Danach lehnt das Werkzeug mit einer klaren Meldung ab. Kostenpflichtige Vorlagen von Meta nutzt das Plugin bewusst nicht. Das Fenster öffnet sich nur durch Nachrichten, die der Kern angenommen hat; wer nicht in der Whitelist steht, ist also auch nicht erreichbar.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| „Verbindung prüfen“, „Zugangstoken ungültig oder abgelaufen“ | Token der Seite *Ausprobieren* oder widerrufen | Dauerhaftes Token eines Systemnutzers eintragen |
| „dem Zugangstoken fehlen Rechte“ | Rechte oder Zuweisung des Systemnutzers fehlen | Beide Rechte vergeben, App und WhatsApp-Konto zuweisen |
| „Nicht registriert“, Nummer in WhatsApp nicht zu finden | Nummer noch nicht für die Cloud API freigeschaltet | Formular *Nummer bei Meta registrieren* |
| „PIN falsch“ | Die Nummer hat schon eine andere PIN | Vorhandene PIN verwenden oder im WhatsApp Manager ändern |
| Meta: „URL konnte nicht validiert werden“ | Verifizierungstoken falsch oder n8n nicht erreichbar | Beide Werte neu von der Plugin-Seite kopieren |
| „Noch keine Nachricht“, obwohl geschrieben wurde | App nicht veröffentlicht, *messages* nicht abonniert oder App-Geheimcode falsch | Schritt 3 prüfen, App-Geheimcode neu eintragen |
| „Kein KI-Mitarbeiter zugeordnet“ | Auslöser fehlt oder Telefonnummer-ID falsch | Auslöser prüfen, notfalls entfernen und neu anlegen (Schritt 4.1). Eine Neuinstallation übernimmt ihn, wenn das Plugin ohne „Auch Daten …“ entfernt wurde |
| „Durch Neustart abgebrochen“ | n8n wurde während der Bearbeitung neu gestartet | Der Absender hat einen Hinweis bekommen und schickt die Nachricht noch einmal |
| „Keine Rückmeldung, bitte neu schreiben“ | n8n wurde während des Laufs neu gestartet | Nachricht noch einmal schreiben |
| „Zustellung unklar“ | Meta hat beim Senden nicht rechtzeitig geantwortet | In WhatsApp nachsehen, ob die Antwort da ist |
| „Absender nicht in der Whitelist“ | Nummer fehlt oder andere Schreibweise | Schritt 4.2, mit Landesvorwahl und ohne Leerzeichen |
| „Antwort nicht zugestellt (131030)“ | Testnummer: Empfänger bei Meta nicht eingetragen | Nummer unter *Ausprobieren* hinzufügen |
| „Antwort nicht zugestellt (131047)“ | Antwort kam später als 24 Stunden nach der Nachricht | Erneut schreiben |

## Daten und Betrieb ohne Portal
- Tabelle *plugin whatsapp · Settings*: eine Zeile `key` = `main` mit `wabaId`, `verifyToken`, `configured`.
- Tabelle *plugin whatsapp · Numbers*: je Telefonnummer-ID Zeitpunkt und Ergebnis der letzten Nachricht, ohne Inhalt und Absender.
- Tabelle *plugin whatsapp · Recipients*: `memberId`, `name`, `phoneNumberId`, `number` (mit `+`), `lastInboundAt`.
- Zugänge *plugin whatsapp · Meta* (Token, Konto-ID) und *plugin whatsapp · App Secret* (App-Geheimcode im Feld *Hmac Secret*).
- Läufe aller drei Workflows werden nicht aufbewahrt. n8n löscht ihre Daten (Nachrichten, beim Einrichten auch Token und App-Geheimcode) aber erst verzögert, im Standard nach etwa einer Stunde; so lange können sie in eine Datenbank-Sicherung gelangen.
- Der Webhook ist öffentlich. Anfragen ohne Signaturkopf oder über 1 MB verwirft n8n ohne Lauf. Empfehlung: zusätzlich ein Rate-Limit im Reverse Proxy für `/webhook/ai-xforce/plugin/whatsapp/public/`.
- Der Verifizierungstoken steht in der Tabelle; er dient nur der Bestätigung der Webhook-Adresse und berechtigt nicht zum Senden von Nachrichten.

## Grenzen
- Nur interne Absender. Externe Kontakte mit Freigabe der Antworten sind für eine spätere Version vorgesehen.
- Der KI-Mitarbeiter antwortet mit Text, Dateien verschickt er nicht.
- Mehrere Nachrichten kurz nacheinander werden parallel bearbeitet; die Antworten kommen in der Reihenfolge, in der sie fertig werden.
- Bilder, PDF und Sprachnachrichten lädt das Plugin vor der Absenderprüfung des Kerns. Die Nummer daher nicht breit veröffentlichen.
- Dauert ein Lauf länger als 24 Stunden, kann WhatsApp die Antwort nicht mehr zustellen.
