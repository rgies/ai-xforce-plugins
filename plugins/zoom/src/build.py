"""Erzeugt plugins/zoom/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
VERSION = '1.0.0'
src = lambda name: open(os.path.join(HERE, name), encoding='utf-8').read()
CORE = src('core.js')
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}
# n8n bringt den Zoom-Zugang mit; er sendet keine Rechteliste, es gelten die in der Zoom-App eingetragenen Rechte.
ZOOM = {'zoomOAuth2Api': {'id': '{{PLUGIN_CREDENTIAL:Zoom}}', 'name': 'plugin zoom · Zoom'}}
SETTINGS_ROW = [('status', 'string'), ('statusText', 'string'), ('checkedAt', 'string'), ('name', 'string'), ('email', 'string'), ('licensed', 'string'), ('capacity', 'number')]
MEETING = [('meetingId', 'string'), ('title', 'string'), ('startAt', 'string'), ('duration', 'number'), ('registration', 'string'), ('createdBy', 'string'), ('status', 'string'), ('changedAt', 'string')]

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def mine(name, file, p): return code(name, CORE + src(file), p)
def tid(key): return {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:' + key + '}}'}
def read(key, p):
    return {'name': 'Read ' + key, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True, 'parameters': {'operation': 'get', 'dataTableId': tid(key), 'returnAll': True}}
def write(name, key, columns, p, **more):
    # upsert: die Zeile mit dieser id ändern, sonst neu anlegen (id -1 gibt es nie).
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, **more, 'parameters': {'operation': 'upsert', 'dataTableId': tid(key), 'matchType': 'allConditions',
            'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': '={{ $json.id }}'}]},
            'columns': {'mappingMode': 'defineBelow', 'value': {c: '={{ $json.row.' + c + ' }}' for c, _ in columns}, 'matchingColumns': [],
                        'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in columns]}, 'options': {}}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def switch(name, keys, p):
    return {'name': name, 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': p, 'parameters': {'rules': {'values': [
        {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
         'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in keys]}, 'options': {}}}
def request(name, method, p, own=False, pause=0, url='={{ $json.url }}', body=None):
    """HTTP bei Zoom (own=False) oder an der n8n-API; Fehler kommen als Ausgabe zurück, nie eine Weiterleitung."""
    body = body or ('={{ JSON.stringify($json.body) }}' if method in ('POST', 'PATCH') else None)
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': N8N if own else ZOOM,
            'parameters': {'method': method, 'url': url, 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'n8nApi' if own else 'zoomOAuth2Api', **({'sendBody': True, 'specifyBody': 'json', 'jsonBody': body} if body else {}),
                           'options': {'timeout': 30000, 'redirect': {'redirect': {'followRedirects': False}}, **({'batching': {'batch': {'batchSize': 1, 'batchInterval': pause}}} if pause else {}), 'response': {'response': {'fullResponse': True, 'neverError': True}}}}}
def call(name, key, p):
    # Eigene Workflows nur als Ausdruck: Beim Installieren veröffentlicht der Kern alle zugleich, n8n prüft feste Verweise aber sofort.
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.2, 'position': p, 'onError': 'continueRegularOutput', 'parameters': {'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': "={{ '{{PLUGIN_WORKFLOW:" + key + "}}' }}"},
            'workflowInputs': {'mappingMode': 'autoMapInputData', 'value': {}, 'matchingColumns': [], 'schema': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False}, 'mode': 'once', 'options': {'waitForSubWorkflow': True}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
def chain(c, *names):
    for a, b in zip(names, names[1:]): link(c, a, b)
def note(text, h): return {'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -h - 400], 'parameters': {'width': 900, 'height': h, 'content': text}}
SETTINGS = {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'saveManualExecutions': False}
def workflow(name, description, nodes, connections, **settings): return {'name': name, 'description': description, 'nodes': nodes, 'connections': connections, 'settings': {**SETTINGS, **settings}}

# ---------------- Werkzeug ----------------
def param(name, desc, default=''): return {'name': name, 'type': {bool: 'boolean', int: 'number'}.get(type(default), 'string'), 'description': desc, 'default': default}
PARAMS = [
    {'name': 'action', 'type': 'string', 'description': 'list, read, registrants, attendance, create, update, cancel oder register', 'required': True},
    param('meetingId', 'Meeting-ID aus list; bei allen Aktionen außer list und create'),
    param('meeting', 'update/cancel/register: der jetzige genaue Titel des Meetings aus list. Daran erkennt der Freigebende, worum es geht'),
    param('past', 'list: true = vergangene statt kommender Meetings', False),
    param('title', 'create: Titel; update: neuer Titel, sonst leer'),
    param('start', 'create/update: Beginn in Ortszeit, JJJJ-MM-TT HH:MM'),
    param('duration', 'create/update: Dauer in Minuten; 0 = 60 bei create, unverändert bei update', 0),
    param('agenda', 'create/update: Beschreibung für die Gäste, höchstens 2000 Zeichen, sonst leer'),
    param('registration', 'create: true = Gäste melden sich an und bekommen einen persönlichen Zugang, z. B. für ein Webinar', False),
    param('guests', 'register: je Gast Vorname Nachname <E-Mail>, mehrere durch Semikolon getrennt, höchstens 30'),
    param('language', 'register: Sprache der Bestätigung von Zoom, de oder en', 'de'),
]
tool = {'name': 'Zoom_Meeting', 'workflow': 'Meeting', 'params': PARAMS,
    'effect': {'field': 'action', 'map': {'list': 'read', 'read': 'read', 'registrants': 'read', 'attendance': 'read', 'create': 'internal', 'update': 'external', 'cancel': 'external', 'register': 'external'}, 'default': 'external'},
    'description': """Legt Zoom-Meetings an, meldet Gäste an und zeigt, wer dabei war.

