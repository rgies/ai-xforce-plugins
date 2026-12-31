# Google Drive

KI-Mitarbeiter finden, lesen und verwalten Dateien in Google Drive (umbenennen, verschieben, kopieren, Ordner anlegen, in den Papierkorb), holen Dateien als Anhang und legen Anhänge in Drive ab, legen Google Docs an, ergänzen oder ersetzen sie und hängen Zeilen an Google Sheets an, zum Beispiel in einer Ablage „Marketing“ oder „Belege“. Die Anmeldung bei Google richtet das Plugin selbst ein (OAuth, eigene Verbindung). Welche Ordner ein KI-Mitarbeiter davon nutzen darf und mit welchem Recht, legen die Ablagen in diesem Plugin fest.

**Aufwand:** Google-Verbindung einmal (etwa 10 Minuten, mit vorhandenem OAuth-Client 2 Minuten), danach pro Ablage etwa 30 Sekunden.

## Voraussetzungen
- AI-XForce mit Plugin-Vertrag 4 (Kern mit *Plugin Files*), Rolle Systemadministrator. Ältere Kerne zeigen 1.4 ausgegraut; dort bleibt 1.3 nutzbar.
- Ein Google-Konto für die Google Cloud Console (OAuth-Client, kostenlos).
- Das Google-Konto, mit dem die KI-Mitarbeiter arbeiten. Empfehlung: ein eigenes Konto für die KI-Mitarbeiter (z. B. agenten@firma.de), damit neue Dateien nicht einer Einzelperson gehören. Das Konto muss die Ordner sehen, mit denen die KI-Mitarbeiter arbeiten sollen; zum Schreiben braucht es dort mindestens Bearbeiter-Rechte.

## Installieren
*Einstellungen → Plugins → Verfügbar → Google Drive → Installieren*, Zugriffe bestätigen. Danach *Installiert → Öffnen*.

## Schritt 1 · Google-Verbindung (einmal je Plugin)
Das Plugin hat seine eigene Google-Verbindung; das System Setup bleibt anbieterneutral. Die Plugin-Seite führt durch beide Teile:
1. **OAuth-Client eintragen:** In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt wählen oder anlegen und die Google Drive API, die Google Docs API und die Google Sheets API aktivieren. Unter *Google Auth Platform* die Zielgruppe *Extern* (mit Google Workspace *Intern*) wählen und die App **In Produktion** veröffentlichen, sonst läuft die Anmeldung nach 7 Tagen ab. Unter *Clients* einen Client vom Typ *Webanwendung* anlegen, als Weiterleitungs-URI die Adresse von der Plugin-Seite eintragen. Client-ID und Client-Secret auf der Plugin-Seite eintragen → *Speichern*. Einen Client aus einem anderen Google-Plugin kann man wiederverwenden (dieselbe Weiterleitungs-URI, dort nur die weitere API aktivieren).
2. **Mit Google verbinden:** Den Link „In n8n verbinden“ öffnen, im Zugang *plugin google-drive · Google* „Sign in with Google“ wählen, mit dem gewünschten Google-Konto anmelden und alle Bereiche erlauben. Danach zeigt die Plugin-Seite „Verbunden“ und das Konto.

Empfehlung: ein eigenes Google-Konto für die KI-Mitarbeiter (z. B. agenten@firma.de), damit neue Termine und Dateien nicht im Namen einer Einzelperson entstehen. Konto wechseln: Schritt 2 mit dem anderen Konto; die Zuordnungen bleiben. Die Warnung „Google hat diese App nicht überprüft“ ist bei der eigenen Installation normal.

