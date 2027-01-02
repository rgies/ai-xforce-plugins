"""Erzeugt plugins/linkedin/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
VERSION = '1.2.0'
# Version der LinkedIn-Schnittstelle (JJJJMM). LinkedIn schaltet jede nach etwa zwölf Monaten ab: rechtzeitig mit einem Update anheben.
LINKEDIN_VERSION = '202609'
src = lambda name: open(os.path.join(HERE, name), encoding='utf-8').read()
CORE = src('core.js')
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}
LINKEDIN = {'oAuth2Api': {'id': '{{PLUGIN_CREDENTIAL:LinkedIn}}', 'name': 'plugin linkedin · LinkedIn'}}
# Der n8n-eigene LinkedIn-Zugang kennt das Recht für Kennzahlen nicht, deshalb ein allgemeiner OAuth-Zugang mit festen Rechten je Produkt der App.
SCOPES = {'share': 'openid profile w_member_social', 'community': 'r_basicprofile w_member_social r_member_postAnalytics rw_organization_admin r_organization_social w_organization_social'}
OAUTH = {'grantType': 'authorizationCode', 'authUrl': 'https://www.linkedin.com/oauth/v2/authorization', 'accessTokenUrl': 'https://www.linkedin.com/oauth/v2/accessToken', 'authQueryParameters': '', 'authentication': 'body'}

SETTINGS_ROW = [('mode', 'string'), ('status', 'string'), ('statusText', 'string'), ('checkedAt', 'string'), ('connectedAt', 'string'), ('personUrn', 'string'), ('personName', 'string'), ('orgUrn', 'string'), ('orgName', 'string'), ('pages', 'string'), ('stats', 'string'),
                ('syncAt', 'string'), ('syncText', 'string'), ('profile', 'string')]
# Kontakte: Parameter der Suche als eigene Spalten (auch in n8n pflegbar), contactsRun hält den letzten Lauf und den Verbrauch des Monats.
SEARCH = [(k, 'string') for k in ('roles', 'region', 'branch', 'topics', 'exclude', 'active')] + [('amount', 'number'), ('every', 'string'), ('style', 'string'), ('about', 'string')]
PERSON = [(k, 'string') for k in ('key', 'kind', 'slug', 'name', 'role', 'company', 'place', 'text', 'post', 'link', 'eventAt', 'status', 'fit', 'reason', 'draft', 'decidedAt')]
MAILBOX = [('address', 'string'), ('host', 'string'), ('port', 'number'), ('login', 'string'), ('credentialId', 'string'), ('workflowId', 'string'), ('status', 'string'), ('statusText', 'string'), ('lastMailAt', 'string')]
NUMBERS = [(k, 'number') for k in ('impressions', 'reached', 'reactions', 'comments', 'reshares', 'saves', 'clicks', 'profileViews', 'followers')]
POST = [(k, 'string') for k in ('text', 'target', 'authorUrn', 'authorName', 'media', 'mediaTitle', 'mediaUrn', 'status', 'scheduledAt', 'attemptAt', 'publishedAt', 'urn', 'createdBy', 'approvedBy', 'error')]
cols = lambda table, *names: [c for c in table if c[0] in names]

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def mine(name, file, p, extra=''): return code(name, CORE + extra + src(file), p)
def tid(key): return {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:' + key + '}}'}
def read(key, p, name=None, where=None):
    return {'name': name or 'Read ' + key, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
            'parameters': {'operation': 'get', 'dataTableId': tid(key), **({'matchType': 'allConditions', 'filters': {'conditions': [{'keyName': k, 'condition': c, 'keyValue': v} for k, c, v in where]}} if where else {}), 'returnAll': True}}
def write(name, key, columns, p, operation='upsert', where=None):
    # upsert: die Zeile mit dieser id ändern, sonst neu anlegen (id -1 gibt es nie). update legt nie an.
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, **({'alwaysOutputData': True} if operation == 'update' else {}), 'parameters': {'operation': operation, 'dataTableId': tid(key), 'matchType': 'allConditions',
            'filters': {'conditions': [{'keyName': k, 'condition': 'eq', 'keyValue': v} for k, v in (where or [('id', '={{ $json.id }}')])]},
            'columns': {'mappingMode': 'defineBelow', 'value': {c: '={{ $json.row.' + c + ' }}' for c, _ in columns}, 'matchingColumns': [],
                        'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in columns]}, 'options': {}}}
def delete(name, key, column, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'parameters': {'operation': 'deleteRows', 'dataTableId': tid(key), 'filters': {'conditions': [{'keyName': column, 'condition': 'eq', 'keyValue': expr}]}, 'options': {}}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def switch(name, keys, p):
    return {'name': name, 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': p, 'parameters': {'rules': {'values': [
        {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
         'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in keys]}, 'options': {}}}
def request(name, method, url, p, body=None, own=False, pause=0, binary=False):
    """HTTP bei LinkedIn (own=False) oder an der n8n-API; Fehler kommen als Ausgabe zurück, nie eine Weiterleitung."""
    auth = {'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'n8nApi'} if own else {'authentication': 'genericCredentialType', 'genericAuthType': 'oAuth2Api'}
    headers = {} if own or binary else {'sendHeaders': True, 'headerParameters': {'parameters': [{'name': 'LinkedIn-Version', 'value': LINKEDIN_VERSION}, {'name': 'X-Restli-Protocol-Version', 'value': '2.0.0'}]}}
    payload = {'sendBody': True, 'contentType': 'binaryData', 'inputDataFieldName': 'data'} if binary else {'sendBody': True, 'specifyBody': 'json', 'jsonBody': body} if body else {}
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': N8N if own else LINKEDIN,
            'parameters': {'method': method, 'url': url, **auth, **headers, **payload, 'options': {'timeout': 60000 if binary else 30000, 'redirect': {'redirect': {'followRedirects': False}}, **({'batching': {'batch': {'batchSize': 1, 'batchInterval': pause}}} if pause else {}),
                           'response': {'response': {'fullResponse': True, 'neverError': True, 'responseFormat': 'text' if binary else 'json'}}}}}
def call(name, workflow, p, mode='each', wait=True, **more):
    # Eigene Workflows nur als Ausdruck: Beim Installieren veröffentlicht der Kern alle zugleich, n8n prüft feste Verweise aber sofort.
    value = '{{' + workflow + '}}'
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.2, 'position': p, **more, 'parameters': {'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': value if workflow.startswith('WORKFLOW:') else "={{ '" + value + "' }}"},
            'workflowInputs': {'mappingMode': 'autoMapInputData', 'value': {}, 'matchingColumns': [], 'schema': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False}, 'mode': mode, 'options': {'waitForSubWorkflow': wait}}}
def passthrough(name, p): return {'name': name, 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': p, 'parameters': {'inputSource': 'passthrough'}}
def cron(name, expression, p): return {'name': name, 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': p, 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': expression}]}}}
def config(p, **values):
    return {'name': 'Configuration', 'type': 'n8n-nodes-base.set', 'typeVersion': 3.4, 'position': p, 'parameters': {'mode': 'manual', 'includeOtherFields': True, 'assignments': {'assignments': [
        {'id': 'cfg-' + k, 'name': k, 'value': v, 'type': 'string' if isinstance(v, str) else 'number'} for k, v in values.items()]}, 'options': {}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
def chain(c, *names):
    for a, b in zip(names, names[1:]): link(c, a, b)
def note(text, h): return {'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -h - 80], 'parameters': {'width': 900, 'height': h, 'content': text}}

SETTINGS = {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'saveManualExecutions': False}
OWN = {**SETTINGS, 'callerPolicy': 'workflowsFromSameOwner'}
GATED = {**SETTINGS, 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}
def workflow(name, description, nodes, connections, settings): return {'name': name, 'description': description, 'nodes': nodes, 'connections': connections, 'settings': settings}
def param(name, desc, default=''): return {'name': name, 'type': 'number' if default == 0 else 'string', 'description': desc, 'default': default}
def start(params): return {'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0], 'parameters': {'workflowInputs': {'values': [{'name': p['name'], **({'type': 'number'} if p['type'] == 'number' else {})} for p in params] + [{'name': 'mcpContextHeader'}, {'name': 'xforce', 'type': 'object'}]}}}

# ---------------- Werkzeug: Beitrag veröffentlichen ----------------
PUBLISH = [
    param('text', 'Vollständiger Beitragstext, so wie er erscheinen soll, höchstens 3000 Zeichen. #Wort wird zum Hashtag. Keine Formatierung mit Sternchen.'),
    param('channel', 'profil (Standard) oder unternehmensseite', 'profil'),
    param('media', 'Bild (PNG, JPEG) oder Karussell (PDF) als Smart-File-Referenz asset:UUID aus diesem Auftrag; leer = nur Text'),
    param('mediaTitle', 'Bei PDF der sichtbare Titel des Karussells, bei einem Bild die Bildbeschreibung'),
    param('publishAt', 'Termin in Ortszeit, JJJJ-MM-TT HH:MM; leer = sofort nach der Freigabe'),
]
tool_publish = {'name': 'LinkedIn_Post_Publish', 'workflow': 'Publish Tool', 'effect': 'external', 'params': PUBLISH,
    'description': """Veröffentlicht einen Beitrag auf LinkedIn, sofort oder zu einem Termin, nach Freigabe durch einen Menschen.

