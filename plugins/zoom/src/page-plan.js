// Aktionen der Einrichtungsseite; erreicht nur, wer im Portal Administrator ist (Portal-Fassade, Header-Auth).
const b = $('Webhook').first().json.body ?? {}, v = b.values && typeof b.values === 'object' ? b.values : {}, s = settingsOf(rows('Read Settings'));
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }], val = k => typeof v[k] === 'string' ? v[k].trim() : '';
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
if (b.action === 'check') return s.status ? [{ json: { route: 'check' } }] : err(409, 'Zuerst Schritt 1: die Zoom-App eintragen.');
if (b.action !== 'client-set') return err(400, 'Ungültige Aktion.');
const clientId = val('clientId'), clientSecret = val('clientSecret');
if (!/^[A-Za-z0-9_-]{10,64}$/.test(clientId)) return err(400, 'Client ID ungültig: Sie steht in der Zoom-App unter „App Credentials“.');
if (!/^[A-Za-z0-9_-]{16,128}$/.test(clientSecret)) return err(400, 'Client Secret ungültig: Es steht in der Zoom-App unter „App Credentials“.');
// Client-Daten gehen nur in den n8n-Zugang dieses Plugins; Läufe dieser Seite werden nicht gespeichert.
return [{ json: { route: 'client', url: '{{CONFIG:n8n API Base URL}}'.replace(/\/$/, '') + '/credentials/{{PLUGIN_CREDENTIAL:Zoom}}', request: { data: { clientId, clientSecret } },
  id: s.id, row: { status: 'open', statusText: '', checkedAt: '', name: '', email: '', licensed: '', capacity: 0 } } }];
