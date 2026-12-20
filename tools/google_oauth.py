"""Bausteine für Plugins mit eigener Google-Verbindung (OAuth). Jedes Plugin legt seinen eigenen n8n-Zugang an und stellt
die Verbindung auf seiner Seite selbst her; das System Setup bleibt anbieterneutral (Entscheidung 2026-12-20).
Ablauf: OAuth-Client (Client-ID, Secret) auf der Plugin-Seite eintragen → Plugin schreibt ihn per n8n-API in seinen Zugang →
Anmeldung bei Google in n8n (Link auf den Zugang), weil die n8n-API keinen OAuth-Ablauf anbietet."""

CREDENTIAL_KEY = 'Google'
REQUIRES = ['CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL', 'CONFIG:Public n8n URL']
INTERNET = ['www.googleapis.com', 'oauth2.googleapis.com', 'accounts.google.com']


def credential(scope):
    """Zugang des Plugins; den OAuth-Client setzt die Plugin-Seite, die Anmeldung erfolgt in n8n."""
    return {'key': CREDENTIAL_KEY, 'type': 'googleOAuth2Api', 'data': {'clientId': 'not-configured', 'clientSecret': 'not-configured', 'scope': scope}}


def node_credentials(plugin_id):
    return {'googleOAuth2Api': {'id': '{{PLUGIN_CREDENTIAL:' + CREDENTIAL_KEY + '}}', 'name': 'plugin ' + plugin_id + ' · ' + CREDENTIAL_KEY}}


def plan_client_js(scope):
    """Zweig für action=client-set in „Plan Request“ (erwartet b, values, err)."""
    return r"""
if (b.action === 'client-set') {
  // Client-ID und Secret gehen nur in den n8n-Zugang dieses Plugins (PATCH über die n8n-API); Läufe dieser Seite werden nicht gespeichert.
  const clientId = String(values.clientId ?? '').trim(), clientSecret = String(values.clientSecret ?? '').trim();
  if (!/^[0-9]{6,30}-[a-z0-9]{8,64}\.apps\.googleusercontent\.com$/.test(clientId)) return err(400, 'Client-ID ungültig: Sie endet auf .apps.googleusercontent.com.');
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(clientSecret)) return err(400, 'Client-Secret ungültig.');
  return [{ json: { route: 'client', method: 'PATCH', url: '{{CONFIG:n8n API Base URL}}'.replace(/\/$/, '') + '/credentials/{{PLUGIN_CREDENTIAL:""" + CREDENTIAL_KEY + r"""}}',
    body: { data: { clientId, clientSecret, scope: '""" + scope + r"""' } } } }];
}
"""


CHECK_CLIENT = r"""
const r = $input.first().json;
if (r.statusCode === 200) return [{ json: { saved: true } }];
const error = r.statusCode === 403 ? 'Dem n8n-API-Schlüssel fehlen Rechte (Scopes). In n8n unter Settings → n8n API einen Schlüssel mit allen Scopes anlegen und im Credential „n8n API“ eintragen.'
  : 'Speichern in n8n nicht bestätigt. Bitte Status prüfen und nicht blind wiederholen.';
return [{ json: { saved: false, status: 502, body: { version: 1, error } } }];
"""

CLIENT_MESSAGE = 'OAuth-Client gespeichert. Jetzt mit Google verbinden (Link „In n8n verbinden“).'


def sections_js(plugin_id, apis):
    """JS-Funktion googleSections(ready, account, problem) für „Describe“: Status, OAuth-Client, Anmeldung in n8n."""
    return r"""
// Eigene Google-Verbindung dieses Plugins: OAuth-Client eintragen, in n8n anmelden. Links nur über https (Portal-Regel).
const PUBLIC_N8N = '{{CONFIG:Public n8n URL}}'.replace(/\/+$/, '');
const redirectUri = PUBLIC_N8N ? PUBLIC_N8N + '/rest/oauth2-credential/callback' : '';
const connectUrl = /^https:\/\/[^\s/?#]+/.test(PUBLIC_N8N) ? PUBLIC_N8N + '/home/credentials/{{PLUGIN_CREDENTIAL:""" + CREDENTIAL_KEY + r"""}}' : '';
const CREDENTIAL_NAME = 'plugin """ + plugin_id + ' · ' + CREDENTIAL_KEY + r"""';
const googleSections = (ready, account, problem) => [
  { type: 'status', id: 'connection', title: 'Google-Verbindung',
    text: ready ? 'Verbunden. Dieses Plugin hat seine eigene Verbindung; was ein KI-Mitarbeiter davon nutzen darf, legen die Zuordnungen unten fest.'
      : (problem ? problem + ' ' : '') + 'Einmal einrichten: OAuth-Client eintragen (Schritt 1), dann in n8n mit Google anmelden (Schritt 2). Einen OAuth-Client aus einem anderen Google-Plugin kann man wiederverwenden.',
    links: [{ label: 'Anleitung', url: DOC }],
    items: [{ label: 'Status', value: ready ? 'Verbunden' : 'Nicht verbunden', tone: ready ? 'ok' : 'error' }, ...(account ? [{ label: 'Google-Konto', value: account }] : []),
      { label: 'Weiterleitungs-URI', value: redirectUri || 'öffentliche n8n-Adresse fehlt', ...(redirectUri ? { copy: true } : {}) }] },
  { type: 'form', id: 'client', title: ready ? 'OAuth-Client ersetzen' : 'Schritt 1 · OAuth-Client eintragen',
    text: '1. Google Cloud Console: Projekt wählen oder anlegen, """ + apis + r""" aktivieren.\n2. Google Auth Platform: Zielgruppe „Extern“ (mit Google Workspace „Intern“) und die App „In Produktion“ veröffentlichen, sonst läuft die Anmeldung nach 7 Tagen ab.\n3. Clients → Client erstellen → Webanwendung, autorisierte Weiterleitungs-URI: die Adresse oben.\n4. Client-ID und Client-Secret hier eintragen; danach Schritt 2.',
    links: [{ label: 'APIs aktivieren', url: 'https://console.cloud.google.com/apis/library' }, { label: 'Zustimmungsbildschirm', url: 'https://console.cloud.google.com/auth/audience' }, { label: 'OAuth-Clients', url: 'https://console.cloud.google.com/auth/clients' }],
    fields: [{ name: 'clientId', label: 'Client-ID', type: 'text', placeholder: '123…-….apps.googleusercontent.com', required: true },
             { name: 'clientSecret', label: 'Client-Secret', type: 'secret', required: true, help: 'Wird nur im n8n-Zugang „' + CREDENTIAL_NAME + '“ gespeichert.' }],
    submit: { label: 'Speichern', action: 'client-set' } },
  { type: 'status', id: 'connect', title: ready ? 'Google-Konto wechseln' : 'Schritt 2 · Mit Google verbinden',
    text: 'In n8n den Zugang „' + CREDENTIAL_NAME + '“ öffnen, „Sign in with Google“ wählen, mit dem Google-Konto anmelden, das die KI-Mitarbeiter nutzen sollen (Empfehlung: ein eigenes Konto, z. B. agenten@firma.de), und alle Bereiche erlauben. Danach diese Seite neu öffnen. Ein Kontowechsel geht genauso; die Zuordnungen bleiben.',
    links: connectUrl ? [{ label: 'In n8n verbinden', url: connectUrl }] : [],
    items: [{ label: 'n8n-Zugang', value: CREDENTIAL_NAME }] },
];
"""