Nur aufrufen, wenn der Auftraggeber die Veröffentlichung des vorgelegten Textes verlangt; der Auftrag, einen Beitrag zu schreiben, ist kein Veröffentlichungswunsch. Text, Ziel, Datei und Termin exakt wie abgestimmt übergeben.

Formate: nur Text, Text mit einem Bild oder Text mit einem Karussell (PDF, je Seite eine Karte). Links gehören in den Text. Videos gehen nicht.

Antwort:
- approval_requested: liegt zur Freigabe, noch NICHT veröffentlicht. Nicht erneut aufrufen.
- status draft: liegt als Entwurf im Portal unter LinkedIn, ein Mensch gibt dort frei. NICHT veröffentlicht.
- status scheduled: geht zum genannten Termin online.
- status published: ist online, url weitergeben.
- status unclear oder failed: Ursache nennen, nie selbst wiederholen.

Grenzen: kein Bearbeiten oder Löschen veröffentlichter Beiträge, keine Kommentare, keine Nachrichten.""",
    'display': {'version': 1, 'action': 'einen Beitrag auf LinkedIn veröffentlichen', 'fields': [{'label': 'Text', 'path': 'text'}, {'label': 'Ziel', 'path': 'channel'}, {'label': 'Datei', 'path': 'media'}, {'label': 'Titel der Datei', 'path': 'mediaTitle'}, {'label': 'Termin', 'path': 'publishAt'}]}}
tn, tc = [], {}
tn += [start(PUBLISH), read('Settings', [220, 0]), read('Posts', [440, 0]), mine('Plan', 'tool-plan.js', [660, 0]), switch('Route', ['media', 'save', 'respond'], [880, 0]),
       code('Fetch Request', "const p = $('Plan').first().json;\nreturn [{ json: { operation: 'fetch', mcpContextHeader: p.mcpContextHeader, assetId: p.asset } }];", [1100, -200]), call('Fetch File', 'WORKFLOW:Plugin Files', [1320, -200], 'once', onError='continueRegularOutput'),
       mine('Check File', 'tool-file.js', [1540, -200]), iff('File OK?', '={{ $json.ok === true }}', [1760, -200]), request('Start Upload', 'POST', '={{ $json.url }}', [1980, -300], '={{ JSON.stringify($json.request) }}'),
       mine('Check Upload', 'tool-upload.js', [2200, -300]), iff('Upload Ready?', '={{ $json.ok === true }}', [2420, -300]), request('Upload File', 'PUT', '={{ $json.uploadUrl }}', [2640, -400], binary=True),
       mine('Post Row', 'tool-row.js', [2860, 0]), iff('Row OK?', '={{ $json.ok === true }}', [3080, 0]), write('Save Post', 'Posts', cols(POST, 'text', 'target', 'authorUrn', 'authorName', 'media', 'mediaTitle', 'mediaUrn', 'status', 'scheduledAt', 'createdBy', 'approvedBy', 'error'), [3300, -100]),
       code('Publish Request', "const p = $('Plan').first().json;\nreturn [{ json: { write: p.mode === 'now', document: $('Post Row').first().json.row.media === 'document', postId: Number($('Save Post').first().json.id) } }];", [3520, -100]), iff('Publish?', '={{ $json.write === true }}', [3740, -100]),
       iff('Document?', '={{ $json.document === true }}', [3960, -200]), {'name': 'Let LinkedIn Process', 'type': 'n8n-nodes-base.wait', 'typeVersion': 1.1, 'position': [4180, -300], 'parameters': {'amount': 12}},
       call('Publish Now', 'PLUGIN_WORKFLOW:Publish', [4400, -200], onError='continueRegularOutput'), mine('Result', 'tool-result.js', [4620, 0])]
chain(tc, 'Start', 'Read Settings', 'Read Posts', 'Plan', 'Route'); link(tc, 'Route', 'Fetch Request', 'Post Row', 'Result'); chain(tc, 'Fetch Request', 'Fetch File', 'Check File', 'File OK?'); link(tc, 'File OK?', 'Start Upload', 'Result')
chain(tc, 'Start Upload', 'Check Upload', 'Upload Ready?'); link(tc, 'Upload Ready?', 'Upload File', 'Result'); chain(tc, 'Upload File', 'Post Row', 'Row OK?'); link(tc, 'Row OK?', 'Save Post', 'Result'); chain(tc, 'Save Post', 'Publish Request', 'Publish?')
link(tc, 'Publish?', 'Document?', 'Result'); link(tc, 'Document?', 'Let LinkedIn Process', 'Publish Now'); chain(tc, 'Let LinkedIn Process', 'Publish Now', 'Result')
tn.append(note("""## 📣 LinkedIn - Beitrag vorlegen
**Funktion:** Ziel des Werkzeugs `LinkedIn_Post_Publish` (Plugin linkedin), Aufruf nur über das Autonomy Gate, Wirkung nach außen.

**Immer ein Mensch:** LinkedIn untersagt, KI-Texte ohne Beteiligung eines Menschen zu veröffentlichen. Gesendet oder geplant wird deshalb nur, wenn das Gate eine erteilte Freigabe meldet (`xforce.approved`). Ohne sie, also auf Autonomiestufe 5, entsteht ein Entwurf unter *LinkedIn → Entwürfe und Termine*. Kommt die Freigabe mehr als eine Stunde nach dem Termin, ebenfalls.

**Datei:** kommt über *Plugin Files* aus dem Auftrag und geht sofort zu LinkedIn (dort für niemanden sichtbar), weil Dateien eines Auftrags später nicht mehr erreichbar sind. Der Zugang geht nur an Adressen von LinkedIn.