## Schritt 2 · Ablage zuordnen (je Ordner)
1. Den Ordner in Google Drive öffnen (auch eine geteilte Ablage) und die Adresse aus der Adresszeile kopieren. Gehört er nicht dem verbundenen Konto, ihn vorher in Google Drive mit diesem Konto teilen (*Bearbeiter* zum Schreiben, *Betrachter* nur zum Lesen).
2. Auf der Plugin-Seite den KI-Mitarbeiter, einen kurzen **Namen** (z. B. „Belege“), den **Ordner-Link** und das **Recht** (*Nur lesen* oder *Lesen und Schreiben*) wählen → *Zuordnen und testen*.
3. Erwartet in der Liste: **Lesen und Schreiben** (bzw. **Nur Lesen**) und der Name des Ordners.

Eine Ablage umfasst alle Unterordner. Ein KI-Mitarbeiter kann bis zu 10 Ablagen haben; unter dem Namen spricht er eine Ablage an, ein zweiter Eintrag mit demselben Namen ersetzt die Zuordnung. Das Recht in der Zuordnung legt fest, was er darf, auch wenn Google mehr erlaubt.

## Schritt 3 · Werkzeuge freigeben
In der Personalakte des KI-Mitarbeiters unter *Fähigkeiten* einzeln freigeben: **Google Drive** (suchen, lesen, Dateien verwalten), **Google Drive Doc** (Google Docs schreiben), **Google Drive Sheet** (Google Sheets anlegen, lesen und ergänzen). Lesen läuft ohne Rückfrage; ob er ohne Rückfrage schreibt, bestimmt seine Autonomiestufe.

## Was die Werkzeuge tun
| Werkzeug | Aktion | Wirkung | Verhalten |
|---|---|---|---|
| `Google_Drive` | `search` | Lesen | Dateien nach Name oder Inhalt (`query`), ohne Suchbegriff die zuletzt geänderten Dateien direkt in der Ablage; mit `folderId` nur der direkte Inhalt dieses Ordners, Unterordner zuerst; höchstens 20 Treffer mit id, Name, Typ, Ablage, Ordner (`folderId`) und Link |
| `Google_Drive` | `read` | Lesen | Google Docs als Markdown, Google Sheets als Zeilen der ersten Tabelle, Text-, CSV- und JSON-Dateien als Text; andere Typen nur Name und Link; höchstens 60.000 Zeichen (dann `truncated`) |
| `Google_Drive` | `rename` | Intern | Datei oder Ordner umbenennen |
| `Google_Drive` | `move` | Intern | Verschieben in eine Ablage (`ablage`) oder einen Ordner darin (`folderId`); Quelle und Ziel brauchen *Lesen und Schreiben* |
| `Google_Drive` | `copy` | Intern | Datei kopieren, z. B. eine Vorlage, in eine Ablage oder einen Ordner darin; das Original bleibt unverändert (Lesen genügt), das Ziel braucht *Lesen und Schreiben*; keine Ordner |
| `Google_Drive` | `folder_create` | Intern | Ordner anlegen, direkt in einer Ablage oder in einem Ordner darin |
| `Google_Drive` | `delete` | Intern | In den Papierkorb verschieben (30 Tage wiederherstellbar), nie endgültig |
| `Google_Drive` | `fetch` | Lesen | Datei als Smart File bereitstellen (7 Tage), z. B. als E-Mail-Anhang: Google Docs als DOCX oder PDF, Sheets als XLSX oder PDF, Slides als PDF, sonst PDF, Bilder, Text, CSV, Word, Excel bis 20 MiB; liefert `asset:UUID` |
| `Google_Drive` | `read_outside`, `fetch_outside` | Extern | Wie `read` bzw. `fetch` für Dateien außerhalb der Ablagen; Freigabe je nach Autonomiestufe |
| `Google_Drive` | `save` | Intern | Smart File (`assetId`, z. B. Chat-Anhang oder Ergebnis von *Office File Create*) unverändert in einer Ablage oder einem Ordner darin ablegen |
| `Google_Drive_Doc` | `read` | Lesen | Google Doc als Markdown (wie `Google_Drive` `read`); Bilder stehen als `![Alt](image:1)`, `image:2` … im Text, Trennlinien als `---` |
| `Google_Drive_Doc` | `create` | Intern | Neues Google Doc aus Markdown in einer Ablage (Überschriften, Listen, Tabellen, Links, Trennlinien, Bilder), auf Wunsch direkt in einem Unterordner (`folderId`, `folderName`); liefert id und Link |
| `Google_Drive_Doc` | `append` | Intern | Markdown ans Ende eines Google Docs anhängen (Docs-API): Bestand, Kommentare und Formatierung bleiben; ändert jemand das Doc gleichzeitig, bricht das Anhängen ab statt zu überschreiben. Gleicher Umfang wie `create`, Trennlinien als Absatzlinie |
| `Google_Drive_Doc` | `replace` | Intern | Einzelne Textstellen ändern, auch in Tabellen (`replacements` als JSON-Array mit `old`, `new`, `count`): alles andere samt Formatierung, Bildern und Kommentaren bleibt. Kommt eine Stelle nicht oder anders oft vor als angegeben, wird nichts geändert; ebenso, wenn jemand das Doc gleichzeitig ändert |
| `Google_Drive_Doc` | `overwrite` | Intern | Komplette Neufassung eines Google Docs; der vorige Stand bleibt im Versionsverlauf von Google. Überschriften, Listen, Tabellen, Links, fett und kursiv bleiben erhalten, ebenso Bilder, deren Marker `![Alt](image:N)` im neuen Text steht; Farben und Schriften nicht. Nach gekürztem Lesen nur anhängen oder einzelne Stellen ändern |
| `Google_Drive_Sheet` | `tabs` | Lesen | Tabellenblätter eines Sheets mit Zeilen- und Spaltenzahl |
| `Google_Drive_Sheet` | `read_rows` | Lesen | Zellen eines Bereichs, ohne Bereich die erste Tabelle ab A1; höchstens 200 Zeilen |
| `Google_Drive_Sheet` | `append_rows` | Intern | Zeilen unten anhängen (`rows` als JSON-Array von Zeilen), ohne Formeln (Schutz vor eingeschleusten Formeln): Texte bleiben Text, ein Datum als `JJJJ-MM-TT` wird ein echtes Datum, Beträge und Prozente als Zahl angeben (19 % = `0.19`). Neue Zeilen übernehmen das Format der letzten Datenzeile; steht erst die Kopfzeile da, gilt das Format der leeren Zeilen darunter (Vorlagen dort formatieren) |
| `Google_Drive_Sheet` | `create` | Intern | Neues Google Sheet in einer Ablage, optional mit ersten Zeilen (z. B. Kopfzeile); liefert id und Link |