action=list: kommende Meetings mit meetingId und Link, mit past=true vergangene. read: Einzelheiten eines Meetings. registrants: angemeldete Gäste. attendance: nach dem Meeting, wer wie lange dabei war und wer trotz Anmeldung fehlte (absent).
action=create: Meeting anlegen, lädt niemanden ein. Mit registration=true melden sich Gäste über registrationLink an.
action=update/cancel: ändern oder absagen, nur Meetings, die hier angelegt wurden.
action=register: Gäste anmelden, nur bei Meetings mit Anmeldung. Zoom schickt jedem sofort eine E-Mail mit seinem Zugang. Nur Personen anmelden, die der Auftraggeber genannt hat oder die selbst teilnehmen wollen.

Regeln:
- approval_requested: liegt zur Freigabe, noch NICHT ausgeführt. Nicht erneut aufrufen.
- Erfolg nur melden, wenn ok true ist. Bei unklarem Ausgang nie wiederholen, sondern mit list und read nachsehen.
- Ein Meeting steht nicht von selbst im Kalender: start, end und Link mit einem Kalender-Werkzeug eintragen, falls vorhanden.
- Gästelisten enthalten persönliche Daten: nur weitergeben, was der Auftrag braucht.

Grenzen: keine Terminserien, keine Aufzeichnungen, keine Zusammenfassungen, kein Zoom Webinar.""",
    'display': {'version': 1, 'action': 'ein Zoom-Meeting anlegen, ändern, absagen oder Gäste anmelden', 'fields': [{'label': l, 'path': k} for l, k in [('Aktion', 'action'), ('Meeting', 'meeting'), ('Meeting-ID', 'meetingId'), ('Titel', 'title'), ('Beginn', 'start'), ('Dauer in Minuten', 'duration'), ('Beschreibung', 'agenda'), ('Mit Anmeldung', 'registration'), ('Gäste', 'guests'), ('Sprache', 'language')]]}}
n, c = [], {}
n += [{'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0], 'parameters': {'workflowInputs': {'values': [{'name': q['name'], **({'type': q['type']} if q['type'] != 'string' else {})} for q in PARAMS] + [{'name': 'mcpContextHeader'}, {'name': 'xforce', 'type': 'object'}]}}},
      read('Settings', [220, 0]), read('Meetings', [440, 0]), mine('Plan', 'tool-plan.js', [660, 0]), switch('Route', ['get', 'attendance', 'check', 'respond'], [880, 0]),
      request('Zoom Read', 'GET', [1100, -400]), request('Zoom Create', 'POST', [1760, -80]),
      request('Participants', 'GET', [1100, 0]), code('Registrants Request', "return [{ json: { url: $('Plan').first().json.registrants } }];", [1320, 0]), request('Registrants', 'GET', [1540, 0]),
      request('Zoom Check', 'GET', [1100, 300]), mine('Check Meeting', 'tool-check.js', [1320, 300]), switch('Next', ['create', 'change', 'cancel', 'register', 'respond'], [1540, 300]),
      request('Zoom Change', 'PATCH', [1760, 100]), request('Zoom Cancel', 'DELETE', [1760, 280]), mine('Meeting Row', 'tool-row.js', [1980, -100]), iff('Save?', '={{ $json.write === true }}', [2200, -100]), write('Save Meeting', 'Meetings', MEETING, [2420, -200], onError='continueRegularOutput'),
      request('Already Registered', 'GET', [1760, 460], url='={{ $json.registrants }}'), mine('Guests', 'tool-guests.js', [1980, 460]), iff('Any New?', '={{ $json.write === true }}', [2200, 460]), request('Zoom Register', 'POST', [2420, 400], pause=300),
      mine('Result', 'tool-result.js', [2640, 0])]
chain(c, 'Start', 'Read Settings', 'Read Meetings', 'Plan', 'Route'); link(c, 'Route', 'Zoom Read', 'Participants', 'Zoom Check', 'Result')
link(c, 'Zoom Read', 'Result'); link(c, 'Zoom Create', 'Meeting Row'); chain(c, 'Participants', 'Registrants Request', 'Registrants', 'Result')
chain(c, 'Zoom Check', 'Check Meeting', 'Next'); link(c, 'Next', 'Zoom Create', 'Zoom Change', 'Zoom Cancel', 'Already Registered', 'Result'); link(c, 'Zoom Change', 'Meeting Row'); link(c, 'Zoom Cancel', 'Meeting Row')
chain(c, 'Meeting Row', 'Save?'); link(c, 'Save?', 'Save Meeting', 'Result'); link(c, 'Save Meeting', 'Result')
chain(c, 'Already Registered', 'Guests', 'Any New?'); link(c, 'Any New?', 'Zoom Register', 'Result'); link(c, 'Zoom Register', 'Result')
n.append(note("""## 🎥 Zoom - Meeting
**Funktion:** Ziel des Werkzeugs `Zoom_Meeting` (Plugin zoom), Aufruf nur über das Autonomy Gate. `list`, `read`, `registrants` und `attendance` lesen, `create` wirkt intern (lädt niemanden ein), `update`, `cancel` und `register` wirken nach außen.