**Doppelte:** Denselben Text für dasselbe Ziel gibt es nur einmal. Senden übernimmt *LinkedIn - Senden*. Kein Sprachmodell. Läufe werden nicht gespeichert.""", 360))
publish_tool = workflow('📣 LinkedIn - Beitrag vorlegen', 'Nimmt Beiträge von KI-Mitarbeitern an und veröffentlicht oder plant sie nach Freigabe (Plugin linkedin).', tn, tc, GATED)

# ---------------- Senden ----------------
pn, pc = [], {}
pn += [passthrough('Start', [0, 0]), read('Settings', [220, 0]), read('Posts', [440, 0], 'Read Post', [('id', 'eq', "={{ Number($('Start').first().json.postId) }}")]), mine('Plan', 'publish-plan.js', [660, 0]), iff('Send?', '={{ $json.write === true }}', [880, 0]), request('Who Am I', 'GET', '={{ $json.login }}', [880, -300]), mine('Login', 'publish-login.js', [1100, -300]), iff('Logged In?', '={{ $json.write === true }}', [1320, -300]),
       write('Claim', 'Posts', cols(POST, 'status', 'attemptAt', 'error'), [1100, -100], 'update', [('id', '={{ $json.id }}'), ('status', '={{ $json.from }}')]),
       code('Claimed', "// Genau eine geänderte Zeile heißt: Dieser Lauf darf senden. Sonst war ein anderer schneller.\nreturn [{ json: { write: Number($input.first().json.id) === Number($('Plan').first().json.id), body: $('Plan').first().json.body } }];", [1320, -100]), iff('Mine?', '={{ $json.write === true }}', [1540, -100]),
       request('Create Post', 'POST', 'https://api.linkedin.com/rest/posts', [1760, -200], '={{ JSON.stringify($json.body) }}'), mine('Evaluate', 'publish-apply.js', [1980, -200]),
       write('Save Result', 'Posts', cols(POST, 'status', 'urn', 'publishedAt', 'scheduledAt', 'error'), [2200, -200], 'update'),
       iff('Mark Failed?', '={{ $json.fail === true }}', [1100, 160]), write('Save Failure', 'Posts', cols(POST, 'status', 'attemptAt', 'error'), [1320, 160], 'update'),
       mine('Result', "publish-result.js", [2420, 0])]
chain(pc, 'Start', 'Read Settings', 'Read Post', 'Plan', 'Send?'); link(pc, 'Send?', 'Who Am I', 'Mark Failed?'); chain(pc, 'Who Am I', 'Login', 'Logged In?'); link(pc, 'Logged In?', 'Claim', 'Save Failure'); chain(pc, 'Claim', 'Claimed', 'Mine?'); link(pc, 'Mine?', 'Create Post', 'Result'); chain(pc, 'Create Post', 'Evaluate', 'Save Result', 'Result'); link(pc, 'Mark Failed?', 'Save Failure', 'Result'); link(pc, 'Save Failure', 'Result')
pn.append(note("""## 📣 LinkedIn - Senden
**Funktion:** sendet genau einen gespeicherten Beitrag an LinkedIn. Aufrufer: *Beitrag vorlegen*, die Portalseite und *Termine*.

**Probe:** *Who Am I* fragt zuerst, ob die Anmeldung gilt. Scheitert das, ist sicher nichts gesendet; ein Termin bleibt dann stehen und wird jede Stunde erneut versucht.\n\n**Nie doppelt:** *Claim* setzt den Stand nur dann auf `publishing`, wenn er noch unverändert ist; nur dieser Lauf sendet. Ein eindeutiges Nein von LinkedIn wird `failed` und lässt sich im Portal wiederholen. Ohne eindeutige Antwort wird der Beitrag `unclear`: Dann sieht ein Mensch nach, automatisch wiederholt wird nie.

**Text:** LinkedIn liest Klammern, Unterstriche und andere Zeichen als Formatierung und schneidet sonst ab; sie werden maskiert, `#Wort` bleibt ein Hashtag.""", 320))
publish = workflow('📣 LinkedIn - Senden', 'Sendet einen freigegebenen Beitrag genau einmal an LinkedIn und hält das Ergebnis fest (Plugin linkedin).', pn, pc, OWN)

# ---------------- Termine ----------------
dn, dc = [], {}
dn += [cron('Every 5 Minutes', '*/5 * * * *', [0, 0]), read('Posts', [220, 0], 'Read Scheduled', [('status', 'eq', 'scheduled')]),
       code('Due', "return $('Read Scheduled').all().map(x => x.json).filter(p => p.id !== undefined && Date.parse(p.scheduledAt) <= Date.now() && !(p.error && Date.now() - Date.parse(p.attemptAt) < 3600000)).sort((a, c) => String(a.scheduledAt).localeCompare(String(c.scheduledAt))).map(p => ({ json: { postId: Number(p.id), due: true } }));", [440, 0]), call('Publish Due', 'PLUGIN_WORKFLOW:Publish', [660, 0], onError='continueRegularOutput')]
chain(dc, 'Every 5 Minutes', 'Read Scheduled', 'Due', 'Publish Due')
dn.append(note("""## 📣 LinkedIn - Termine
**Funktion:** sieht alle fünf Minuten nach, ob ein freigegebener Beitrag fällig ist, und übergibt ihn an *LinkedIn - Senden*. Ein Termin, der mehr als zwölf Stunden zurückliegt (System stand still), wird nicht nachgeholt, sondern als verpasst gemeldet.""", 160))
due = workflow('📣 LinkedIn - Termine', 'Veröffentlicht freigegebene LinkedIn-Beiträge zu ihrem Termin (Plugin linkedin).', dn, dc, OWN)

# ---------------- Konto ----------------
an, ac = [], {}
an += [passthrough('Start', [0, 0]), read('Settings', [220, 0]), mine('Requests', 'account-plan.js', [440, 0]), request('Ask LinkedIn', 'GET', '={{ $json.url }}', [660, 0], pause=200), mine('Pages', 'account-pages.js', [880, 0]), iff('Any Page?', '={{ $json.write === true }}', [1100, 0]), request('Page Names', 'GET', '={{ $json.url }}', [1320, -100], pause=200),
       {**request('List Access', 'GET', "={{ '{{CONFIG:n8n API Base URL}}'.replace(/\\/$/, '') + '/credentials?limit=250' }}", [1540, 0], own=True), 'executeOnce': True}, mine('Account Row', 'account-row.js', [1760, 0]), write('Save Account', 'Settings', cols(SETTINGS_ROW, 'status', 'statusText', 'checkedAt', 'connectedAt', 'personUrn', 'personName', 'orgUrn', 'orgName', 'pages', 'stats'), [1980, 0]),
       code('Result', "const r = $('Account Row').first().json;\nreturn [{ json: { ok: r.ok, ...r.row } }];", [2200, 0])]
chain(ac, 'Start', 'Read Settings', 'Requests', 'Ask LinkedIn', 'Pages', 'Any Page?'); link(ac, 'Any Page?', 'Page Names', 'List Access'); chain(ac, 'Page Names', 'List Access', 'Account Row', 'Save Account', 'Result')
an.append(note("""## 🔗 LinkedIn - Konto
**Funktion:** prüft die Anmeldung, liest Name und verwaltete Unternehmensseiten und probiert, ob die App Kennzahlen lesen darf. Aufrufer: *Verbindung prüfen* auf der Einrichtungsseite und jede Nacht *LinkedIn - Kennzahlen*.