**Bilder in Google Docs:** Neue Bilder kommen als Smart File (`![Alt](asset:UUID)`), etwa vom Bildgenerator oder aus einem Chat-Anhang; PNG, JPEG oder GIF, höchstens 20 je Aufruf und zusammen 20 MiB, breite Bilder auf Seitenbreite verkleinert. Andere Bildadressen lehnt das Werkzeug ab, weil Google sie beim Einfügen abruft und so Daten ohne Freigabe nach außen gelangen könnten. Google nimmt Bilder nur über eine Adresse an: Das Plugin legt sie dafür nicht öffentlich ab, sondern für wenige Sekunden in ein Hilfsdokument in *Meine Ablage* des verbundenen Kontos und verschiebt es danach in den Papierkorb. Ist ein Bild nicht verfügbar, wird nichts geschrieben.

Jede Datei wird vor dem Zugriff geprüft: Ändern nur in einer zugeordneten Ablage (auch in Unterordnern) mit Recht *Lesen und Schreiben*. Dateien außerhalb der Ablagen (etwa Doc-Links aus einer Nachricht oder „Für mich freigegeben“) liest ein KI-Mitarbeiter nur mit `read_outside` bzw. `fetch_outside`; `read`/`fetch` weisen ihn darauf hin. Diese beiden Aktionen gelten als Wirkung nach außen: auf Autonomiestufe 1–2 gesperrt, auf 3–4 mit Freigabekarte, auf 5 ohne Freigabe. Bei Änderungen nennt der KI-Mitarbeiter zusätzlich den Namen (`fileName`, Zielordner `folderName`): Er steht auf der Freigabekarte und muss bei der Ausführung zum echten Namen passen, sonst wird nichts geändert. Die Suche durchsucht das ganze Konto, zurück gehen nur Treffer aus den Ablagen; bei sehr vielen Treffern außerhalb genauer suchen. Läufe aus E-Mails externer Absender arbeiten nicht mit Dateien. Smart Files gibt es nur in Läufen mit Dateibereich (Portal-Chat, E-Mail, Teamplan); zeitgesteuerte Aufträge ohne Dateibereich bekommen eine Absage.