**Schutz:** Läufe von außen (`xforce.external`) bekommen nichts. Ändern und absagen darf ein KI-Mitarbeiter nur Meetings aus der Tabelle *plugin zoom · Meetings*, also hier angelegte. *Zoom Check* sieht direkt vor dem Schreiben nach, ob Titel, Termin und Anmeldung stimmen (beim Anlegen nur, ob Zoom erreichbar ist); der Titel macht die Freigabe verständlich. Den Startlink des Gastgebers gibt das Werkzeug nie heraus.

**Nie doppelt:** Gleicher Titel und Beginn wird nicht zweimal angelegt, wer schon angemeldet ist, bekommt keine zweite E-Mail. Antwortet Zoom nicht eindeutig, wird nichts wiederholt.

**Teilnahme:** je Person zusammengefasst, zugeordnet über die Anmeldenummer, sonst E-Mail oder Name. Höchstens 300 Einträge je Abruf, darüber `truncated`. Kein Sprachmodell. Läufe werden nicht gespeichert.""", 380))
meeting = workflow('🎥 Zoom - Meeting', 'Legt Zoom-Meetings an, meldet Gäste an und liest Anmeldungen und Teilnahme für KI-Mitarbeiter (Plugin zoom).', n, c, callerPolicy='workflowsFromAList', callerIds='{{WORKFLOW:Autonomy Gate}}')

# ---------------- Konto ----------------
n, c = [], {}
n += [{'name': 'Every Week', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [0, -100], 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': '25 4 * * 1'}]}}},
      {'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 100], 'parameters': {'inputSource': 'passthrough'}}, read('Settings', [220, 0]),
      mine('Requests', 'account-plan.js', [440, 0]), iff('Set Up?', '={{ $json.write === true }}', [660, 0]), request('Ask Zoom', 'GET', [880, -100], pause=200), mine('Account Row', 'account-row.js', [1100, -100]), write('Save Account', 'Settings', SETTINGS_ROW, [1320, -100]),
      code('Result', "const r = $('Account Row').first().json;\nreturn [{ json: { ok: r.ok, ...r.row } }];", [1540, -100])]
link(c, 'Every Week', 'Read Settings'); chain(c, 'Start', 'Read Settings', 'Requests', 'Set Up?'); link(c, 'Set Up?', 'Ask Zoom', None); chain(c, 'Ask Zoom', 'Account Row', 'Save Account', 'Result')
n.append(note("""## 🔗 Zoom - Konto
**Funktion:** prüft die Anmeldung und liest Name, Lizenz und Teilnehmergrenze des Zoom-Kontos. Aufrufer: *Verbindung prüfen* auf der Einrichtungsseite.