**Ablauf der Anmeldung:** LinkedIn beendet sie nach 60 Tagen. Wann angemeldet wurde, sagt das Änderungsdatum des n8n-Zugangs (*List Access*); Geheimnisse liefert die n8n-API dabei nie. Eine Störung löscht das bekannte Konto nicht.""", 220))
account = workflow('🔗 LinkedIn - Konto', 'Prüft die LinkedIn-Anmeldung und liest Profil, Unternehmensseiten und Rechte (Plugin linkedin).', an, ac, OWN)

# ---------------- Kennzahlen ----------------
sn, sc = [], {}
sn += [cron('Every Night', '40 5 * * *', [0, -100]), passthrough('Start', [0, 100]), code('Start Or Schedule', "// Von der Portalseite mit manual und optional postId, nachts ohne Eingabe.\nconst j = $input.first().json;\nreturn [{ json: { manual: j.manual === true, postId: Number(j.postId ?? 0) } }];", [220, 0]), config([440, 0], maxPosts=8), iff('Whole Run?', '={{ !$json.postId }}', [550, 200]), call('Check Account', 'PLUGIN_WORKFLOW:Account', [660, 0], 'once', onError='continueRegularOutput'),
       read('Settings', [880, 0]), read('Posts', [1100, 0]), mine('Plan Requests', 'stats-plan.js', [1320, 0]), iff('Anything Due?', '={{ $json.write === true }}', [1540, 0]), request('Ask LinkedIn', 'GET', '={{ $json.url }}', [1760, -100], pause=300), mine('Evaluate', 'stats-apply.js', [1980, -100]),
       code('Settings Row', "return [{ json: $('Evaluate').first().json.settings }];", [2200, -100]), write('Save Sync', 'Settings', cols(SETTINGS_ROW, 'syncAt', 'syncText', 'profile'), [2420, -100], 'update'),
       code('Rows', "const l = $('Evaluate').first().json.items;\nreturn l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];", [2640, -100]), iff('Any Numbers?', '={{ $json.write === true }}', [2860, -100]),
       write('Save Day', 'Metrics', [('postId', 'number'), ('day', 'string')] + NUMBERS, [3080, -200], where=[('postId', '={{ $json.postId }}'), ('day', '={{ $json.day }}')]),
       code('Post Rows', "return $('Evaluate').first().json.items.map(x => ({ json: { id: x.postId, row: { ...x.row, metricsAt: x.metricsAt } } }));", [3300, -200]), write('Save Latest', 'Posts', NUMBERS + [('metricsAt', 'string')], [3520, -200], 'update'),
       code('Result', "const e = $('Evaluate').isExecuted ? $('Evaluate').first().json : null;\nreturn [{ json: e ? { ok: true, updated: e.updated, errors: e.errors, text: e.settings.row.syncText } : { ok: true, updated: 0, errors: 0, text: '' } }];", [3740, 0])]
for n in sn:
    if n['name'] == 'Save Day':
        n['parameters']['columns']['value'].update({'postId': '={{ $json.postId }}', 'day': '={{ $json.day }}'})
link(sc, 'Every Night', 'Start Or Schedule'); chain(sc, 'Start', 'Start Or Schedule', 'Configuration', 'Whole Run?'); link(sc, 'Whole Run?', 'Check Account', 'Read Settings'); chain(sc, 'Check Account', 'Read Settings', 'Read Posts', 'Plan Requests', 'Anything Due?'); link(sc, 'Anything Due?', 'Ask LinkedIn', 'Result'); chain(sc, 'Ask LinkedIn', 'Evaluate', 'Settings Row', 'Save Sync', 'Rows', 'Any Numbers?')
link(sc, 'Any Numbers?', 'Save Day', 'Result'); chain(sc, 'Save Day', 'Post Rows', 'Save Latest', 'Result')
sn.append(note("""## 📈 LinkedIn - Kennzahlen
**Funktion:** holt jede Nacht um 5:40 Uhr die Zahlen der eigenen Beiträge und des ganzen Profils (letzte 28 Tage), je Beitrag und Tag ein Stand in *plugin linkedin · Metrics*, der letzte auch in *Posts*. Kein Sprachmodell.

**Sparsam:** Neue LinkedIn-Apps dürfen je Konto nur 100 Abrufe am Tag, je Beitrag im Profil sind neun nötig. Deshalb: Beiträge der letzten 14 Tage täglich, bis 90 Tage alle 3 Tage, danach alle 14 Tage, nach einem Jahr nicht mehr. Unternehmensseiten brauchen nur ein bis zwei Abrufe für bis zu 50 Beiträge.

**Configuration:** `maxPosts` (Beiträge des Profils je Lauf; nach Freigabe des „Standard Tier“ durch LinkedIn darf der Wert höher sein).

**Grenzen:** nur Summen, nie Personen. Ein fehlgeschlagener Abruf lässt den alten Wert stehen und erscheint auf der Einrichtungsseite.""", 340))
stats = workflow('📈 LinkedIn - Kennzahlen', 'Holt jede Nacht die Kennzahlen der eigenen LinkedIn-Beiträge und speichert den Tagesstand (Plugin linkedin).', sn, sc, OWN)

# ---------------- Werkzeug: Kennzahlen lesen ----------------
STATS = [param('days', 'Beiträge der letzten x Tage, 0 = 30, höchstens 365', 0), param('limit', 'Höchstens so viele Beiträge, neueste zuerst, 0 = 10, höchstens 25', 0), param('channel', 'Nur profil oder nur unternehmensseite; leer = beide')]
tool_stats = {'name': 'LinkedIn_Stats_Read', 'workflow': 'Stats Tool', 'effect': 'read', 'params': STATS,
    'description': """Liest die Kennzahlen der eigenen LinkedIn-Beiträge.

Je Beitrag: Aufrufe, erreichte Personen, Reaktionen, Kommentare, Reposts, Gespeichert, Link-Klicks, Profilaufrufe, neue Follower, Interaktionsrate, dazu der Zuwachs der letzten 7 Tage, Format, Datum, Textanfang und Link. Außerdem Summen und die Zahlen des ganzen Profils der letzten 28 Tage.

lastYear (ab zehn Beiträgen, unabhängig von days): übliche Aufrufe, die Beiträge mit den meisten und wenigsten Aufrufen und mit viel Interaktion, jeweils mit Textanfang. Vor einem neuen Beitrag als Anregung für Thema, Einstieg und Form nutzen, nicht als Beweis und nicht zum Kopieren.

Regeln: Fehlende Werte sind unbekannt, nicht null. Beiträge verschiedenen Alters nicht direkt vergleichen; Aussagen über Muster erst ab etwa zehn Beiträgen und als Vermutung kennzeichnen. asOf ist der Stand der Zahlen, sie kommen einmal am Tag.

Grenzen: nur eigene Beiträge, die hier veröffentlicht oder zum Verfolgen eingetragen wurden. Wer reagiert oder kommentiert hat, ist nicht enthalten."""}
rn, rc = [], {}
rn += [start(STATS), read('Settings', [220, 0]), read('Posts', [440, 0]), read('Metrics', [660, 0]), mine('Result', 'stats-tool.js', [880, 0])]
chain(rc, 'Start', 'Read Settings', 'Read Posts', 'Read Metrics', 'Result')
rn.append(note("""## 📈 LinkedIn - Kennzahlen lesen
**Funktion:** Ziel des Werkzeugs `LinkedIn_Stats_Read` (Plugin linkedin), Aufruf nur über das Autonomy Gate, Wirkung lesen. Liest nur gespeicherte Stände, kein Abruf bei LinkedIn, kein Sprachmodell.

**Vergleich (`lastYear`):** übliche Aufrufe (Median) und je Ziel die stärksten, schwächsten und meistdiskutierten Beiträge des letzten Jahres, berechnet ohne Sprachmodell.

