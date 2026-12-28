// Antwort auf eine Aktion; das Portal lädt die Seite danach neu.
const p = $('Plan Request').first().json, say = (status, body) => [{ json: { status, body: { version: 1, ...body } } }];
if (p.route === 'respond') return say(p.status, p.body);
if (p.route === 'client') return $('Access Saved').first().json.write ? say(200, { message: 'Gespeichert. Jetzt Schritt 2: in n8n bei Zoom anmelden.' }) : say(502, { error: Number($('Save Access').first().json.statusCode) === 403 ? 'Dem n8n-API-Schlüssel fehlen Rechte (Scopes). In n8n unter Settings → n8n API einen Schlüssel mit allen Scopes anlegen und im Credential „n8n API“ eintragen.' : 'Speichern in n8n nicht bestätigt. Bitte erneut versuchen.' });
const r = $('Check Account').first().json;
return r.ok ? say(200, { message: 'Verbunden als ' + r.name + (r.licensed === 'yes' ? '.' : '. Das Konto ist kostenlos: Meetings enden nach 40 Minuten, eine Anmeldung ist nicht möglich.') }) : say(502, { error: (r.statusText || 'Prüfung fehlgeschlagen') + '.' });