**Jede Woche:** Zoom beendet eine Anmeldung, die 90 Tage lang niemand benutzt. Der wöchentliche Lauf hält sie am Leben und bemerkt eine geänderte Lizenz. Vor der Einrichtung tut er nichts. Eine Störung löscht das bekannte Konto nicht.""", 200))
account = workflow('🔗 Zoom - Konto', 'Prüft die Zoom-Anmeldung, liest Lizenz und Teilnehmergrenze und hält die Anmeldung aktiv (Plugin zoom).', n, c, callerPolicy='workflowsFromSameOwner')

# ---------------- Einrichtungsseite ----------------
n, c = [], {}
n += [{'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL, 'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/zoom', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}},
      read('Settings', [220, 0]), mine('Plan Request', 'page-plan.js', [440, 0]), switch('Route', ['describe', 'client', 'check', 'respond'], [660, 0]), mine('Describe', 'page-describe.js', [880, -300]),
      request('Save Access', 'PATCH', [880, -100], own=True, body='={{ JSON.stringify($json.request) }}'), code('Access Saved', "const p = $('Plan Request').first().json;\nreturn [{ json: { write: Number($input.first().json.statusCode) === 200, id: p.id, row: p.row } }];", [1100, -100]), iff('Access OK?', '={{ $json.write === true }}', [1320, -100]),
      write('Save State', 'Settings', SETTINGS_ROW, [1540, -150]), call('Check Account', 'Account', [880, 100]), mine('Reply', 'page-reply.js', [1760, 0]),
      {'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.4, 'position': [1980, 0], 'parameters': {'respondWith': 'json', 'responseBody': '={{ JSON.stringify($json.body) }}', 'options': {'responseCode': '={{ $json.status }}'}}}]
chain(c, 'Webhook', 'Read Settings', 'Plan Request', 'Route'); link(c, 'Route', 'Describe', 'Save Access', 'Check Account', 'Reply'); link(c, 'Describe', 'Respond'); chain(c, 'Save Access', 'Access Saved', 'Access OK?'); link(c, 'Access OK?', 'Save State', 'Reply'); link(c, 'Save State', 'Reply'); link(c, 'Check Account', 'Reply'); link(c, 'Reply', 'Respond')
n.append(note("""## 🎥 Zoom - Einrichtung
**Funktion:** Seite unter *Einstellungen → Plugins → Zoom*: Zoom-App eintragen, in n8n anmelden, Verbindung prüfen. Aufruf nur über die Portal-Fassade (Header-Auth).

**Geheimnis:** Das Client Secret geht nur in den n8n-Zugang des Plugins. Läufe werden nicht gespeichert.""", 160))
page = workflow('🎥 Zoom - Einrichtung', 'Einrichtungsseite des Plugins im Portal: Zoom-App eintragen, anmelden, Verbindung prüfen (Plugin zoom).', n, c)

plugin = {'format': 1, 'id': 'zoom', 'name': 'Zoom', 'version': VERSION, 'pluginApi': 2,
    'description': 'KI-Mitarbeiter legen Zoom-Meetings an, ändern sie, sagen sie ab und melden Gäste an, auch für Webinare als Meeting mit Anmeldung. Danach zeigen sie, wer dabei war und wer fehlte. Anmeldung bei Zoom direkt im Plugin (OAuth).',
    'requires': ['WORKFLOW:Autonomy Gate', 'CREDENTIAL:Portal Header Auth', 'CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL', 'CONFIG:Public n8n URL'],
    'access': {'internet': ['api.zoom.us', 'zoom.us'], 'coreData': ['Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)', 'n8n-API: eigenen Zoom-Zugang einrichten'],
        'notes': ['Arbeitet mit genau einem Zoom-Konto. Wer das Werkzeug hat, sieht alle Meetings dieses Kontos samt Namen und E-Mail-Adressen der Gäste.', 'Gäste anmelden löst sofort eine E-Mail von Zoom an sie aus, Absagen an alle Angemeldeten.', 'Speichert Titel, Beginn und Dauer der hier angelegten Meetings, keine Gästelisten.', 'Kein Sprachmodell, keine Modellkosten. Läufe werden nicht gespeichert.']},
    'tables': [{'key': k, 'columns': [{'name': a, 'type': t} for a, t in cols]} for k, cols in [('Settings', SETTINGS_ROW), ('Meetings', MEETING)]],
    'credentials': [{'key': 'Zoom', 'type': 'zoomOAuth2Api', 'data': {'clientId': 'not-configured', 'clientSecret': 'not-configured'}}],
    'workflows': [{'key': k, 'workflow': w} for k, w in [('Meeting', meeting), ('Account', account), ('Page', page)]],
    'tools': [tool], 'api': 'Page'}
json.dump(plugin, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('plugin.json', VERSION, os.path.getsize(OUT), 'Beschreibung', len(tool['description']))