**Daten:** Summen der eigenen Beiträge, keine Personen. Läufe von außen (`xforce.external`) bekommen nichts.""", 180))
stats_tool = workflow('📈 LinkedIn - Kennzahlen lesen', 'Liefert KI-Mitarbeitern die gespeicherten Kennzahlen der eigenen LinkedIn-Beiträge (Plugin linkedin).', rn, rc, GATED)

# ---------------- Kontakte: Vorschläge, Kommentare, Likes, Follower ----------------
COMMON = src('contacts-common.js')
def kin(name, file, p): return code(name, CORE + COMMON + src(file), p)
def reads(names, x=220, y=0): return [read(n, [x + 220 * i, y], 'Read ' + n) for i, n in enumerate(names)]
kn, kc = [], {}
kn += [cron('Every Morning', '20 6 * * *', [0, -100]), passthrough('Start', [0, 100]),
       code('Start Or Schedule', """// Von der Seite mit manual, paste oder rewrite, nach einer neuen LinkedIn-Mail mit live, morgens ohne Eingabe.
const j = $input.first().json, l = Array.isArray(j.paste?.lines) ? j.paste.lines : [];
return [{ json: { manual: j.manual === true, live: j.live === true, rewrite: j.rewrite === true, paste: l.length ? { path: String(j.paste.path ?? ''), lines: l } : null } }];""", [220, 0]),
       *reads(['Settings', 'People'], 440), kin('Plan', 'contacts-plan.js', [880, 0]), iff('Anything To Do?', '={{ $json.write === true }}', [1100, 0]), write('Mark Start', 'Settings', [('contactsRun', 'string')], [1320, -100]),
       code('Searches', "const l = $('Plan').first().json.searches;\nreturn l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];", [1540, -100]), iff('Any Search?', '={{ $json.write === true }}', [1760, -100]),
       call('Web Search', 'WORKFLOW:Web Search', [1980, -200], onError='continueRegularOutput'), {**kin('Plan Rating', 'contacts-rate.js', [2200, -100])},
       iff('Anything To Rate?', '={{ $json.write === true }}', [2420, -100]), code('Requests', "return $('Plan Rating').first().json.calls.map(c => ({ json: c.request }));", [2640, -200]), call('Rate People', 'WORKFLOW:Model Text', [2860, -200], onError='continueRegularOutput'),
       kin('Evaluate', 'contacts-apply.js', [3080, -100]), code('Person Rows', "const l = $('Evaluate').first().json.items;\nreturn l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];", [3300, -100]), iff('Any Person?', '={{ $json.write === true }}', [3520, -100]),
       write('Save People', 'People', PERSON, [3740, -200]), code('Run Row', "return [{ json: { id: Number($('Mark Start').first().json.id), row: $('Evaluate').first().json.settings.row } }];", [3960, -100]), write('Save Run', 'Settings', [('contactsRun', 'string')], [4180, -100]),
       code('Result', "const e = $('Evaluate').isExecuted ? $('Evaluate').first().json : null, p = $('Plan').first().json;\nreturn [{ json: e ? { ok: e.ok, added: e.added, text: e.text } : { ok: true, added: 0, text: '', reason: p.reason } }];", [4400, 0]),
       # Aufräumen und Postfach prüfen laufen jeden Morgen, auch wenn die Suche aus ist.
       read('People', [220, 400], 'Read Old'), kin('Old Rows', 'contacts-old.js', [440, 400]), delete('Delete Old', 'People', 'id', '={{ $json.id }}', [660, 400]),
       read('Mailbox', [220, 600]), code('Mailbox Again', "return $('Read Mailbox').all().some(x => x.json.id !== undefined) ? [{ json: { action: 'check' } }] : [];", [440, 600]), call('Check Mailbox', 'PLUGIN_WORKFLOW:Mailbox', [660, 600], onError='continueRegularOutput')]
kc['Every Morning'] = {'main': [[{'node': n, 'type': 'main', 'index': 0} for n in ('Start Or Schedule', 'Read Old', 'Read Mailbox')]]}
chain(kc, 'Start', 'Start Or Schedule', 'Read Settings', 'Read People', 'Plan', 'Anything To Do?'); link(kc, 'Anything To Do?', 'Mark Start', 'Result'); chain(kc, 'Mark Start', 'Searches', 'Any Search?'); link(kc, 'Any Search?', 'Web Search', 'Plan Rating'); chain(kc, 'Web Search', 'Plan Rating', 'Anything To Rate?'); link(kc, 'Anything To Rate?', 'Requests', 'Evaluate')
chain(kc, 'Requests', 'Rate People', 'Evaluate', 'Person Rows', 'Any Person?'); link(kc, 'Any Person?', 'Save People', 'Run Row'); chain(kc, 'Save People', 'Run Row', 'Save Run', 'Result'); chain(kc, 'Read Old', 'Old Rows', 'Delete Old'); chain(kc, 'Read Mailbox', 'Mailbox Again', 'Check Mailbox')
kn.append(note("""## 👥 LinkedIn - Kontakte
**Funktion:** füllt die Seite *Kontakte*. Aufrufer: morgens um 6:20 Uhr im eingestellten Takt, *Jetzt aktualisieren*, Übernommenes von der Seite und neue LinkedIn-Mails (*Mail-Eingang*).

**Vorschläge:** *Web Search* (Kern) sucht öffentliche Profile auf linkedin.com nach den Parametern in *Settings*, je Suche mit anderen Funktionen und Themen. *Rate People* (*Model Text*, Systemmodell *Schnell*) wählt aus, begründet und entwirft eine erste Nachricht. *Evaluate* übernimmt nur Profile, deren Adresse die Suche geliefert hat. Aufgefüllt wird bis zur eingestellten Zahl: Liegen alle noch offen, wird nicht gesucht.

**Likes, Kommentare, Follower:** ein Aufruf für alle neuen zusammen.

**Texte:** Anrede mit Bezug zur Person, ein Satz aus *Worum es mir geht*, eine Frage. Wer diese Angabe oder den Stil ändert, löst einen Aufruf aus, der alle offenen Texte neu schreibt.

**Kosten:** je Suche rund 3,5 US-Cent, je Auswertung unter 1 US-Cent. Takt „aus“: kein Aufruf ohne Klick.

**Datenschutz:** Erledigte und abgelehnte Zeilen behalten nur Name und Profil gegen erneutes Auftauchen. Nach 90 Tagen wird gelöscht, bei Vorschlägen nach einem Jahr. Läufe dieses Workflows werden nicht gespeichert, die der Websuche schon. Es wird nichts bei LinkedIn aufgerufen oder gesendet.""", 440))
contacts = workflow('👥 LinkedIn - Kontakte', 'Schlägt neue LinkedIn-Kontakte vor und schätzt Likes, Kommentare und Follower ein (Plugin linkedin).', kn, kc, OWN)

# ---------------- Mail-Eingang ----------------
en, ec = [], {}
en += [passthrough('Start', [0, 0]), *reads(['Mailbox', 'People', 'Settings']), code('Last Mail', "const b = $('Read Mailbox').first().json;\nreturn b.id === undefined ? [] : [{ json: { id: Number(b.id), row: { lastMailAt: new Date().toISOString(), status: 'ok', statusText: '' } } }];", [880, 0]), write('Save Last Mail', 'Mailbox', cols(MAILBOX, 'lastMailAt', 'status', 'statusText'), [1100, 0], 'update'),
       kin('Sort Mails', 'mail-intake.js', [1320, 0]), write('Save Notices', 'People', PERSON, [1540, 0]), code('Live', "return [{ json: { live: true } }];", [1760, 0]), call('Rate Now', 'PLUGIN_WORKFLOW:Contacts', [1980, 0], 'once', wait=False)]
chain(ec, 'Start', 'Read Mailbox', 'Read People', 'Read Settings', 'Last Mail', 'Save Last Mail', 'Sort Mails', 'Save Notices', 'Live', 'Rate Now')
en.append(note("""## 📥 LinkedIn - Mail-Eingang
**Funktion:** nimmt die Benachrichtigungen von linkedin.com aus dem verbundenen Postfach entgegen und merkt vor, wer einen eigenen Beitrag kommentiert oder mit „Gefällt mir“ markiert hat oder neu folgt. Andere LinkedIn-Mails werden verworfen und nicht gespeichert. Kein Sprachmodell; die Einschätzung übernimmt *LinkedIn - Kontakte*, solange der Takt nicht aus ist.