## Wenn etwas nicht klappt
| Anzeige | Ursache | Lösung |
|---|---|---|
| „Einrichtung offen“ / „Nicht verbunden“ | OAuth-Client fehlt, in n8n nicht angemeldet oder Anmeldung abgelaufen | Schritt 1 bzw. 2 auf der Plugin-Seite |
| „Im verbundenen Google-Konto nicht sichtbar“ | Ordner nicht mit dem verbundenen Konto geteilt oder falscher Link | In Google Drive teilen, *Testen* |
| „Kein Ordner“ | Link zeigt auf eine Datei | Link des Ordners einfügen |
| „Nur Lesen – Google erlaubt kein Schreiben“ | Recht *Lesen und Schreiben*, das Konto ist am Ordner aber nur Betrachter | In Google Drive *Bearbeiter* geben, *Testen* |
| Agent meldet „Diese Datei liegt in keiner meiner Ablagen“ | Ändern einer Datei außerhalb der zugeordneten Ordner | Datei verschieben oder Ablage zuordnen |
| Agent meldet „Mir ist keine Ablage … zugeordnet“ | Schritt 2 fehlt für diesen KI-Mitarbeiter | Ablage zuordnen |
| Agent meldet „Bilder nur als …“ | Bildadresse aus dem Internet im Text | Bild als Datei geben oder als Link einfügen |
| Sheet: „Bereich prüfen“ | Tabellenname im Bereich falsch | Bereich wie `Tabelle1!A1:F50` angeben |