**Echtheit:** nur Absender unter linkedin.com, nie bei `dmarc=fail`. Adressen werden aus den Kennungen neu gebildet, Anmelde-Kennungen aus der E-Mail landen nirgends.""", 220))
intake = workflow('📥 LinkedIn - Mail-Eingang', 'Merkt aus LinkedIn-Mails vor, wer eigene Beiträge kommentiert oder mag oder neu folgt (Plugin linkedin).', en, ec, OWN)

# ---------------- Postfach ----------------
bn, bc = [], {}
bn += [passthrough('Start', [0, 0]), config([220, 0], n8nApiBaseUrl='{{CONFIG:n8n API Base URL}}'), read('Mailbox', [440, 0]), mine('Plan', 'mailbox-plan.js', [660, 0]), switch('Route', ['save', 'check', 'remove', 'respond'], [880, 0]),
       request('Save Access', '={{ $json.method }}', '={{ $json.url }}', [1100, -200], '={{ JSON.stringify($json.request) }}', own=True),
       code('Access', """const p = $('Plan').first().json, r = $('Save Access').isExecuted ? $('Save Access').first().json : null, id = r ? r.body?.id : p.box.credentialId;
return [{ json: { write: !r || (Number(r.statusCode) === 200 && /^[A-Za-z0-9]{1,64}$/.test(String(id ?? ''))), credentialId: String(id ?? ''), base: $('Configuration').first().json.n8nApiBaseUrl.replace(/\\/$/, '') } }];""", [1320, 0]), iff('Access Saved?', '={{ $json.write === true }}', [1540, 0]),
       request('Test Access', 'POST', "={{ $json.base + '/credentials/' + ($json.credentialId || 'none') + '/test' }}", [1760, -100], own=True),
       code('Login', """// Neues Postfach mit falschen Zugangsdaten: nichts zurücklassen. Bestehendes: Störung anzeigen, Lese-Workflow unangetastet lassen.
const p = $('Plan').first().json, r = $input.first().json, ok = Number(r.statusCode) === 200 && r.body?.status === 'OK', detail = String(r.body?.message ?? '').replace(/\\s+/g, ' ').replace(/^Command failed\\.?$/i, '').slice(0, 160), b = p.box;
return [{ json: { ok, write: ok || !p.created, undo: !ok && p.created, statusText: ok ? '' : 'Anmeldung fehlgeschlagen' + (detail ? ': ' + detail : ''),
  id: Number(b.id), row: { address: b.address, host: b.host, port: Number(b.port), login: b.login, credentialId: $('Access').first().json.credentialId, workflowId: b.workflowId || '', status: ok ? 'ok' : 'failed', statusText: ok ? '' : 'Anmeldung fehlgeschlagen' } } }];""", [1980, -100]), iff('Keep?', '={{ $json.write === true }}', [2200, -100]),
       request('Undo Access', 'DELETE', "={{ $('Access').first().json.base + '/credentials/' + $('Access').first().json.credentialId }}", [2420, 100], own=True), write('Save Mailbox', 'Mailbox', [c for c in MAILBOX if c[0] != 'lastMailAt'], [2420, -200]), code('Reader Needed?', "return [{ json: { write: $('Login').first().json.ok } }];", [2640, -200]), iff('Login OK?', '={{ $json.write === true }}', [2860, -200]),
       request('Get Reader', 'GET', "={{ $('Plan').first().json.workflowUrl }}", [3080, -300], own=True), code('Plan Reader', src('mailbox-reader.js'), [3300, -300]), iff('Write Reader?', '={{ $json.write === true }}', [3520, -300]), request('Write Reader', '={{ $json.method }}', '={{ $json.url }}', [3740, -400], '={{ JSON.stringify($json.body) }}', own=True),
       code('Reader Id', "const r = $input.first().json, id = String(r.body?.id ?? '');\nreturn [{ json: { id, url: $('Access').first().json.base + '/workflows/' + (/^[A-Za-z0-9]{1,64}$/.test(id) && Number(r.statusCode) === 200 ? id : 'none') + '/activate' } }];", [3960, -400]), request('Activate Reader', 'POST', '={{ $json.url }}', [4180, -400], own=True),
       code('Reader State', """const saved = $('Save Mailbox').first().json, r = $input.first().json, ok = Number(r.statusCode) === 200 && r.body?.active === true;
return [{ json: { id: Number(saved.id), row: { workflowId: $('Reader Id').first().json.id || saved.workflowId || '', status: ok ? 'ok' : 'failed', statusText: ok ? '' : 'Lesen nicht gestartet' } } }];""", [4400, -400]), write('Save Reader', 'Mailbox', cols(MAILBOX, 'workflowId', 'status', 'statusText'), [4620, -400], 'update'),
       {'name': 'Reader Failed', 'type': 'n8n-nodes-base.errorTrigger', 'typeVersion': 1, 'position': [0, 600], 'parameters': {}}, read('Mailbox', [220, 600], 'Read Failed'),
       code('Failure', """// n8n meldet hier, wenn das Lesen ausfällt; mit der nächsten E-Mail oder der Prüfung am Morgen gilt es als behoben.
const j = $('Reader Failed').first().json, id = String(j.workflow?.id ?? ''), box = $input.all().map(x => x.json).find(b => b.id !== undefined && id && b.workflowId === id); if (!j.trigger || !box) return [];
return [{ json: { id: Number(box.id), row: { status: 'failed', statusText: 'Verbindung zum E-Mail-Server unterbrochen' } } }];""", [440, 600]), write('Save Failure', 'Mailbox', cols(MAILBOX, 'status', 'statusText'), [660, 600], 'update'),
       request('Stop Reader', 'POST', "={{ $json.workflowUrl + '/deactivate' }}", [1100, 300], own=True), {'name': 'Settle', 'type': 'n8n-nodes-base.wait', 'typeVersion': 1.1, 'position': [1320, 300], 'parameters': {'amount': 1}}, request('Delete Reader', 'DELETE', "={{ $('Plan').first().json.workflowUrl }}", [1540, 300], own=True), request('Delete Access', 'DELETE', "={{ $('Plan').first().json.credentialUrl }}", [1760, 300], own=True),
       code('Removed', "const ok = n => [200, 404].includes(Number($(n).first().json.statusCode));\nreturn [{ json: { write: ok('Delete Reader') && ok('Delete Access'), id: Number($('Plan').first().json.box.id) } }];", [1980, 300]), iff('Removed?', '={{ $json.write === true }}', [2200, 300]), delete('Delete Mailbox', 'Mailbox', 'id', '={{ $json.id }}', [2420, 300]),
       code('Result', """const p = $('Plan').first().json, say = (status, body) => [{ json: { status, body: { version: 1, ...body } } }];
if (p.route === 'respond') return say(p.status, p.body);
if (p.route === 'remove') return $('Removed').first().json.write ? say(200, { message: 'Postfach getrennt. Die Kontakte bleiben.' }) : say(502, { error: 'Nicht vollständig entfernt. Bitte erneut versuchen.' });
if (!$('Access').first().json.write) return say(502, { error: 'Zugang konnte in n8n nicht gespeichert werden.' });
const l = $('Login').first().json, s = $('Save Reader').isExecuted ? $('Save Reader').first().json : null;
if (l.undo) return say(400, { error: l.statusText + '. Adresse, Server und Passwort prüfen (oft ist ein App-Passwort nötig).' });
if (!l.ok || s?.status === 'failed') return say(502, { error: (s?.statusText || l.statusText) + '.' });
return say(200, { message: p.route === 'save' ? 'Postfach verbunden. Ab jetzt erscheinen Kommentare und Likes aus LinkedIn-Mails unter „Kontakte“.' : 'Postfach geprüft.' });""", [4840, 0])]
chain(bc, 'Start', 'Configuration', 'Read Mailbox', 'Plan', 'Route'); link(bc, 'Route', 'Save Access', 'Access', 'Stop Reader', 'Result'); chain(bc, 'Save Access', 'Access', 'Access Saved?'); link(bc, 'Access Saved?', 'Test Access', 'Result'); chain(bc, 'Test Access', 'Login', 'Keep?'); link(bc, 'Keep?', 'Save Mailbox', 'Undo Access'); link(bc, 'Undo Access', 'Result')
chain(bc, 'Save Mailbox', 'Reader Needed?', 'Login OK?'); link(bc, 'Login OK?', 'Get Reader', 'Result'); chain(bc, 'Get Reader', 'Plan Reader', 'Write Reader?'); link(bc, 'Write Reader?', 'Write Reader', 'Result'); chain(bc, 'Write Reader', 'Reader Id', 'Activate Reader', 'Reader State', 'Save Reader', 'Result')
chain(bc, 'Reader Failed', 'Read Failed', 'Failure', 'Save Failure'); chain(bc, 'Stop Reader', 'Settle', 'Delete Reader', 'Delete Access', 'Removed', 'Removed?'); link(bc, 'Removed?', 'Delete Mailbox', 'Result'); link(bc, 'Delete Mailbox', 'Result')
bn.append(note("""## 📥 LinkedIn - Postfach verbinden
**Funktion:** verbindet das Postfach, in dem die LinkedIn-Mails ankommen, prüft es jeden Morgen oder entfernt es. Zugang (IMAP) in n8n speichern → Anmeldung prüfen → Lese-Workflow anlegen, der nur E-Mails von linkedin.com abruft. Fehlt er (z. B. nach einer Neuinstallation), legt ihn die nächste Prüfung wieder an.

**Schutz:** Das Passwort steht nur im n8n-Zugang. Scheitert die erste Anmeldung, bleibt nichts zurück. Beim Entfernen des Plugins räumt der Kern Lese-Workflow und Zugang mit auf (`managed`).""", 220))
mailbox = workflow('📥 LinkedIn - Postfach verbinden', 'Verbindet, prüft und entfernt das Postfach mit den LinkedIn-Mails (Plugin linkedin).', bn, bc, OWN)

# ---------------- Portalseite ----------------
wn, wc = [], {}
wn += [{'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [-880, 0], 'credentials': PORTAL, 'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/linkedin', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}},
       *reads(['Settings', 'Posts', 'People', 'Mailbox'], -660), mine('Plan Request', 'page-plan.js', [660, 0], COMMON + 'const SCOPES = ' + json.dumps(SCOPES) + ', OAUTH = ' + json.dumps(OAUTH) + ';\n'), switch('Route', ['describe', 'save', 'client', 'check', 'settings', 'stats', 'remove', 'person', 'search', 'contacts', 'mailbox', 'respond'], [880, 0]),
       read('Metrics', [1100, -600], where=[('postId', 'eq', "={{ Number($('Webhook').first().json.body.item ?? -1) || -1 }}")]), mine('Describe', 'page-describe.js', [1320, -600], COMMON + src('page-contacts.js')),
       write('Save Person', 'People', PERSON, [1100, 900], 'update'), write('Save Search', 'Settings', SEARCH, [1100, 1100]), code('Search Saved', "const c = $('Plan Request').first().json.call;\nreturn [{ json: { write: !!c, ...c } }];", [1320, 1100]), iff('Search Now?', '={{ $json.write === true }}', [1540, 1100]), call('Start Search', 'PLUGIN_WORKFLOW:Contacts', [1760, 1060], 'once', wait=False, onError='continueRegularOutput'),
       code('Contacts Call', "return [{ json: $('Plan Request').first().json.call }];", [1100, 1300]), iff('Wait?', '={{ !!$json.paste }}', [1320, 1300]), call('Read Pasted', 'PLUGIN_WORKFLOW:Contacts', [1540, 1260], 'once', onError='continueRegularOutput'), call('Start Contacts', 'PLUGIN_WORKFLOW:Contacts', [1540, 1400], 'once', wait=False, onError='continueRegularOutput'),
       code('Mailbox Call', "return [{ json: $('Plan Request').first().json.call }];", [1100, 1600]), call('Manage Mailbox', 'PLUGIN_WORKFLOW:Mailbox', [1320, 1600], 'once', onError='continueRegularOutput'),
       write('Save Post', 'Posts', POST, [1100, -400]), code('After Save', "const p = $('Plan Request').first().json, id = Number($('Save Post').first().json.id);\nreturn [{ json: { route: p.publish ? 'publish' : p.stats ? 'stats' : 'done', postId: id, manual: true } }];", [1320, -400]), switch('Next', ['publish', 'stats', 'done'], [1540, -400]),
       call('Publish Now', 'PLUGIN_WORKFLOW:Publish', [1760, -500], onError='continueRegularOutput'), call('Read Numbers', 'PLUGIN_WORKFLOW:Stats', [1760, -300], onError='continueRegularOutput'),
       request('Save Access', 'PATCH', '={{ $json.url }}', [1100, -100], '={{ JSON.stringify($json.request) }}', own=True), code('Access Saved', "return [{ json: { write: Number($input.first().json.statusCode) === 200, id: $('Plan Request').first().json.id, row: $('Plan Request').first().json.row } }];", [1320, -100]), iff('Access OK?', '={{ $json.write === true }}', [1540, -100]),
       write('Save Mode', 'Settings', cols(SETTINGS_ROW, 'mode', 'status', 'statusText', 'connectedAt'), [1760, -150]),
       call('Check Account', 'PLUGIN_WORKFLOW:Account', [1100, 100], 'once', onError='continueRegularOutput'), code('First Numbers', "const r = $('Check Account').first().json;\nreturn [{ json: { write: r.ok === true && r.stats === 'ok', manual: true } }];", [1320, 100]), iff('Numbers Allowed?', '={{ $json.write === true }}', [1540, 100]), call('Start Numbers', 'PLUGIN_WORKFLOW:Stats', [1760, 60], wait=False),
       write('Save Page', 'Settings', cols(SETTINGS_ROW, 'orgUrn', 'orgName'), [1100, 300]), code('Stats Request', "return [{ json: { manual: true, postId: $('Plan Request').first().json.postId } }];", [1100, 500]), delete('Delete Numbers', 'Metrics', 'postId', '={{ $json.id }}', [1100, 700]), delete('Delete Post', 'Posts', 'id', "={{ $('Plan Request').first().json.id }}", [1320, 700]),
       mine('Reply', 'page-reply.js', [2200, 0]),
       {'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.4, 'position': [2420, 0], 'parameters': {'respondWith': 'json', 'responseBody': '={{ JSON.stringify($json.body) }}', 'options': {'responseCode': '={{ $json.status }}'}}}]
chain(wc, 'Webhook', 'Read Settings', 'Read Posts', 'Read People', 'Read Mailbox', 'Plan Request', 'Route'); link(wc, 'Route', 'Read Metrics', 'Save Post', 'Save Access', 'Check Account', 'Save Page', 'Stats Request', 'Delete Numbers', 'Save Person', 'Save Search', 'Contacts Call', 'Mailbox Call', 'Reply'); chain(wc, 'Read Metrics', 'Describe', 'Respond')
chain(wc, 'Save Post', 'After Save', 'Next'); link(wc, 'Next', 'Publish Now', 'Read Numbers', 'Reply'); link(wc, 'Publish Now', 'Reply'); link(wc, 'Read Numbers', 'Reply'); chain(wc, 'Save Access', 'Access Saved', 'Access OK?'); link(wc, 'Access OK?', 'Save Mode', 'Reply'); link(wc, 'Save Mode', 'Reply')
chain(wc, 'Check Account', 'First Numbers', 'Numbers Allowed?'); link(wc, 'Numbers Allowed?', 'Start Numbers', 'Reply'); link(wc, 'Start Numbers', 'Reply'); link(wc, 'Save Page', 'Reply'); link(wc, 'Stats Request', 'Read Numbers'); chain(wc, 'Delete Numbers', 'Delete Post', 'Reply'); link(wc, 'Reply', 'Respond')
link(wc, 'Save Person', 'Reply'); chain(wc, 'Save Search', 'Search Saved', 'Search Now?'); link(wc, 'Search Now?', 'Start Search', 'Reply'); link(wc, 'Start Search', 'Reply'); chain(wc, 'Contacts Call', 'Wait?'); link(wc, 'Wait?', 'Read Pasted', 'Start Contacts'); link(wc, 'Read Pasted', 'Reply'); link(wc, 'Start Contacts', 'Reply'); chain(wc, 'Mailbox Call', 'Manage Mailbox', 'Reply')
wn.append(note("""## 📣 LinkedIn - Seite
**Funktion:** Einrichtung unter *Einstellungen → Plugins → LinkedIn* und der Hauptmenüpunkt *LinkedIn* mit *Beiträge*, *Entwürfe und Termine* und *Kontakte*. Aufruf nur über die Portal-Fassade (Header-Auth).