## Updates
*Einstellungen → Plugins → Installiert → Aktualisieren*; Ablagen bleiben erhalten. 1.0.1 ersetzt 1.0.0, die sich nicht installieren ließ (Workflows verwiesen aufeinander und wurden gleichzeitig veröffentlicht). 1.0.2: Google Docs und Textdateien lesen funktioniert (1.0.1 sah den Inhalt nicht). 1.1: umbenennen, verschieben, Ordner anlegen, löschen (Papierkorb); in der Personalakte nichts neu freizugeben, die Aktionen gehören zu **Google Drive**. 1.2: Google Sheets anlegen und Tabellenblätter auflisten (Werkzeug **Google Drive Sheet**). 1.3: Lesen per Link auch außerhalb der Ablagen. 1.4: Dateien als Anhang holen (`fetch`) und Anhänge in Drive ablegen (`save`), braucht Plugin-Vertrag 4. 1.4.1: Google Docs auch über **Google Drive Doc** lesen; unbekannte Aktionen ohne Freigabekarte (sie werden abgelehnt). 1.4.2: Fehler bei Smart Files nennen die Ursache. 1.5: Dateien außerhalb der Ablagen nur noch mit Freigabe (`read_outside`, `fetch_outside`); die Einstellung `readOutsideAblagen` entfällt. 1.5.1: Der KI-Mitarbeiter ruft `read_outside` direkt auf, statt im Chat um Erlaubnis zu fragen. 1.5.2: Beim Schreiben von Docs nur einfache Formatierung (keine Bilder, Einbettungen, Skripte; Schutz vor Datenabfluss über Bildadressen), Upload-Grenze je Aufruf zufällig. 1.6: Anhängen über die Google Docs API (Bestand, Kommentare und Formatierung bleiben). **Vor dem Update im Google-Cloud-Projekt die Google Docs API aktivieren**, sonst meldet das Anhängen das. 1.6.1: Fett und kursiv bleiben beim Lesen erhalten und damit auch beim Ersetzen eines Docs. 1.7: einzelne Textstellen ändern (`replace`), der Rest des Docs bleibt unberührt; in der Personalakte nichts neu freizugeben. 1.8: Freigabekarten nennen Datei und Zielordner im Klartext; der KI-Mitarbeiter gibt den Namen mit an, vor der Ausführung muss er zum echten Namen in Google Drive passen. Freigaben, die vor dem Update offen waren, enthalten noch keinen Namen und werden dann nicht mehr ausgeführt: einfach neu anfragen lassen. 1.9: Google Docs mit Bildern: einfügen beim Anlegen, Anhängen und Ersetzen, vorhandene Bilder bleiben beim Ersetzen erhalten, und Docs mit Bildern lassen sich vollständig lesen (bisher füllten die Bilddaten den Text). Anhängen übernimmt echte Tabellen, verschachtelte Listen, Trennlinien und Durchgestrichenes. Neue Docs mit lesbaren Abständen; Platzhalter wie `{{first_name}}` bleiben unverändert. In der Personalakte nichts neu freizugeben. 1.9.1: Bilder einfügen und Dateien ablegen klappt auch, wenn der Google-Zugang seit dem letzten Aufruf abgelaufen ist (vorher einmalig „HTTP 401“); Unterlisten bleiben beim Lesen und damit beim Ersetzen erhalten, Tabellen ohne leere Zeile in der Kopfzeile. 1.9.2: Links kommen beim Lesen mit ihrem echten Ziel an (bisher als Google-Weiterleitung, die beim Ersetzen im Dokument gelandet wäre); ein bestehendes Dokument ersetzt der KI-Mitarbeiter nur noch, wenn der Auftrag es nennt oder er es im selben Auftrag angelegt hat; neue Google Docs entstehen direkt im gewünschten Unterordner statt über ein zusätzliches Verschieben. 1.10: Dateien kopieren (`copy`, z. B. ein Monats-Sheet aus einer Vorlage), Inhalt eines Ordners auflisten (`search` mit `folderId`), ein Datum in Google Sheets ist ein echtes Datum statt Text (sortier- und filterbar), und die ersten Zeilen unter einer Kopfzeile sehen nicht mehr aus wie der Kopf; in der Personalakte nichts neu freizugeben.

## Daten und Betrieb ohne Portal
- Zugang *plugin google-drive · Google* (n8n-Credential, Typ Google OAuth2 API, Bereich Drive).
- Tabelle *plugin google-drive · Links*: je Zeile KI-Mitarbeiter (`memberId`), Name, Ordner-ID und -Name, gewünschtes Recht (`allow`: `read`/`write`), Googles Recht beim letzten Test (`access`: `write`/`read`/`none`), letzter Test.
- Workflows: je Werkzeug ein eigenständiger Workflow mit derselben Logik (Werkzeug und Grenzwerte im Knoten *Configuration*), dazu *Google Drive - Seite*.

Ohne Portal im Zugang Client-ID und -Secret eintragen, in n8n verbinden und die Zeilen der Tabelle bearbeiten.

## Grenzen
- Kein endgültiges Löschen (nur Papierkorb) und kein Teilen von Dateien (Teilen wäre Wirkung nach außen). Eine Ablage selbst lässt sich nicht umbenennen, verschieben oder löschen.
- Keine Texterkennung in PDFs und Bildern; Inhalte von Word- und Excel-Dateien nur über Google Docs bzw. Sheets.
- Neue Dateien gehören dem verbundenen Konto; Google zeigt dieses Konto als Autor.