**Rechte:** Lesen zeigt Beiträge und Zahlen, Bearbeiten erlaubt Entwürfe, nur Verwalten veröffentlicht, plant, löscht und stellt die Kontaktsuche ein. *Plan Request* prüft die Stufe bei jeder Aktion erneut. Ändert jemand ohne „Verwalten“ einen geplanten Text, ist der Termin aufgehoben.

**Geheimnis:** Das Client Secret geht nur in den n8n-Zugang des Plugins. Läufe werden nicht gespeichert.""", 260))
page_wf = workflow('📣 LinkedIn - Seite', 'Portalseite des Plugins: Verbindung einrichten, Beiträge freigeben und planen, Kennzahlen ansehen (Plugin linkedin).', wn, wc, SETTINGS)

plugin = {'format': 1, 'id': 'linkedin', 'name': 'LinkedIn', 'version': VERSION, 'pluginApi': 11,
    'description': 'Beiträge auf Profil und Unternehmensseite veröffentlichen: Text, Bild oder Karussell, sofort oder zum Termin, immer mit Freigabe durch einen Menschen. Mit Kennzahlen je Beitrag und für das ganze Profil, für Menschen und KI-Mitarbeiter. Dazu Kontakte: neue Vorschläge mit Begründung und erster Nachricht, wer neu folgt und wer Beiträge mag oder kommentiert.',
    'requires': ['WORKFLOW:Autonomy Gate', 'WORKFLOW:Plugin Files', 'WORKFLOW:Web Search', 'WORKFLOW:Model Text', 'CREDENTIAL:Portal Header Auth', 'CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL', 'CONFIG:Public n8n URL'],
    'access': {'internet': ['api.linkedin.com', 'www.linkedin.com'], 'coreData': ['Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern, Freigabe)', 'Name und Recht des angemeldeten Benutzers (vom Portal)', 'Bilder und PDF des Auftrags, die ein KI-Mitarbeiter mitgibt (Plugin Files)', 'n8n-API: eigenen LinkedIn-Zugang einrichten und sein Änderungsdatum lesen, auf Wunsch Postfach-Zugang und Lese-Workflow anlegen', 'Websuche und Systemmodell „Schnell“ (Web Search, Model Text) für die Kontakte'],
        'notes': ['Veröffentlicht im Namen des angemeldeten LinkedIn-Kontos, nie ohne Freigabe durch einen Menschen.', 'Bilder und PDF gehen schon beim Vorlegen zu LinkedIn, sichtbar werden sie erst mit dem Beitrag.', 'Speichert eigene Beitragstexte und Summen (Aufrufe, Reaktionen …), aus der LinkedIn-Schnittstelle nie Personen.', 'Kontakte (freiwillig): speichert Namen, Funktion, Firma und Profiladresse aus öffentlicher Websuche, aus LinkedIn-Mails und aus dem, was ihr selbst übernehmt; nach 90 Tagen gelöscht.', 'Ein verbundenes Postfach wird nur gelesen, und nur E-Mails von linkedin.com.', 'Es ruft keine LinkedIn-Seiten ab und sendet keine Nachrichten oder Anfragen.', 'Modellkosten nur für Kontakte: rund 3,5 US-Cent je Suche.']},
    'menu': {'label': 'LinkedIn', 'pages': [{'key': 'posts', 'label': 'Beiträge'}, {'key': 'queue', 'label': 'Entwürfe und Termine'}, {'key': 'contacts', 'label': 'Kontakte'}],
             'levels': {'reader': 'Beiträge, Entwürfe, Kennzahlen und Kontakte ansehen.', 'editor': 'Zusätzlich Entwürfe schreiben und ändern, vorhandene Beiträge verfolgen, Kontakte bearbeiten und aktualisieren.', 'manager': 'Zusätzlich veröffentlichen, planen und löschen, im Namen des verbundenen Kontos, und die Kontaktsuche einstellen.'}},
    'tables': [{'key': k, 'columns': [{'name': n, 'type': t} for n, t in c]} for k, c in [('Settings', SETTINGS_ROW + SEARCH + [('contactsRun', 'string')]), ('Posts', POST + NUMBERS + [('metricsAt', 'string')]), ('Metrics', [('postId', 'number'), ('day', 'string')] + NUMBERS), ('People', PERSON), ('Mailbox', MAILBOX)]],
    'managed': {'table': 'Mailbox', 'workflow': 'workflowId', 'credential': 'credentialId'},
    'credentials': [{'key': 'LinkedIn', 'type': 'oAuth2Api', 'data': {**OAUTH, 'clientId': 'not-configured', 'clientSecret': 'not-configured', 'scope': SCOPES['share']}}],
    'workflows': [{'key': k, 'workflow': w} for k, w in [('Publish Tool', publish_tool), ('Publish', publish), ('Due', due), ('Account', account), ('Stats', stats), ('Stats Tool', stats_tool), ('Contacts', contacts), ('Mailbox', mailbox), ('Mail Intake', intake), ('Page', page_wf)]],
    'tools': [tool_publish, tool_stats], 'api': 'Page'}
json.dump(plugin, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('plugin.json', VERSION, os.path.getsize(OUT))
