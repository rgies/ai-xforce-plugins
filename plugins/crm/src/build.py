"""Erzeugt plugins/crm/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
VERSION = '1.14.2'
src = lambda name: open(os.path.join(HERE, name), encoding='utf-8').read()
CORE = src('core.js')
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}

# Tabellen: Datumsfelder sind Text JJJJ-MM-TT (ein Tag ohne Uhrzeit und Zeitzone).
CONTACTS = [('name', 'string'), ('company', 'string'), ('role', 'string'), ('email', 'string'), ('phone', 'string'), ('note', 'string'), ('salutation', 'string'), ('linkedin', 'string')]
# Lage je Unternehmen, in der Zeile mit der kleinsten Nummer; schreibt nur der nächtliche Lauf.
BRIEF = [('brief', 'string'), ('briefKey', 'string'), ('briefAt', 'string')]
DEALS = [('title', 'string'), ('contactId', 'number'), ('stage', 'string'), ('nextStep', 'string'), ('dueDate', 'string'), ('owner', 'string'), ('stepAt', 'string'), ('mailedAt', 'string'), ('task', 'string')]
# Entwurf für „Heute dran“ (JSON) und die Kennung des Stands, zu dem er gehört; schreibt nur der Workflow Drafts.
DRAFT = [('draft', 'string'), ('draftKey', 'string')]
ENTRIES = [('dealId', 'number'), ('kind', 'string'), ('text', 'string'), ('date', 'string'), ('author', 'string'), ('source', 'string'), ('answer', 'string'), ('answeredBy', 'string'), ('answeredAt', 'string')]
# E-Mail-Abgleich: Beleg je Eintrag (mailId), Postfächer, vorgemerkte E-Mails und Protokoll der Läufe.
MAIL_ENTRIES = [e for e in ENTRIES if e[0] not in ('answer', 'answeredBy', 'answeredAt')] + [('mailId', 'string')]
MAILBOX = [('address', 'string'), ('host', 'string'), ('port', 'number'), ('login', 'string'), ('folder', 'string'), ('unknown', 'string'), ('history', 'number')]
MAILBOX_STATE = [('credentialId', 'string'), ('workflowId', 'string'), ('status', 'string'), ('statusText', 'string'), ('checkedAt', 'string'), ('folderState', 'string'), ('folders', 'string')]
# Lesestand älterer E-Mails (JSON); schreibt nur der Workflow History.
HISTORY_STATE = [('historyState', 'string')]
MAILS = [('mailboxId', 'number'), ('messageId', 'string'), ('receivedAt', 'string'), ('sender', 'string'), ('senderName', 'string'), ('participants', 'string'), ('direction', 'string'), ('subject', 'string'), ('text', 'string'), ('status', 'string'), ('result', 'string'), ('attempts', 'number')]
MAIL_DONE = [m for m in MAILS if m[0] in ('sender', 'senderName', 'participants', 'subject', 'text', 'status', 'result', 'attempts')]
RUNS = [('startedAt', 'string'), ('finishedAt', 'string'), ('read', 'number'), ('ignored', 'number'), ('logged', 'number'), ('created', 'number'), ('failed', 'number'), ('waiting', 'number'), ('calls', 'number'), ('tokens', 'number'), ('kind', 'string'), ('tidied', 'number'), ('cost', 'number'), ('unpriced', 'number')]
# In derselben Tabelle, unterschieden durch kind: Takt und Tageslimit (settings, eine Zeile) und der Verbrauch je Tag (day). Keine eigenen Tabellen:
# importday = Verbrauch des Imports älterer E-Mails, zählt nicht zum Tageslimit.
# Nach „Vorige Version“ kennt der Kern neu dazugekommene nicht mehr, und das nächste Update scheitert am vergebenen Namen.
MAIL_SETTINGS = [('kind', 'string'), ('mode', 'string'), ('dailyCalls', 'number'), ('brief', 'string'), ('drafts', 'string'), ('style', 'string')]
USAGE = [('kind', 'string'), ('day', 'string'), ('calls', 'number'), ('tokens', 'number'), ('cost', 'number'), ('unpriced', 'number')]

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def tid(key): return {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:' + key + '}}'}
def read(key, p): return {'name': 'Read ' + key, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                          'parameters': {'operation': 'get', 'dataTableId': tid(key), 'returnAll': True}}
# Nur vorgemerkte E-Mails
def some_rows(name, key, column, value, p): return {**read(key, p), 'name': name, 'parameters': {'operation': 'get', 'dataTableId': tid(key), 'filters': {'conditions': [{'keyName': column, 'condition': 'eq', 'keyValue': value}]}, 'returnAll': True}}
def waiting(name, p): return some_rows(name, 'Mails', 'status', 'pending', p)
def settings(p): return some_rows('Read Settings', 'MailRuns', 'kind', 'settings', p)
def usage(p, name='Read Usage'): return some_rows(name, 'MailRuns', 'kind', 'day', p)
# KI-Mitarbeiter (nur lesen): Ihre Adressen und deren Domains gelten als intern.
def personnel(p): return {**read('Mailboxes', p), 'name': 'Read Personnel', 'parameters': {'operation': 'get', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{TABLE:Personnel}}'}, 'returnAll': True}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def switch(name, keys, p):
    return {'name': name, 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': p, 'parameters': {'rules': {'values': [
        {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
         'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in keys]}, 'options': {}}}
def upsert(name, key, cols, p):
    # Eine Zeile mit dieser id ändern, sonst neu anlegen (id -1 gibt es nie).
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'parameters': {'operation': 'upsert', 'dataTableId': tid(key),
            'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': '={{ $json.id }}'}]},
            'columns': {'mappingMode': 'defineBelow', 'value': {c: '={{ $json.row.' + c + ' }}' for c, _ in cols}, 'matchingColumns': [],
                        'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in cols]}, 'options': {}}}
def update(name, key, cols, p):
    # Nur ändern, nie anlegen: Ein inzwischen entferntes Postfach darf nicht wiederkehren.
    node = upsert(name, key, cols, p); node['parameters']['operation'] = 'update'; node['alwaysOutputData'] = True
    return node
def delete(name, key, column, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'parameters': {'operation': 'deleteRows', 'dataTableId': tid(key),
            'filters': {'conditions': [{'keyName': column, 'condition': 'eq', 'keyValue': expr}]}, 'options': {}}}
def http(name, method, url, p, body=None):
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': N8N, 'parameters': {'method': method, 'url': url, 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'n8nApi',
            **({'sendBody': True, 'specifyBody': 'json', 'jsonBody': body} if body else {}), 'options': {'timeout': 20000, 'redirect': {'redirect': {'followRedirects': False}}, 'response': {'response': {'fullResponse': True, 'neverError': True, 'responseFormat': 'json'}}}}}
def call(name, workflow, p, mode='each', wait=True, **more):
    # Eigene Workflows nur als Ausdruck: Beim Installieren veröffentlicht der Kern alle zugleich, n8n prüft feste Verweise aber sofort.
    value = '{{' + workflow + '}}'
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.2, 'position': p, **more, 'parameters': {'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': value if workflow.startswith('WORKFLOW:') else "={{ '" + value + "' }}"},
            'workflowInputs': {'mappingMode': 'autoMapInputData', 'value': {}, 'matchingColumns': [], 'schema': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False}, 'mode': mode, 'options': {'waitForSubWorkflow': wait}}}
def passthrough(name, p): return {'name': name, 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': p, 'parameters': {'inputSource': 'passthrough'}}
def list_folders(name, p):
    # n8n selbst kann Ordner nicht auflisten. Eingebettet statt als Knoten: Ohne das Zusatzpaket schlägt nur dieser Aufruf fehl, nicht der ganze Workflow.
    inner = {'nodes': [{'id': 'start', 'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0], 'parameters': {'inputSource': 'passthrough'}},
                       {'id': 'list', 'name': 'List', 'type': 'n8n-nodes-imap.imap', 'typeVersion': 1, 'position': [220, 0], 'parameters': {'authentication': 'coreImapAccount', 'resource': 'mailbox', 'operation': 'loadMailboxList', 'includeStatusFields': []}, 'credentials': {'imap': {'id': '@ID@', 'name': 'Postfach'}}}],
             'connections': {'Start': {'main': [[{'node': 'List', 'type': 'main', 'index': 0}]]}}, 'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none'}}
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.2, 'position': p, 'onError': 'continueRegularOutput', 'alwaysOutputData': True, 'parameters': {'source': 'parameter', 'mode': 'once', 'options': {'waitForSubWorkflow': True},
            'workflowJson': '=' + json.dumps(inner, ensure_ascii=False).replace('@ID@', "{{ $('Access').first().json.credentialId }}")}}
def config(p, **values):
    return {'name': 'Configuration', 'type': 'n8n-nodes-base.set', 'typeVersion': 3.4, 'position': p, 'parameters': {'mode': 'manual', 'includeOtherFields': True, 'assignments': {'assignments': [
        {'id': 'cfg-' + k, 'name': k, 'value': v, 'type': 'string' if isinstance(v, str) else 'number'} for k, v in values.items()]}, 'options': {}}}
def chain(c, *names):
    for a, b in zip(names, names[1:]): link(c, a, b)
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
def note(text, h): return {'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -h - 80], 'parameters': {'width': 900, 'height': h, 'content': text}}

def write_chain(nodes, c, plan, x, end):
    """Schreibt Kontakt → Vorgang → Verlauf; jede Stufe nur, wenn der Plan sie enthält. Seite und Werkzeug nutzen dieselbe Kette."""
    P = f"$('{plan}').first().json"
    nodes += [
        code('Prepare Contact', f"const p = {P}, list = p.contact ? [p.contact] : p.contacts ?? [];\nreturn list.length ? list.map(c => ({{ json: {{ write: true, ...c }} }})) : [{{ json: {{ write: false }} }}];", [x, 0]),
        iff('Write Contact?', '={{ $json.write === true }}', [x + 220, 0]),
        upsert('Save Contact', 'Contacts', CONTACTS, [x + 440, -120]),
        code('Prepare Deal', f"""// Neuer Kontakt: seine Nummer steht erst nach dem Speichern fest.
const p = {P}, contactId = $('Save Contact').isExecuted ? Number($('Save Contact').first().json.id) : null;
if (!p.deal?.row) return [{{ json: {{ write: false }} }}];
return [{{ json: {{ write: true, id: p.deal.id, row: {{ ...p.deal.row, contactId: p.contact?.id === -1 ? contactId : p.deal.row.contactId }} }} }}];""", [x + 660, 0]),
        iff('Write Deal?', '={{ $json.write === true }}', [x + 880, 0]),
        upsert('Save Deal', 'Deals', DEALS, [x + 1100, -120]),
        code('Prepare Entries', f"""const p = {P}, dealId = $('Save Deal').isExecuted ? Number($('Save Deal').first().json.id) : p.deal?.id;
return p.entries.length ? p.entries.map(e => ({{ json: {{ write: true, id: e.id, row: {{ ...e.row, dealId }} }} }})) : [{{ json: {{ write: false }} }}];""", [x + 1320, 0]),
        iff('Write Entries?', '={{ $json.write === true }}', [x + 1540, 0]),
        upsert('Save Entries', 'Entries', ENTRIES, [x + 1760, -120]),
        code('Saved', end, [x + 1980, 0])]
    for a, b in [('Prepare Contact', 'Write Contact?'), ('Save Contact', 'Prepare Deal'), ('Prepare Deal', 'Write Deal?'), ('Save Deal', 'Prepare Entries'), ('Prepare Entries', 'Write Entries?'), ('Save Entries', 'Saved')]: link(c, a, b)
    link(c, 'Write Contact?', 'Save Contact', 'Prepare Deal'); link(c, 'Write Deal?', 'Save Deal', 'Prepare Entries'); link(c, 'Write Entries?', 'Save Entries', 'Saved')

SETTINGS = {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'saveManualExecutions': False}

# ---------------- Werkzeug ----------------
def param(name, desc, default=''): return {'name': name, 'type': 'number' if default == 0 else 'string', 'description': desc, 'default': default}
PARAMS = [
    param('action', 'search, read, questions, create, update, log oder answer', 'search'),
    param('query', 'Suchworte für search: Titel, Person, Firma, nächster Schritt; leer = alle laufenden Vorgänge'),
    param('deal', 'Nummer des Vorgangs aus search (read, update, log; bei questions optional)', 0),
    param('question', 'Nummer der Frage aus questions oder read (answer)', 0),
    param('title', 'Worum geht es, kurz (create, update)'),
    param('contact', 'Name der Person oder contactId eines vorhandenen Kontakts (create)'),
    param('company', 'Firma (create, update)'),
    param('role', 'Funktion der Person (create, update)'),
    param('email', 'E-Mail-Adresse der Person (create, update)'),
    param('phone', 'Telefonnummer der Person (create, update)'),
    param('linkedin', 'LinkedIn-Profil der Person, z. B. linkedin.com/in/erika-muster (create, update)'),
    param('stage', 'Kontakt, Interesse, Angebot, Beauftragt, Geleistet, Abgerechnet, Bezahlt oder Beendet'),
    param('nextStep', 'Nächster Schritt in einem Satz'),
    param('dueDate', 'Termin des nächsten Schritts, JJJJ-MM-TT'),
    param('owner', 'Wer sich kümmert (Name)'),
    param('kind', 'Art des Eintrags für log: Telefonat, E-Mail, Termin, LinkedIn, Notiz oder Frage'),
    param('text', 'Inhalt des Eintrags, der Frage oder der Antwort'),
    param('date', 'Tag des Ereignisses, JJJJ-MM-TT; leer = heute'),
    param('source', 'Beleg, z. B. „E-Mail vom 03.02.2027“'),
]
DESCRIPTION = """Führt Kontakte, Vorgänge, Verlauf und offene Fragen im CRM.

Vorgang = ein Thema mit einem Kontakt, mit Stufe, nächstem Schritt und Termin.
action:
- search: Vorgänge suchen; ohne query alle laufenden. Immer zuerst, um deal zu kennen. handedTo = dieser Schritt ist schon als Aufgabe vergeben, nicht noch einmal einplanen.
- read: ein Vorgang mit Kontakt und Verlauf (deal).
- questions: offene Fragen an Menschen.
- create: neuer Vorgang (title, contact und/oder company). Vorhandene Kontakte werden erkannt.
- update: Stufe, nächster Schritt, Termin, Zuständige, Titel oder Kontaktdaten ändern (deal). Leer = unverändert, "-" = Feld leeren.
- log: Eintrag in den Verlauf (deal, kind, text), auf Wunsch gleich mit stage, nextStep, dueDate.
- answer: offene Frage beantworten (question, text), auf Wunsch gleich mit stage, nextStep, dueDate.

Regeln: Nur Belegtes eintragen und den Beleg in source nennen. Fehlt eine Angabe, nicht vermuten, sondern mit log und kind=Frage fragen; ein Mensch antwortet im CRM. Vorher read: bereits gestellte und beantwortete Fragen nicht wiederholen. answer nur mit dem, was ein Mensch gesagt hat oder was belegt ist. Stufe nur bei einem belegten Ereignis ändern. Schreibende Aufrufe nacheinander, nicht gleichzeitig. Löschen ist hier nicht möglich."""
DISPLAY = {'version': 1, 'action': {'path': 'action', 'default': 'im CRM arbeiten', 'map': {'create': 'einen Vorgang im CRM anlegen', 'update': 'einen Vorgang im CRM ändern', 'log': 'einen Eintrag im CRM hinzufügen', 'answer': 'eine offene Frage im CRM beantworten'}},
           'fields': [{'label': 'Vorgang', 'path': 'title'}, {'label': 'Vorgang Nr.', 'path': 'deal'}, {'label': 'Kontakt', 'path': 'contact'}, {'label': 'Firma', 'path': 'company'}, {'label': 'Stufe', 'path': 'stage'}, {'label': 'Nächster Schritt', 'path': 'nextStep'},
                      {'label': 'Termin', 'path': 'dueDate'}, {'label': 'Art', 'path': 'kind'}, {'label': 'Text', 'path': 'text'}, {'label': 'Quelle', 'path': 'source'}]}
tool = {'name': 'Crm', 'workflow': 'Tool', 'effect': {'field': 'action', 'map': {'search': 'read', 'read': 'read', 'questions': 'read', 'create': 'internal', 'update': 'internal', 'log': 'internal', 'answer': 'internal'}, 'default': 'internal'},
        'description': DESCRIPTION, 'params': PARAMS, 'display': DISPLAY}

tn, tc = [], {}
tn += [{'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0],
        'parameters': {'workflowInputs': {'values': [{'name': p['name'], **({'type': 'number'} if p['type'] == 'number' else {})} for p in PARAMS] + [{'name': 'mcpContextHeader'}, {'name': 'xforce', 'type': 'object'}]}}},
       read('Contacts', [220, 0]), read('Deals', [440, 0]), read('Entries', [660, 0]), code('Plan Call', CORE + src('tool-plan.js'), [880, 0]), switch('Route', ['save', 'respond'], [1100, 0]),
       code('Direct Result', "return [{ json: $('Plan Call').first().json.result }];", [1320, 240])]
for a, b in [('Start', 'Read Contacts'), ('Read Contacts', 'Read Deals'), ('Read Deals', 'Read Entries'), ('Read Entries', 'Plan Call'), ('Plan Call', 'Route')]: link(tc, a, b)
write_chain(tn, tc, 'Plan Call', 1320, """const p = $('Plan Call').first().json, deal = $('Save Deal').isExecuted ? $('Save Deal').first().json : null, entries = $('Save Entries').isExecuted ? $('Save Entries').all().map(x => x.json) : [];
return [{ json: { ok: true, message: p.message, deal: deal ? Number(deal.id) : p.deal.id, ...(deal ? { title: deal.title, stage: deal.stage, nextStep: deal.nextStep || undefined, dueDate: deal.dueDate || undefined } : {}), ...(entries.length ? { entry: Number(entries[0].id) } : {}) } }];""")
link(tc, 'Route', 'Prepare Contact', 'Direct Result')
tn.append(note("""## 📇 CRM
**Funktion:** Ziel des Werkzeugs `Crm` (Plugin crm), Aufruf nur über das Autonomy Gate. `search`, `read`, `questions` lesen; `create`, `update`, `log`, `answer` schreiben intern (Autonomiestufe entscheidet). Löschen gibt es hier nicht.

**Regeln:** stehen im Knoten *Plan Call* (gemeinsamer Teil wortgleich in *CRM - Seite*): vorhandene Kontakte und laufende Vorgänge werden erkannt, dieselbe Frage wird nie zweimal gestellt, jeder Stufenwechsel steht im Verlauf.

**Schutz:** Läufe von außen (`xforce.external`) bekommen keinen Zugriff. Autor ist der KI-Mitarbeiter aus dem geprüften Laufkontext. Läufe werden nicht gespeichert (Kundendaten). Kein Sprachmodell, keine Kosten.

**Ablauf Schreiben:** Kontakt → Vorgang → Verlauf, jede Stufe nur bei Bedarf.""", 380))
tool_wf = {'name': '📇 CRM', 'description': 'Sucht, liest und schreibt Vorgänge, Verlauf und offene Fragen im CRM für KI-Mitarbeiter (Plugin crm).', 'nodes': tn, 'connections': tc,
           'settings': {**SETTINGS, 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- E-Mail-Abgleich ----------------
OWN = {**SETTINGS, 'callerPolicy': 'workflowsFromSameOwner'}
MAIL = CORE + src('mail-common.js')

# Postfach anlegen, prüfen, entfernen
mn, mc = [], {}
mn += [passthrough('Start', [0, 0]), config([220, 0], n8nApiBaseUrl='{{CONFIG:n8n API Base URL}}'), read('Mailboxes', [440, 0]), code('Plan', src('mailbox-plan.js'), [660, 0]), switch('Route', ['save', 'check', 'remove', 'respond'], [880, 0]),
       http('Save Access', '={{ $json.method }}', '={{ $json.url }}', [1100, -200], '={{ JSON.stringify($json.request) }}'),
       code('Access', """const p = $('Plan').first().json, r = $('Save Access').isExecuted ? $('Save Access').first().json : null, id = r ? r.body?.id : p.box.credentialId;
return [{ json: { write: !r || (Number(r.statusCode) === 200 && /^[A-Za-z0-9]{1,64}$/.test(String(id ?? ''))), credentialId: String(id ?? ''), base: $('Configuration').first().json.n8nApiBaseUrl.replace(/\\/$/, '') } }];""", [1320, 0]),
       iff('Access Saved?', '={{ $json.write === true }}', [1540, 0]),
       http('Test Access', 'POST', "={{ $json.base + '/credentials/' + ($json.credentialId || 'none') + '/test' }}", [1760, -100]),
       code('Login', """// Neues Postfach mit falschen Zugangsdaten: nichts zurücklassen. Bestehendes: Störung anzeigen, Lese-Workflow unangetastet lassen.
const p = $('Plan').first().json, r = $input.first().json, ok = Number(r.statusCode) === 200 && r.body?.status === 'OK', detail = String(r.body?.message ?? '').replace(/\\s+/g, ' ').replace(/^Command failed\\.?$/i, '').slice(0, 160);
return [{ json: { ok, write: ok || !p.created, undo: !ok && p.created, statusText: ok ? '' : 'Anmeldung fehlgeschlagen' + (detail ? ': ' + detail : '') } }];""", [1980, -100]),
       iff('Keep?', '={{ $json.write === true }}', [2200, -100]),
       http('Undo Access', 'DELETE', "={{ $('Access').first().json.base + '/credentials/' + $('Access').first().json.credentialId }}", [2420, 120]),
       list_folders('List Folders', [2420, -200]), code('Mailbox Row', src('mailbox-row.js'), [2640, -200]),
       upsert('Save Mailbox', 'Mailboxes', MAILBOX + MAILBOX_STATE, [2860, -200]),
       code('Reader Needed?', "return [{ json: { write: $('Login').first().json.ok } }];", [3080, -200]), iff('Login OK?', '={{ $json.write === true }}', [3300, -200]),
       http('Get Reader', 'GET', "={{ $('Plan').first().json.workflowUrl }}", [3300, -300]), code('Plan Reader', src('mailbox-reader.js'), [3520, -300]), iff('Write Reader?', '={{ $json.write === true }}', [3740, -300]),
       http('Write Reader', '={{ $json.method }}', '={{ $json.url }}', [3960, -400], '={{ JSON.stringify($json.body) }}'),
       code('Reader Id', "const r = $input.first().json, id = String(r.body?.id ?? '');\nreturn [{ json: { id, url: $('Access').first().json.base + '/workflows/' + (/^[A-Za-z0-9]{1,64}$/.test(id) && Number(r.statusCode) === 200 ? id : 'none') + '/activate' } }];", [4180, -400]),
       http('Activate Reader', 'POST', '={{ $json.url }}', [4400, -400]),
       code('Reader State', """const saved = $('Save Mailbox').first().json, r = $input.first().json, ok = Number(r.statusCode) === 200 && r.body?.active === true, detail = String(r.body?.message ?? '').replace(/\\s+/g, ' ').slice(0, 160);
return [{ json: { id: Number(saved.id), row: { workflowId: $('Reader Id').first().json.id || saved.workflowId || '', status: ok ? 'ok' : 'failed', statusText: ok ? '' : 'Lesen nicht gestartet' + (detail ? ': ' + detail : '') } } }];""", [4620, -400]),
       upsert('Save Reader', 'Mailboxes', [c for c in MAILBOX_STATE if c[0] in ('workflowId', 'status', 'statusText')], [4840, -400]),
       {'name': 'Reader Failed', 'type': 'n8n-nodes-base.errorTrigger', 'typeVersion': 1, 'position': [0, 600], 'parameters': {}}, {**read('Mailboxes', [220, 600]), 'name': 'Read Failed'},
       code('Failure', """// n8n meldet hier, wenn das Lesen eines Postfachs ausfällt; kommt wieder eine E-Mail an oder klappt die nächtliche Prüfung, gilt es als behoben. Fehler einzelner Läufe zählen nicht.
const j = $('Reader Failed').first().json, id = String(j.workflow?.id ?? ''), box = $input.all().map(x => x.json).find(b => b.id !== undefined && id && b.workflowId === id); if (!j.trigger || !box) return [];
return [{ json: { id: Number(box.id), row: { status: 'failed', statusText: 'Verbindung zum E-Mail-Server unterbrochen' } } }];""", [440, 600]), upsert('Save Failure', 'Mailboxes', [c for c in MAILBOX_STATE if c[0] in ('status', 'statusText')], [660, 600]),
       http('Stop Reader', 'POST', "={{ $json.workflowUrl + '/deactivate' }}", [1100, 300]), {'name': 'Settle', 'type': 'n8n-nodes-base.wait', 'typeVersion': 1.1, 'position': [1320, 300], 'parameters': {'amount': 1}},
       http('Delete Reader', 'DELETE', "={{ $('Plan').first().json.workflowUrl }}", [1540, 300]), http('Delete Access', 'DELETE', "={{ $('Plan').first().json.credentialUrl }}", [1760, 300]),
       code('Removed', "const ok = n => [200, 404].includes(Number($(n).first().json.statusCode)), box = $('Plan').first().json.box;\nreturn [{ json: { write: ok('Delete Reader') && ok('Delete Access'), mailboxId: Number(box.id) } }];", [1980, 300]), iff('Removed?', '={{ $json.write === true }}', [2200, 300]),
       delete('Delete Mails', 'Mails', 'mailboxId', '={{ $json.mailboxId }}', [2420, 300]), delete('Delete Mailbox', 'Mailboxes', 'id', "={{ $('Removed').first().json.mailboxId }}", [2640, 300]),
       code('Result', """const p = $('Plan').first().json, done = n => $(n).isExecuted, say = (status, body) => [{ json: { status, body: { version: 1, ...body } } }];
if (p.route === 'respond') return say(p.status, p.body);
if (p.route === 'remove') return $('Removed').first().json.write ? say(200, { message: 'Postfach entfernt. Einträge im CRM bleiben.' }) : say(502, { error: 'Nicht vollständig entfernt. Bitte erneut versuchen.' });
if (!$('Access').first().json.write) return say(502, { error: 'Zugang konnte in n8n nicht gespeichert werden.' });
const l = $('Login').first().json, s = done('Save Reader') ? $('Save Reader').first().json : null;
if (l.undo) return say(400, { error: l.statusText + '. Adresse, Server und Passwort prüfen (oft ist ein App-Passwort nötig).' });
if (!l.ok || s?.status === 'failed') return say(502, { error: (s?.statusText || l.statusText) + '.' });
if (p.route !== 'save') return say(200, { message: 'Postfach geprüft.' });
const row = $('Mailbox Row').first().json.row, choice = row.folders ? 'Andere Ordner kreuzt du unter „Bearbeiten“ an.' : 'Den Ordner für Gesendetes trägst du unter „Bearbeiten“ ein.';
return say(200, { message: (p.edited ? 'Gespeichert' : 'Postfach verbunden') + '. Gelesen werden neue E-Mails aus: ' + row.folder + '.' + (Number(row.history) ? row.folders ? ' Ältere E-Mails kommen im Hintergrund dazu.' : ' Für ältere E-Mails fehlt in n8n das Zusatzpaket „n8n-nodes-imap“: unter Einstellungen → Plugins das CRM reparieren.' : '') + (p.edited ? '' : ' ' + choice) });""", [5500, 0]),
       iff('Older Mails?', "={{ $('Plan').first().json.route === 'save' && Number($('Mailbox Row').first().json.row.history) > 0 }}", [5060, -300]), call('Start History', 'PLUGIN_WORKFLOW:History', [5280, -400], wait=False, onError='continueRegularOutput')]
chain(mc, 'Start', 'Configuration', 'Read Mailboxes', 'Plan', 'Route'); link(mc, 'Route', 'Save Access', 'Access', 'Stop Reader', 'Result')
chain(mc, 'Save Access', 'Access', 'Access Saved?'); link(mc, 'Access Saved?', 'Test Access', 'Result'); chain(mc, 'Test Access', 'Login', 'Keep?'); link(mc, 'Keep?', 'List Folders', 'Undo Access'); link(mc, 'Undo Access', 'Result')
chain(mc, 'List Folders', 'Mailbox Row', 'Save Mailbox', 'Reader Needed?', 'Login OK?'); link(mc, 'Login OK?', 'Get Reader', 'Result'); chain(mc, 'Get Reader', 'Plan Reader', 'Write Reader?'); link(mc, 'Write Reader?', 'Write Reader', 'Older Mails?'); link(mc, 'Older Mails?', 'Start History', 'Result'); link(mc, 'Start History', 'Result')
chain(mc, 'Write Reader', 'Reader Id', 'Activate Reader', 'Reader State', 'Save Reader', 'Older Mails?'); chain(mc, 'Reader Failed', 'Read Failed', 'Failure', 'Save Failure'); chain(mc, 'Stop Reader', 'Settle', 'Delete Reader', 'Delete Access', 'Removed', 'Removed?'); link(mc, 'Removed?', 'Delete Mails', 'Result'); chain(mc, 'Delete Mails', 'Delete Mailbox', 'Result')
mn.append(note("""## 📇 CRM - Postfach
**Funktion:** legt ein Lesekonto für den E-Mail-Abgleich an, prüft oder entfernt es. Aufrufer: *CRM - Seite* (Einrichtung) und *CRM - E-Mail-Abgleich* (jede Nacht).

**Ablauf:** Zugang (IMAP) in n8n speichern → Anmeldung prüfen → Zeile in *plugin crm · Mailboxes* → eigener Lese-Workflow je Postfach. n8n kann Postfächer nur über einen Auslöser mit fest eingetragenem Zugang lesen, daher ein Workflow je Postfach und darin ein Auslöser je Ordner. *List Folders* liest die Ordnernamen zur Auswahl mit dem n8n-Zusatzpaket `n8n-nodes-imap`; es steckt in einem eingebetteten Workflow, damit das Plugin auch ohne das Paket läuft (dann Ordner als Text). Fehlt der Lese-Workflow (z. B. nach einer Neuinstallation), legt ihn die nächste Prüfung wieder an. Fällt das Lesen aus, meldet n8n es hierher (*Reader Failed*), und die Einrichtungsseite zeigt „Gestört“.

**Schutz:** Das Passwort steht nur im n8n-Zugang. Scheitert die erste Anmeldung, bleibt nichts zurück. Beim Entfernen des Plugins räumt der Kern Lese-Workflows und Zugänge mit auf (`managed`).""", 380))
mailbox_wf = {'name': '📇 CRM - Postfach', 'description': 'Legt Lesekonten für den E-Mail-Abgleich des CRM an, prüft und entfernt sie (Plugin crm).', 'nodes': mn, 'connections': mc, 'settings': OWN}

# Eingang: von den Lese-Workflows aufgerufen
i_n, i_c = [], {}
i_n += [passthrough('Start', [0, 0]), read('Mailboxes', [220, 0]), read('Contacts', [440, 0]), read('Mails', [660, 0]), personnel([880, 0]), code('Sort Mails', MAIL + src('mail-text.js') + src('mail-intake.js').replace("const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);\n", ''), [1540, 0]),
        upsert('Save Mails', 'Mails', MAILS, [1760, 0]),
        code('Last Mail', """// Zuerst festhalten, dass gelesen wurde (auch wenn alles schon bekannt ist): je Postfach und Ordner.
const now = new Date().toISOString(), seen = new Map(); for (const { json: m } of $('Start').all()) { const id = Number(m.mailboxId); if (!seen.has(id)) seen.set(id, new Set()); const f = String(m.folder ?? '').replace(/^Folder: /, ''); if (f) seen.get(id).add(f); }
return $('Read Mailboxes').all().map(x => x.json).filter(b => seen.has(Number(b.id))).map(b => { let s; try { s = JSON.parse(b.folderState || '{}') ?? {}; } catch { s = {}; } for (const f of seen.get(Number(b.id))) s[f] = { ...(s[f] ?? { since: now }), last: now };
  return { json: { id: Number(b.id), row: { lastMailAt: now, status: 'ok', statusText: '', folderState: JSON.stringify(s) } } }; });""", [1100, 0]), upsert('Save Last Mail', 'Mailboxes', [('lastMailAt', 'string'), ('status', 'string'), ('statusText', 'string'), ('folderState', 'string')], [1320, 0])]
i_n += [settings([1980, 0]), code('Live', """// Takt „sofort“: gleich auswerten. Läuft schon ein Abgleich, sieht er am Ende selbst nach.
const now = $('Read Settings').all().some(x => x.json.mode === 'now'), waiting = $('Sort Mails').all().some(x => x.json.row.status === 'pending');
return [{ json: { write: now && waiting, live: true } }];""", [2200, 0]), iff('Live?', '={{ $json.write === true }}', [2420, 0]), call('Evaluate Now', 'PLUGIN_WORKFLOW:Mail Sync', [2640, 0], wait=False)]
chain(i_c, 'Start', 'Read Mailboxes', 'Read Contacts', 'Read Mails', 'Read Personnel', 'Last Mail', 'Save Last Mail', 'Sort Mails', 'Save Mails', 'Read Settings', 'Live', 'Live?', 'Evaluate Now')
i_n.append(note("""## 📇 CRM - E-Mail-Eingang
**Funktion:** nimmt neue E-Mails der Lese-Workflows an und merkt sie für den nächtlichen Abgleich vor.

**Aussortiert ohne Sprachmodell:** interne E-Mails (eigene Postfächer, KI-Mitarbeiter und deren Domains), Newsletter und automatische Nachrichten (außer von bekannten Kontakten), automatische Antworten, gefälschte Absender (DMARC) und, je Postfach einstellbar, unbekannte Kontakte. Davon bleiben nur Zeitpunkt und Grund, nie Absender oder Inhalt.

**LinkedIn:** Benachrichtigungen über Kommentare und Nachrichten werden an Absender und Betreff erkannt, aber nur für Personen aus dem CRM vorgemerkt. Links entstehen neu aus den Kennungen, Anmelde-Kennungen aus der E-Mail bleiben draußen.

**Vorgemerkt:** Absender, Beteiligte, Betreff und der neue Text ohne Zitate (höchstens 3.000 Zeichen), Anhänge nie. Nach dem Abgleich wird der Inhalt gelöscht. Dieselbe E-Mail in zwei Postfächern zählt einmal (Message-ID).

**Läufe** werden nicht gespeichert.""", 460))
intake_wf = {'name': '📇 CRM - E-Mail-Eingang', 'description': 'Nimmt neue E-Mails der verbundenen Postfächer an, sortiert Unwichtiges aus und merkt den Rest für den Abgleich vor; beim Takt „sofort“ startet sie ihn gleich (Plugin crm).', 'nodes': i_n, 'connections': i_c, 'settings': OWN}

# Ältere E-Mails: einmalig, im Hintergrund, mit denselben Regeln wie der Eingang
h_n, h_c = [], {}
h_n += [{'name': 'Every 15 Minutes', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [0, -100], 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': '4,19,34,49 * * * *'}]}}}, passthrough('Start', [0, 100]),
        config([220, 0], batch=50, maxFolders=3, windowDays=30, lockMinutes=10, retryMinutes=15), read('Mailboxes', [440, 0]), some_rows('Read Staged', 'Mails', 'status', 'history', [660, 0]),
        code('Plan History', CORE + src('history-common.js') + src('history-plan.js'), [880, 0]), switch('Route', ['read', 'evaluate', 'save'], [1100, 0]),
        {'name': 'List Mails', 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.2, 'position': [1320, -200], 'onError': 'continueRegularOutput', 'alwaysOutputData': True, 'parameters': {'source': 'parameter', 'mode': 'each', 'options': {'waitForSubWorkflow': True}, 'workflowJson': '={{ $json.workflow }}'}},
        {**read('Mailboxes', [1540, -200]), 'name': 'Read Mailboxes Again'}, read('Contacts', [1760, -200]), read('Mails', [1980, -200]), personnel([2200, -200]), code('Prepare Mails', CORE + src('history-mails.js'), [2420, -200]),
        {**code('Sort Mails', MAIL + src('mail-text.js') + src('mail-intake.js').replace("const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);\n", '').replace("$('Start').all()", "$('Prepare Mails').first().json.mails.map(json => ({ json }))"), [2640, -200]), 'alwaysOutputData': True},
        code('Mail Rows', "const l = $input.all().filter(x => x.json.row);\nreturn l.length ? l.map(x => ({ json: { write: true, ...x.json } })) : [{ json: { write: false } }];", [2860, -200]), iff('Any Mail?', '={{ $json.write === true }}', [3080, -200]), upsert('Save Mails', 'Mails', MAILS, [3300, -300]),
        # Der Lesestand rückt erst weiter, wenn die E-Mails gespeichert sind: Nach einem Abbruch kommt derselbe Stapel noch einmal.
        code('State Row', "const p = $('Plan History').first().json, r = p.route === 'read' ? $('Prepare Mails').first().json : p;\nreturn [{ json: { id: r.id, row: r.row } }];", [3520, 0]), update('Save State', 'Mailboxes', HISTORY_STATE, [3740, 0]),
        code('Next Step', "return [{ json: { continue: true } }];", [3960, 0]), call('Continue', 'PLUGIN_WORKFLOW:History', [4180, 0], wait=False),
        code('Import Call', "return [{ json: { import: true } }];", [1320, 100]), call('Evaluate', 'PLUGIN_WORKFLOW:Mail Sync', [1540, 100], wait=False)]
for t in ('Every 15 Minutes', 'Start'): link(h_c, t, 'Configuration')
chain(h_c, 'Configuration', 'Read Mailboxes', 'Read Staged', 'Plan History', 'Route'); link(h_c, 'Route', 'List Mails', 'Import Call', 'State Row'); chain(h_c, 'Import Call', 'Evaluate')
chain(h_c, 'List Mails', 'Read Mailboxes Again', 'Read Contacts', 'Read Mails', 'Read Personnel', 'Prepare Mails', 'Sort Mails', 'Mail Rows', 'Any Mail?'); link(h_c, 'Any Mail?', 'Save Mails', 'State Row'); chain(h_c, 'Save Mails', 'State Row', 'Save State', 'Next Step', 'Continue')
h_n.append(note("""## 📇 CRM - Ältere E-Mails
**Funktion:** liest einmalig nach, was vor dem Verbinden eines Postfachs kam (*Ältere E-Mails*: 3 oder 12 Monate). Startet beim Speichern eines Postfachs; alle 15 Minuten geht es weiter, falls etwas unterbrochen wurde. Ist nichts zu tun, endet der Lauf nach zwei Tabellenabfragen.

**Ablauf:** Monat für Monat, älteste zuerst, über alle Ordner: lesen in Stapeln → aussortieren mit den Regeln von *CRM - E-Mail-Eingang* → vormerken (Status `history`) → *CRM - E-Mail-Abgleich* wertet den Monat aus und ruft danach wieder hierher. So stimmt die Reihenfolge der Ereignisse, und es liegt nie mehr als ein Monat zwischengespeichert.

**Lesestand:** `historyState` in *plugin crm · Mailboxes*: `have` (je Ordner gelesen ab), `job` (Zeitraum und Nummer der letzten E-Mail je Ordner). Er rückt erst nach dem Speichern weiter. Ein neuer Ordner wird ganz nachgelesen, nach dem Verlängern nur der ältere Teil. Nach Fehlern wird die Pause länger, höchstens 6 Stunden.

**Nur lesend:** Nichts wird als gelesen markiert, verschoben oder gelöscht. Braucht das freie Zusatzpaket `n8n-nodes-imap`.

**Configuration:** `batch` (E-Mails je Ordner und Lauf), `maxFolders` (Ordner je Lauf), `windowDays` (Zeitraum je Auswertung), `lockMinutes` (so lange gilt eine Kette als lebendig), `retryMinutes`.""", 420))
history_wf = {'name': '📇 CRM - Ältere E-Mails', 'description': 'Liest auf Wunsch einmalig E-Mails aus der Zeit vor dem Verbinden nach und merkt sie Monat für Monat für den Abgleich vor (Plugin crm).', 'nodes': h_n, 'connections': h_c, 'settings': OWN}

# Abgleich: nachts, stündlich oder sofort
s_n, s_c = [], {}
s_n += [{'name': 'Every Night', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [0, -100], 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': '45 1 * * *'}]}}}, {'name': 'Every Hour', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [0, -300], 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': '15 * * * *'}]}}}, passthrough('Start', [0, 100]),
        config([220, 0], dailyCalls=40, maxCalls=40, maxMailsPerCall=8, maxAttempts=3, keepDays=30, maxRunMinutes=60, importDailyCalls=1000, importCalls=10, importMailsPerCall=15, importAttempts=12), read('Mailboxes', [440, 0]), read('MailRuns', [660, 0]),
        settings([660, 200]), usage([660, 400]), waiting('Read Waiting', [660, 600]), code('Gate', src('mail-gate.js'), [880, 0]),
        code('Run Row', "return [{ json: { id: -1, row: { startedAt: new Date().toISOString(), finishedAt: '', kind: $json.kind } } }];".replace('$json', "$('Gate').first().json"), [1100, 0]), upsert('Start Run', 'MailRuns', [RUNS[0], RUNS[1], ('kind', 'string')], [1100, 200]),
        # Zwei Läufe zur selben Sekunde: Der zuerst eingetragene läuft, der andere tritt zurück.
        {**read('MailRuns', [1100, 400]), 'name': 'Read Runs Again'}, code('First In Line', """const own = Number($('Start Run').first().json.id), since = Date.now() - $('Configuration').first().json.maxRunMinutes * 60000;
return [{ json: { write: !$input.all().map(x => x.json).some(r => r.id !== undefined && !r.finishedAt && Date.parse(r.startedAt) > since && Number(r.id) < own), id: own } }];""", [1100, 600]), iff('First In Line?', '={{ $json.write === true }}', [1320, 600]), delete('Step Back', 'MailRuns', 'id', '={{ $json.id }}', [1540, 700]),
        iff('Check Mailboxes?', "={{ $('Gate').first().json.check === true }}", [1320, 0]),
        code('Mailboxes Again', "return $('Gate').first().json.boxes.map(mailboxId => ({ json: { action: 'check', mailboxId } }));", [1540, 0]), call('Check Mailbox', 'PLUGIN_WORKFLOW:Mailbox', [1760, 0], onError='continueRegularOutput'),
        # Ein wieder verbundenes Postfach holt Versäumtes nach; dafür kurz Zeit lassen.
        {'name': 'Catch Up', 'type': 'n8n-nodes-base.wait', 'typeVersion': 1.1, 'position': [1760, 200], 'parameters': {'amount': 20}},
        read('Mails', [1980, 0]), read('Contacts', [2200, 0]), read('Deals', [2420, 0]), read('Entries', [2640, 0]), code('Plan Reviews', MAIL + src('mail-plan.js'), [2860, 0]),
        code('Requests', "const { calls } = $json;\nreturn calls.length ? calls.map(c => ({ json: { write: true, ...c.request } })) : [{ json: { write: false } }];", [3080, 0]), iff('Any Mail?', '={{ $json.write === true }}', [3300, 0]),
        call('Evaluate Mails', 'WORKFLOW:Model Text', [3520, -100], onError='continueRegularOutput'), code('Apply Reviews', MAIL + src('mail-apply.js'), [3740, 0]),
        code('Prepare Contacts', "const l = $('Apply Reviews').first().json.contacts;\nreturn l.length ? l.map(c => ({ json: { write: true, ...c } })) : [{ json: { write: false } }];", [3960, 0]), iff('Write Contacts?', '={{ $json.write === true }}', [4180, 0]), upsert('Save Contacts', 'Contacts', CONTACTS, [4400, -120]),
        code('Prepare Deals', """// Neue Kontakte und Vorgänge bekommen ihre Nummer erst beim Speichern; die Reihenfolge bleibt gleich.
const p = $('Apply Reviews').first().json, ids = $('Save Contacts').isExecuted ? $('Save Contacts').all().map(x => Number(x.json.id)) : [], idOf = key => { const i = p.contacts.findIndex(c => c.key === key); return i >= 0 ? ids[i] : Number(key); };
return p.deals.length ? p.deals.map(d => ({ json: { write: true, id: d.id, row: { ...d.row, contactId: d.contactKey ? idOf(d.contactKey) : d.row.contactId } } })) : [{ json: { write: false } }];""", [4620, 0]), iff('Write Deals?', '={{ $json.write === true }}', [4840, 0]), upsert('Save Deals', 'Deals', [d for d in DEALS if d[0] != 'task'], [5060, -120]),
        code('Prepare Entries', """const p = $('Apply Reviews').first().json, ids = $('Save Deals').isExecuted ? $('Save Deals').all().map(x => Number(x.json.id)) : [];
return p.entries.length ? p.entries.map(e => ({ json: { write: true, id: -1, row: { ...e.row, dealId: e.dealId || ids[p.deals.findIndex(d => d.key === e.dealKey)] } } })) : [{ json: { write: false } }];""", [5280, 0]), iff('Write Entries?', '={{ $json.write === true }}', [5500, 0]), upsert('Save Entries', 'Entries', MAIL_ENTRIES, [5720, -120]),
        code('Prepare Mails', "const l = $('Apply Reviews').first().json.mails;\nreturn l.length ? l.map(({ id, ...row }) => ({ json: { write: true, id, row } })) : [{ json: { write: false } }];", [5940, 0]), iff('Write Mails?', '={{ $json.write === true }}', [6160, 0]), upsert('Close Mails', 'Mails', MAIL_DONE, [6380, -120]),
        # Nachts aufräumen: mehrere Einträge eines Tages zusammenfassen, geklärte Fragen schließen
        {**read('Entries', [6600, 0]), 'name': 'Read Entries Again'}, code('Plan Tidy', MAIL + src('mail-tidy-plan.js'), [6820, 0]), code('Tidy Requests', "const { calls } = $json;\nreturn calls.length ? calls.map(c => ({ json: { write: true, ...c.request } })) : [{ json: { write: false } }];", [7040, 0]), iff('Tidy?', '={{ $json.write === true }}', [7260, 0]),
        call('Tidy Entries', 'WORKFLOW:Model Text', [7480, -100], onError='continueRegularOutput'), code('Apply Tidy', MAIL + src('mail-tidy-apply.js'), [7700, 0]),
        code('Tidy Rows', "const l = $('Apply Tidy').first().json.saves;\nreturn l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];", [7920, 0]), iff('Write Tidy?', '={{ $json.write === true }}', [8140, 0]), upsert('Save Tidy', 'Entries', ENTRIES, [8360, -120]),
        # Erst wenn der gemeinsame Text gespeichert ist, entfallen die übrigen; -1 gibt es nie.
        code('Merged Entries', "return [-1, ...$('Apply Tidy').first().json.removes].map(id => ({ json: { id } }));", [8580, 0]), delete('Delete Merged', 'Entries', 'id', '={{ $json.id }}', [8800, 0]),
        code('Run Result', """// Aussortiertes seit dem letzten Lauf mitzählen, damit sichtbar ist, dass gelesen wurde.
const s = $('Apply Reviews').first().json.stats, tidy = $('Apply Tidy').first().json, t = tidy.stats, imported = $('Gate').first().json.kind === 'import', runs = $('Read MailRuns').all().map(x => x.json).filter(r => r.startedAt && r.kind !== 'import'), last = runs.map(r => r.startedAt).sort().at(-1) ?? '', now = $('Start Run').first().json;
const ignored = imported ? 0 : $('Read Mails').all().map(x => x.json).filter(m => m.status === 'ignored' && String(m.createdAt ?? m.receivedAt) > last).length;
return [{ json: { id: Number(now.id), row: { startedAt: now.startedAt, finishedAt: new Date().toISOString(), read: s.read + ignored, ignored, logged: s.logged, created: s.created, failed: s.failed, waiting: s.waiting, calls: s.calls + t.calls, tokens: s.tokens + t.tokens, kind: $('Gate').first().json.kind, tidied: tidy.removes.length, cost: Number((s.cost + t.cost).toFixed(8)), unpriced: s.unpriced + t.unpriced } } }];""", [9020, 0]),
        usage([9240, 0], 'Read Usage Again'), code('Usage Row', """// Verbrauch des Tages: für das Tageslimit und die Monatskosten. Der Import älterer E-Mails zählt getrennt.
const kind = $('Gate').first().json.kind === 'import' ? 'importday' : 'day', r = $('Run Result').first().json.row, day = $now.toFormat('yyyy-MM-dd'), old = (kind === 'day' ? $input : $('Read MailRuns')).all().map(x => x.json).find(u => u.day === day && (kind === 'day' || u.kind === kind)), sum = k => Number(old?.[k] ?? 0) + Number(r[k] ?? 0);
return [{ json: { id: old ? Number(old.id) : -1, row: { kind, day, calls: sum('calls'), tokens: sum('tokens'), cost: Number(sum('cost').toFixed(8)), unpriced: sum('unpriced') } } }];""", [9460, 0]), upsert('Save Usage', 'MailRuns', USAGE, [9680, 0]),
        code('Close Run', "return $('Run Result').all();", [9900, 0]), upsert('Finish Run', 'MailRuns', RUNS, [10120, 0]),
        code('Outdated', """// Alte Vermerke und Protokolle löschen; -1 gibt es nie. Wartende ältere E-Mails bleiben; Läufe des Imports dienen nur als Sperre und verschwinden gleich wieder.
const before = new Date(Date.now() - $('Configuration').first().json.keepDays * 86400000).toISOString(), old = (n, f) => $(n).all().map(x => x.json).filter(r => r.id !== undefined && f(r)).map(r => Number(r.id));
const mails = old('Read Mails', m => !['pending', 'history'].includes(m.status) && String(m.receivedAt) < before), newest = $('Read MailRuns').all().map(x => x.json).filter(r => r.startedAt && r.kind !== 'import').map(r => Number(r.id)).sort((a, b) => b - a)[200] ?? 0, runs = old('Read MailRuns', r => r.startedAt && ((r.kind === 'import' && r.finishedAt) || String(r.startedAt) < before || Number(r.id) <= newest));
return Array.from({ length: Math.max(1, mails.length, runs.length) }, (_, i) => ({ json: { mail: mails[i] ?? -1, run: runs[i] ?? -1 } }));""", [10340, 0]), delete('Delete Old Mails', 'Mails', 'id', '={{ $json.mail }}', [10560, 0]),
        code('Outdated Runs', "return $('Outdated').all();", [10780, 0]), delete('Delete Old Runs', 'MailRuns', 'id', '={{ $json.run }}', [11000, 0]),
        waiting('Read Rest', [11220, 0]), code('More', """// Während des Laufs Eingetroffenes (sofort) oder mehr als ein Lauf schafft: gleich weiter, solange das Tageslimit reicht. Gescheiterte warten auf den nächsten Lauf.
const g = $('Gate').first().json, r = $('Run Result').first().json.row, rest = $input.all().some(x => x.json.id !== undefined && !Number(x.json.attempts ?? 0));
// Nach einem Import zuerst das Neue, das er aufgehalten hat; sonst mit den älteren E-Mails weiter, solange es vorangeht.
if (g.kind === 'import') { const fresh = rest && g.normal > 0; return [{ json: { more: true, write: fresh, continue: !fresh && $('Apply Reviews').first().json.mails.some(m => !['history', 'failed'].includes(m.status)) } }]; }
return [{ json: { more: true, write: rest && g.left > r.calls && (r.calls > 0 || $('Plan Reviews').first().json.closed.length > 0) && (g.mode === 'now' || r.waiting > 0) } }];""", [11440, 0]), iff('More?', '={{ $json.write === true }}', [11660, 0]), call('Continue', 'PLUGIN_WORKFLOW:Mail Sync', [11880, 0], wait=False),
        iff('More History?', '={{ $json.continue === true }}', [11880, 400]), call('Continue History', 'PLUGIN_WORKFLOW:History', [12100, 400], wait=False),
        code('Any News', "// Neue Einträge: Entwürfe für „Heute dran“ gleich nachziehen, sonst hier Schluss.\nreturn $('Gate').first().json.kind !== 'import' && $('Run Result').first().json.row.logged > 0 ? [{ json: { more: true } }] : [];", [11880, 200]), call('Start Drafts', 'PLUGIN_WORKFLOW:Drafts', [12100, 200], wait=False, onError='continueRegularOutput')]
link(s_c, 'Every Night', 'Configuration'); link(s_c, 'Every Hour', 'Configuration'); chain(s_c, 'Start', 'Configuration', 'Read Mailboxes', 'Read MailRuns', 'Read Settings', 'Read Usage', 'Read Waiting', 'Gate', 'Run Row', 'Start Run', 'Read Runs Again', 'First In Line', 'First In Line?'); link(s_c, 'First In Line?', 'Check Mailboxes?', 'Step Back'); link(s_c, 'Check Mailboxes?', 'Mailboxes Again', 'Read Mails')
chain(s_c, 'Mailboxes Again', 'Check Mailbox', 'Catch Up', 'Read Mails', 'Read Contacts', 'Read Deals', 'Read Entries', 'Plan Reviews', 'Requests', 'Any Mail?')
link(s_c, 'Any Mail?', 'Evaluate Mails', 'Apply Reviews'); chain(s_c, 'Evaluate Mails', 'Apply Reviews', 'Prepare Contacts', 'Write Contacts?')
for a, b, nxt in [('Write Contacts?', 'Save Contacts', 'Prepare Deals'), ('Write Deals?', 'Save Deals', 'Prepare Entries'), ('Write Entries?', 'Save Entries', 'Prepare Mails'), ('Write Mails?', 'Close Mails', 'Read Entries Again'), ('Write Tidy?', 'Save Tidy', 'Merged Entries')]: link(s_c, a, b, nxt); link(s_c, b, nxt)
chain(s_c, 'Prepare Deals', 'Write Deals?'); chain(s_c, 'Prepare Entries', 'Write Entries?'); chain(s_c, 'Prepare Mails', 'Write Mails?'); chain(s_c, 'Read Entries Again', 'Plan Tidy', 'Tidy Requests', 'Tidy?'); link(s_c, 'Tidy?', 'Tidy Entries', 'Apply Tidy'); chain(s_c, 'Tidy Entries', 'Apply Tidy', 'Tidy Rows', 'Write Tidy?'); chain(s_c, 'Merged Entries', 'Delete Merged', 'Run Result', 'Read Usage Again', 'Usage Row', 'Save Usage', 'Close Run', 'Finish Run', 'Outdated', 'Delete Old Mails', 'Outdated Runs', 'Delete Old Runs', 'Read Rest', 'More', 'More?'); link(s_c, 'More?', 'Continue', 'More History?'); link(s_c, 'More History?', 'Continue History', 'Any News'); link(s_c, 'Any News', 'Start Drafts')
s_n.append(note("""## 📇 CRM - E-Mail-Abgleich
**Funktion:** hält das CRM aus den verbundenen Postfächern aktuell. Takt auf der Einrichtungsseite: *nachts* (1:45 Uhr), *stündlich* (Minute 15) oder *sofort* (gestartet vom *CRM - E-Mail-Eingang*; die Stunde fängt dann nur Liegengebliebenes auf). Ohne Postfach oder ohne neue E-Mails kein Modellaufruf.

**Ablauf:** Postfächer prüfen → vorgemerkte E-Mails je Firma bündeln → ein Aufruf von *Model Text* (Systemmodell *Schnell*) je Firma → *Apply Reviews* prüft jeden Vorschlag → Kontakte, Vorgänge, Verlauf schreiben → Inhalt der E-Mails löschen → nachts aufräumen → Verbrauch und Protokoll. *Gate* entscheidet über Takt, Sperre und Tageslimit.

**Aufräumen (nachts):** fasst mehrere Einträge des Abgleichs vom Vortag zusammen (nur bei *stündlich* und *sofort*) und schließt seine Fragen, die der Verlauf inzwischen beantwortet. Einträge von Menschen und KI-Mitarbeitern bleiben unberührt. Eine Zahl, die in keinem Eintrag stand, verwirft die Zusammenfassung.

**Regeln:** Der Abgleich ergänzt, außer beim Aufräumen eigener Einträge. Stufen nur vorwärts; *Bezahlt* und *Beendet* werden zur offenen Frage. Vorhandene Kontaktdaten bleiben, ein ersetzter nächster Schritt steht im Eintrag. Jeder Eintrag nennt seine E-Mail, keine wird zweimal eingetragen (`mailId`).

**Ältere E-Mails** (gestartet von *CRM - Ältere E-Mails*) gehen denselben Weg, aber nur in Kontakte und Verlauf: keine Fragen, keine nächsten Schritte, vorhandene Vorgänge behalten Stufe und Termin. Autor ist „E-Mail-Import“. Eigenes Kontingent am Tag, Pause von 1:30 bis 3:00 Uhr.

**LinkedIn:** Vorgemerkte Benachrichtigungen trägt *Apply Reviews* ohne Modell ein, beim laufenden Vorgang der Person. Ohne laufenden Vorgang werden sie verworfen.

**Schutz:** E-Mails sind fremder Inhalt: Das Modell hat keine Werkzeuge und liefert nur Vorschläge nach Schema, Links werden entfernt.

**Configuration:** `dailyCalls` (Tageslimit, solange keins eingestellt ist), `maxCalls` (Auswertungen je Lauf, danach folgt gleich der nächste), `maxMailsPerCall`, `maxAttempts` (Versuche je E-Mail), `keepDays` (Vermerke und Protokoll in Tagen), `maxRunMinutes` (danach gilt ein Lauf als abgebrochen). Für ältere E-Mails: `importDailyCalls` (Aufrufe am Tag), `importCalls` (je Lauf), `importMailsPerCall`, `importAttempts`.""", 680))
sync_wf = {'name': '📇 CRM - E-Mail-Abgleich', 'description': 'Hält das CRM nachts, stündlich oder sofort aus den verbundenen Postfächern aktuell: Verlauf, Stufe, nächster Schritt und neue Anfragen (Plugin crm).', 'nodes': s_n, 'connections': s_c, 'settings': OWN}

# Lage je Unternehmen: nachts nach dem E-Mail-Abgleich, unabhängig von Postfächern
b_n, b_c = [], {}
b_n += [{'name': 'Every Night', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [0, -100], 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': '5 2 * * *'}]}}}, passthrough('Start', [0, 100]),
        config([220, 0], dailyCalls=40, maxCalls=40), settings([440, 0]), usage([660, 0]), read('Mailboxes', [880, 0]), read('Contacts', [1100, 0]), read('Deals', [1320, 0]), read('Entries', [1540, 0]),
        code('Plan Briefs', CORE + src('brief-common.js') + src('brief-plan.js'), [1760, 0]), code('Requests', "const { calls } = $json;\nreturn calls.length ? calls.map(c => ({ json: { write: true, ...c.request } })) : [{ json: { write: false } }];", [1980, 0]), iff('Any Change?', '={{ $json.write === true }}', [2200, 0]),
        call('Write Briefs', 'WORKFLOW:Model Text', [2420, -100], onError='continueRegularOutput'), code('Apply Briefs', MAIL + src('brief-apply.js'), [2640, -100]),
        # Eigene Zeile für den Verbrauch: So überschreibt ein gleichzeitiger E-Mail-Abgleich ihn nicht.
        code('Usage Row', "return [{ json: { id: -1, row: $('Apply Briefs').first().json.usage } }];", [2860, -100]), upsert('Save Usage', 'MailRuns', USAGE, [3080, -100]),
        code('Brief Rows', "const l = $('Apply Briefs').first().json.saves;\nreturn l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];", [3300, -100]), iff('Write Rows?', '={{ $json.write === true }}', [3520, -100]), upsert('Save Briefs', 'Contacts', BRIEF, [3740, -200])]
for t in ('Every Night', 'Start'): link(b_c, t, 'Configuration')
chain(b_c, 'Configuration', 'Read Settings', 'Read Usage', 'Read Mailboxes', 'Read Contacts', 'Read Deals', 'Read Entries', 'Plan Briefs', 'Requests', 'Any Change?', 'Write Briefs', 'Apply Briefs', 'Usage Row', 'Save Usage', 'Brief Rows', 'Write Rows?', 'Save Briefs')
b_n.append(note("""## 📇 CRM - Lage
**Funktion:** schreibt je Unternehmen in höchstens drei Sätzen auf, worum es geht, was offen ist und was als Nächstes ansteht. Nachts um 2:05 Uhr, nach dem E-Mail-Abgleich, und einmal sofort beim Speichern der Einstellungen. Zu sehen oben in der Akte.

**Kosten:** Gefragt wird nur, wo sich seit der letzten Lage etwas geändert hat (`briefKey`), laufende Kunden zuerst, höchstens das halbe Tageslimit je Lauf. Ein Aufruf von *Model Text* (Systemmodell *Schnell*) je Unternehmen. Kunden mit nur einem alten Eintrag bekommen keine Lage.

**Schutz:** Das Modell sieht keine E-Mail-Adressen und Telefonnummern, hat keine Werkzeuge und ändert keine Kundendaten: Gespeichert werden nur `brief`, `briefKey` und `briefAt` in *plugin crm · Contacts*. Enthält ein Text eine Zahl, die nicht im CRM steht, wird er verworfen. Schlägt ein Aufruf fehl, folgt der nächste Versuch in der Nacht darauf.

**Configuration:** `dailyCalls` (Tageslimit, solange keins eingestellt ist), `maxCalls` (Aufrufe je Lauf).""", 400))
brief_wf = {'name': '📇 CRM - Lage', 'description': 'Fasst nachts je Unternehmen zusammen, worum es geht, was offen ist und was als Nächstes ansteht (Plugin crm).', 'nodes': b_n, 'connections': b_c, 'settings': OWN}

REQUESTS = "const { calls } = $json;\nreturn calls.length ? calls.map(c => ({ json: { write: true, ...c.request } })) : [{ json: { write: false } }];"
# „Heute dran“ vorbereiten: nachts nach der Lage, nach einem Abgleich mit neuen Einträgen und nach einer Aktion auf der Seite
d_n, d_c = [], {}
d_n += [{'name': 'Every Night', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [0, -100], 'parameters': {'rule': {'interval': [{'field': 'cronExpression', 'expression': '20 2 * * *'}]}}}, passthrough('Start', [0, 100]),
        config([220, 0], dailyCalls=40, maxCalls=20), settings([440, 0]), usage([660, 0]), read('Mailboxes', [880, 0]), read('Contacts', [1100, 0]), read('Deals', [1320, 0]), read('Entries', [1540, 0]),
        # Zuerst den nächsten Schritt nachführen, dann für alles, was heute zu tun ist, den Text schreiben.
        code('Plan Steps', CORE + src('brief-common.js') + src('agenda.js') + src('step-plan.js'), [1760, 0]), code('Step Requests', REQUESTS, [1980, 0]), iff('Any Step?', '={{ $json.write === true }}', [2200, 0]),
        call('Choose Steps', 'WORKFLOW:Model Text', [2420, -200], onError='continueRegularOutput'), code('Apply Steps', MAIL + src('brief-common.js') + src('agenda.js') + src('step-apply.js'), [2640, 0]),
        {**read('Deals', [2860, 0]), 'name': 'Read Deals Now'},
        code('Step Rows', """// Hat in der Zwischenzeit jemand den Vorgang geändert, gilt dessen Stand.
const now = new Map($('Read Deals Now').all().map(x => [Number(x.json.id), x.json])), seen = new Map($('Read Deals').all().map(x => [Number(x.json.id), x.json])), as = d => JSON.stringify(['stage', 'nextStep', 'dueDate', 'stepAt', 'mailedAt'].map(k => String(d?.[k] ?? '')));
const l = $('Apply Steps').first().json.saves.filter(s => now.has(Number(s.id)) && as(now.get(Number(s.id))) === as(seen.get(Number(s.id))));
return l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];""", [3080, 0]), iff('Write Steps?', '={{ $json.write === true }}', [3300, 0]),
        upsert('Save Steps', 'Deals', [(c, 'string') for c in ('nextStep', 'dueDate', 'stepAt', 'mailedAt')] + DRAFT, [3520, -200]),
        code('Log Rows', """const day = $now.toFormat('yyyy-MM-dd'), l = $('Step Rows').all().map(x => x.json).filter(s => s.log);
return l.length ? l.map(s => ({ json: { write: true, id: -1, row: { dealId: Number(s.id), kind: 'Nächster Schritt', text: s.log, date: day, author: 'CRM', source: '', answer: '', answeredBy: '', answeredAt: '' } } })) : [{ json: { write: false } }];""", [3740, -200]), iff('Write Log?', '={{ $json.write === true }}', [3960, -200]), upsert('Save Log', 'Entries', ENTRIES, [4180, -300]),
        code('Plan Drafts', CORE + src('brief-common.js') + src('agenda.js') + src('draft-plan.js'), [4400, 0]), code('Requests', REQUESTS, [4620, 0]), iff('Any Draft?', '={{ $json.write === true }}', [4840, 0]),
        call('Write Drafts', 'WORKFLOW:Model Text', [5060, -200], onError='continueRegularOutput'), code('Apply Drafts', MAIL + src('draft-apply.js'), [5280, 0]),
        code('Usage Row', "const row = $('Apply Drafts').first().json.usage;\nreturn [{ json: { write: row.calls > 0, id: -1, row } }];", [5500, 0]), iff('Any Usage?', '={{ $json.write === true }}', [5720, 0]), upsert('Save Usage', 'MailRuns', USAGE, [5940, -200]),
        code('Draft Rows', "const l = $('Apply Drafts').first().json.saves;\nreturn l.length ? l.map(x => ({ json: { write: true, ...x } })) : [{ json: { write: false } }];", [6160, 0]), iff('Write Rows?', '={{ $json.write === true }}', [6380, 0]), upsert('Save Drafts', 'Deals', [('stepAt', 'string')] + DRAFT, [6600, -200]),
        code('Result', """// Für die Seite: der neue Schritt und ob ein Text entstand.
const s = $('Step Rows').first().json, text = $('Apply Drafts').first().json.saves.some(x => { try { return !!JSON.parse(x.row.draft).text; } catch { return false; } });
return [{ json: { ...(s.write ? { nextStep: s.row.nextStep, dueDate: s.row.dueDate } : {}), text } }];""", [6820, 0])]
for t in ('Every Night', 'Start'): link(d_c, t, 'Configuration')
chain(d_c, 'Configuration', 'Read Settings', 'Read Usage', 'Read Mailboxes', 'Read Contacts', 'Read Deals', 'Read Entries', 'Plan Steps', 'Step Requests', 'Any Step?')
link(d_c, 'Any Step?', 'Choose Steps', 'Apply Steps'); chain(d_c, 'Choose Steps', 'Apply Steps', 'Read Deals Now', 'Step Rows', 'Write Steps?'); link(d_c, 'Write Steps?', 'Save Steps', 'Plan Drafts'); chain(d_c, 'Save Steps', 'Log Rows', 'Write Log?'); link(d_c, 'Write Log?', 'Save Log', 'Plan Drafts')
chain(d_c, 'Save Log', 'Plan Drafts', 'Requests', 'Any Draft?'); link(d_c, 'Any Draft?', 'Write Drafts', 'Apply Drafts'); chain(d_c, 'Write Drafts', 'Apply Drafts', 'Usage Row', 'Any Usage?'); link(d_c, 'Any Usage?', 'Save Usage', 'Draft Rows'); chain(d_c, 'Save Usage', 'Draft Rows', 'Write Rows?'); link(d_c, 'Write Rows?', 'Save Drafts', 'Result'); chain(d_c, 'Save Drafts', 'Result')
d_n.append(note("""## 📇 CRM - Entwürfe
**Funktion:** bereitet die Seite *Heute dran* vor. Erst führt sie nach Neuigkeiten den nächsten Schritt samt Termin nach (*Plan Steps* bis *Save Log*), dann schreibt sie für alles, was heute zu tun ist, eine E-Mail vor. Verschickt wird nichts. Jede Änderung am nächsten Schritt steht mit dem alten im Verlauf (Art *Nächster Schritt*, Autor *CRM*); ein vereinbarter Termin bleibt, solange der Schritt noch passt. Hat inzwischen jemand den Vorgang geändert, gilt dessen Stand (*Step Rows*).

**Wann:** nachts um 2:20 Uhr, nach einem E-Mail-Abgleich mit neuen Einträgen, beim Speichern der Einstellungen und mit `dealId` nach einer Aktion auf der Seite (dann nur dieser Vorgang).

**Wer ist dran?** Entscheiden feste Regeln ohne Sprachmodell (gemeinsamer Teil wortgleich in *CRM - Seite*): Termin erreicht, Kunde wartet, sieben Tage keine Antwort, Neues seit dem letzten Schritt, kein nächster Schritt, 30 Tage nach der Rechnung.

**LinkedIn:** Schritte mit dem Wort „LinkedIn“ und Benachrichtigungen bekommen einen kurzen Text statt einer E-Mail. Für fremde Beiträge fügt der Benutzer den Text ein (`post`, `thought`), sonst gibt es keinen Aufruf.

**Kosten:** ein Aufruf von *Model Text* (Systemmodell *Schnell*) je Vorgang mit Neuigkeiten und einer je fälligem Entwurf, erneut nur, wenn sich der Stand geändert hat (`draftKey`). Zählt zum Tageslimit.

**Schutz:** keine E-Mail-Adressen und Telefonnummern an das Modell, keine Werkzeuge. Links und Zahlen, die nicht im CRM stehen, verwerfen Text oder Schritt; dann fragt die Seite.

**Configuration:** `dailyCalls` (Tageslimit, solange keins eingestellt ist), `maxCalls` (Aufrufe je Lauf, für Schritte und Entwürfe getrennt).""", 600))
draft_wf = {'name': '📇 CRM - Entwürfe', 'description': 'Setzt nach Neuigkeiten den nächsten Schritt und schreibt für fällige Vorgänge E-Mails vor; verschickt nie etwas (Plugin crm).', 'nodes': d_n, 'connections': d_c, 'settings': OWN}

# ---------------- Original-E-Mail anzeigen ----------------
def embedded(name, p): return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.2, 'position': p, 'onError': 'continueRegularOutput', 'alwaysOutputData': True, 'parameters': {'source': 'parameter', 'workflowJson': '={{ $json.workflow }}', 'mode': 'each', 'options': {'waitForSubWorkflow': True}}}
found = lambda plan: src('mail-view-find.js').replace("$('PLAN')", f"$('{plan}')")
v_n, v_c = [], {}
v_n += [passthrough('Start', [0, 0]), config([220, 0], daysAround=5, maxMails=500, maxTextChars=60000), read('Mailboxes', [440, 0]),
        code('Plan Search', 'const WIDE = false;\n' + src('mail-view-plan.js'), [660, 0]), iff('Any Search?', '={{ $json.write === true }}', [880, 0]), embedded('Search Mails', [1100, -100]), code('Find Mail', found('Plan Search'), [1320, -100]), iff('Found?', '={{ $json.write === true }}', [1540, -100]),
        code('Plan Wider Search', 'const WIDE = true;\n' + src('mail-view-plan.js'), [1760, 100]), iff('Any Wider Search?', '={{ $json.write === true }}', [1980, 100]), embedded('Search Wider', [2200, 0]), code('Find Wider', found('Plan Wider Search'), [2420, 0]), iff('Found Wider?', '={{ $json.write === true }}', [2640, 0]),
        embedded('Load Mail', [2860, -200]), code('Document', CORE + src('mail-text.js') + src('mail-view-document.js'), [3080, -200]),
        code('Not Found', """// Nicht erreichbar ist etwas anderes als gelöscht.
const last = [$('Find Mail'), $('Find Wider')].filter(x => x.isExecuted).map(x => x.first().json), down = last.length > 0 && last.every(x => x.failed === x.tried);
return [{ json: { status: down ? 502 : 404, body: { version: 1, error: down ? 'Das Postfach ist gerade nicht erreichbar, oder in n8n fehlt das Zusatzpaket n8n-nodes-imap.' : 'Diese E-Mail liegt in keinem verbundenen Postfach mehr. Wahrscheinlich wurde sie gelöscht.' + (last.some(x => x.failed) ? ' Ein Postfach war gerade nicht erreichbar.' : '') } } }];""", [2860, 200])]
chain(v_c, 'Start', 'Configuration', 'Read Mailboxes', 'Plan Search', 'Any Search?'); link(v_c, 'Any Search?', 'Search Mails', 'Plan Wider Search'); chain(v_c, 'Search Mails', 'Find Mail', 'Found?'); link(v_c, 'Found?', 'Load Mail', 'Plan Wider Search')
chain(v_c, 'Plan Wider Search', 'Any Wider Search?'); link(v_c, 'Any Wider Search?', 'Search Wider', 'Not Found'); chain(v_c, 'Search Wider', 'Find Wider', 'Found Wider?'); link(v_c, 'Found Wider?', 'Load Mail', 'Not Found'); chain(v_c, 'Load Mail', 'Document')
v_n.append(note("""## 📇 CRM - Original-E-Mail
**Funktion:** holt auf Klick („Original-E-Mail anzeigen“) die E-Mail, aus der ein Eintrag im Verlauf stammt, aus den verbundenen Postfächern. Aufruf nur von *CRM - Seite*, nur zu Einträgen mit gespeicherter Kennung (`mailId`).

**Ablauf:** In allen Ordnern die Kopfdaten rund um den Tag der E-Mail lesen und die genaue Message-ID vergleichen (*Search Mails*). Ohne Treffer alles vom und an den Kunden durchsehen (*Search Wider*), dann genau diese E-Mail mit Text holen (*Load Mail*).

**Schutz:** nur lesend, nichts wird als gelesen markiert. Andere E-Mails verlassen die Suche nicht. Die Seite bekommt reinen Text, nie HTML und keine Anhänge. Nichts wird gespeichert, auch keine Läufe. Kein Sprachmodell, keine Kosten.

**Voraussetzung:** freies Zusatzpaket `n8n-nodes-imap`; die Aufrufe sind eingebettet, damit ohne das Paket nur sie fehlschlagen.

**Configuration:** `daysAround` (Tage um das Datum beim ersten Versuch), `maxMails` (Kopfdaten je Ordner), `maxTextChars` (Zeichen im Lesefenster, höchstens 100.000).""", 420))
view_wf = {'name': '📇 CRM - Original-E-Mail', 'description': 'Holt auf Klick die E-Mail zu einem Eintrag im Verlauf aus dem Postfach und zeigt sie als Text; speichert nichts (Plugin crm).', 'nodes': v_n, 'connections': v_c, 'settings': OWN}

# ---------------- Seiten ----------------
pn, pc = [], {}
pn += [{'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
        'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/crm', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}},
       read('Contacts', [220, 0]), read('Deals', [440, 0]), read('Entries', [660, 0]), read('Mailboxes', [660, 200]), read('MailRuns', [660, 400]), settings([660, 600]), usage([660, 800]), code('Plan Request', CORE + src('brief-common.js') + src('agenda.js') + src('mail-ref.js') + src('page-plan.js'), [880, 0]), switch('Route', ['save', 'delete', 'describe', 'mailbox', 'settings', 'respond', 'mail'], [1100, 0]),
       code('Mail Call', "return [{ json: $('Plan Request').first().json.call }];", [1320, 1360]), call('Show Mail', 'PLUGIN_WORKFLOW:Mail View', [1540, 1360], onError='continueRegularOutput'),
       code('Mail Shown', "const r = $input.first().json;\nreturn [{ json: { status: r.status ?? 502, body: r.body ?? { version: 1, error: 'Die E-Mail ließ sich gerade nicht laden. Bitte erneut versuchen.' } } }];", [1760, 1360]),
       code('Settings Row', "return [{ json: $('Plan Request').first().json.settings }];", [1320, 960]), upsert('Save Settings', 'MailRuns', MAIL_SETTINGS, [1540, 960]),
       # Was sich geändert hat, gleich zusammenfassen; ist die Lage ausgeschaltet oder aktuell, endet der Lauf ohne Modellaufruf.
       call('Start Briefs', 'PLUGIN_WORKFLOW:Briefs', [1540, 1160], wait=False, onError='continueRegularOutput'), call('Refresh Drafts', 'PLUGIN_WORKFLOW:Drafts', [1760, 1160], wait=False, onError='continueRegularOutput'),
       code('Settings Saved', "// Wartendes nicht bis zur nächsten Stunde liegen lassen.\nconst mode = $('Plan Request').first().json.settings.row.mode;\nreturn [{ json: { write: mode !== 'night', more: true, status: 200, body: { version: 1, message: 'Gespeichert.' } } }];", [1760, 960]),
       code('Mailbox Call', "return [{ json: $('Plan Request').first().json.call }];", [1320, 700]), call('Manage Mailbox', 'PLUGIN_WORKFLOW:Mailbox', [1540, 700], onError='continueRegularOutput'),
       code('Mailbox Answer', """const p = $('Plan Request').first().json, r = $input.first().json, ok = r.status === 200;
return [{ json: { write: ok && p.sync === true, status: r.status ?? 502, body: r.body ?? { version: 1, error: 'Postfach nicht erreichbar. Bitte erneut versuchen.' } } }];""", [1760, 700]), iff('Sync Now?', '={{ $json.write === true }}', [1980, 700]),
       call('Start Sync', 'PLUGIN_WORKFLOW:Mail Sync', [2200, 600], wait=False), code('Sync Started', "return [{ json: { status: 200, body: { version: 1, message: $('Plan Request').first().json.route === 'settings' ? 'Gespeichert.' : 'Abgleich gestartet. Das Ergebnis steht in ein paar Minuten hier.' } } }];", [2420, 600]),
       code('Describe', CORE + src('history-common.js') + src('brief-common.js') + src('agenda.js') + src('mail-ref.js') + src('page-describe.js'), [3080, 480]),
       # -1 gibt es nie: So läuft die Kette auch für einen Kontakt ohne Vorgänge.
       code('Deals To Delete', "return [-1, ...$('Plan Request').first().json.dealIds].map(dealId => ({ json: { dealId } }));", [1320, 240]),
       delete('Delete Entries', 'Entries', 'dealId', '={{ $json.dealId }}', [1540, 240]),
       code('Deals Again', "return $('Deals To Delete').all();", [1760, 240]),
       delete('Delete Deals', 'Deals', 'id', '={{ $json.dealId }}', [1980, 240]),
       code('Contact To Delete', "return [{ json: { contactId: $('Plan Request').first().json.contactId } }];", [2200, 240]),
       delete('Delete Contact', 'Contacts', 'id', '={{ $json.contactId }}', [2420, 240]),
       code('Deleted', "return [{ json: { status: 200, body: { version: 1, message: $('Plan Request').first().json.message } } }];", [2640, 240]),
       {'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': [3520, 0],
        'parameters': {'respondWith': 'json', 'responseBody': '={{ $json.body }}', 'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}}}]
for a, b in [('Webhook', 'Read Contacts'), ('Read Contacts', 'Read Deals'), ('Read Deals', 'Read Entries'), ('Read Entries', 'Read Mailboxes'), ('Read Mailboxes', 'Read MailRuns'), ('Read MailRuns', 'Read Settings'), ('Read Settings', 'Read Usage'), ('Read Usage', 'Plan Request'), ('Settings Row', 'Save Settings'), ('Save Settings', 'Start Briefs'), ('Start Briefs', 'Refresh Drafts'), ('Refresh Drafts', 'Settings Saved'), ('Settings Saved', 'Sync Now?'), ('Plan Request', 'Route'), ('Describe', 'Respond'), ('Mailbox Call', 'Manage Mailbox'), ('Manage Mailbox', 'Mailbox Answer'), ('Mailbox Answer', 'Sync Now?'), ('Start Sync', 'Sync Started'), ('Sync Started', 'Respond'), ('Deals To Delete', 'Delete Entries'),
             ('Delete Entries', 'Deals Again'), ('Deals Again', 'Delete Deals'), ('Delete Deals', 'Contact To Delete'), ('Contact To Delete', 'Delete Contact'), ('Delete Contact', 'Deleted'), ('Deleted', 'Respond')]: link(pc, a, b)
write_chain(pn, pc, 'Plan Request', 1320, """const p = $('Plan Request').first().json;
// Nach dem Anlegen direkt in die neue Akte.
const id = p.open === 'deal' ? $('Save Deal').first().json.id : p.open ? $('Save Contact').first().json.id : null;
return [{ json: { write: p.draft === true, dealId: p.deal?.id ?? 0, ...(p.ask ?? {}), status: 200, body: { version: 1, message: p.message, ...(id !== null ? { open: { page: { deal: 'deals', contact: 'contacts', company: 'companies' }[p.open], item: String(id) } } : {}) } } }];""")
# Neuer Schritt auf „Heute dran“: Der Entwurf entsteht gleich, die Seite zeigt ihn mit der Antwort. Scheitert er, bleibt die Änderung trotzdem gespeichert.
pn += [iff('Draft Now?', '={{ $json.write === true }}', [3520, 200]), call('Draft Deal', 'PLUGIN_WORKFLOW:Drafts', [3740, 200], onError='continueRegularOutput'), code('Drafted', """// Wer einen Beitrag einfügt, wartet auf den Entwurf: Fehlt er, eine Meldung statt einer leeren Seite; das Eingefügte bleibt stehen.
const p = $('Plan Request').first().json, r = $input.first()?.json ?? {}, on = String(r.dueDate ?? '').split('-').reverse().join('.');
// Nach „Erledigt“ oder einem Eintrag gleich sagen, wie es weitergeht.
if (!p.ask && r.nextStep) return $('Saved').all().map(x => ({ json: { ...x.json, body: { ...x.json.body, message: x.json.body.message + (r.dueDate > $now.toFormat('yyyy-MM-dd') ? ' Wieder dran am ' + on : ' Als Nächstes') + ': ' + r.nextStep.replace(/[.\\s]+$/, '') + '.' } } }));
return p.ask && !r.text ? [{ json: { status: 502, body: { version: 1, error: 'Gerade kein Entwurf möglich (Modell nicht erreichbar oder Tageslimit erreicht). Bitte später erneut versuchen.' } } }] : $('Saved').all();""", [3960, 200])]
link(pc, 'Saved', 'Draft Now?'); link(pc, 'Draft Now?', 'Draft Deal', 'Respond'); chain(pc, 'Draft Deal', 'Drafted', 'Respond')
link(pc, 'Route', 'Prepare Contact', 'Deals To Delete', 'Describe', 'Mailbox Call', 'Settings Row', 'Respond', 'Mail Call'); chain(pc, 'Mail Call', 'Show Mail', 'Mail Shown', 'Respond'); link(pc, 'Sync Now?', 'Start Sync', 'Respond')
pn.append(note("""## 📇 CRM - Seite
**Funktion:** Seiten des Plugins crm im Portal (`POST /webhook/ai-xforce/plugin/crm`, Header-Auth des Portals): Hauptmenü *CRM* mit *Heute dran*, *Unternehmen*, *Vorgänge*, *Offene Fragen*, *Kontakte* und der Akte je Eintrag; ohne `page` die Einrichtungsseite für Administratoren, dort auch die Postfächer des E-Mail-Abgleichs (*CRM - Postfach*, *CRM - E-Mail-Abgleich*).

**Rechte:** Das Portal prüft Person und Stufe und schickt sie als `viewer`. Lesen = ansehen (auch die Original-E-Mail zu einem Eintrag, geholt von *CRM - Original-E-Mail*), Bearbeiten = anlegen, ändern, antworten, Verwalten = zusätzlich endgültig löschen. *Describe* bietet nur Erlaubtes an, *Plan Request* prüft jede Schreibaktion erneut.

**Daten:** *plugin crm · Contacts*, *· Deals*, *· Entries*; auch direkt in n8n pflegbar (Datum als JJJJ-MM-TT). Ein Unternehmen sind alle Kontakte mit derselben Firma (`company`); eine Zeile ohne `name` trägt seine eigenen Angaben. Löschen: Verlauf → Vorgänge → Kontakt.

**Läufe** werden nicht gespeichert (Kundendaten).""", 380))
page_wf = {'name': '📇 CRM - Seite', 'description': 'Seiten des Plugins crm im Hauptmenü des Portals: Unternehmen, Vorgänge, offene Fragen und Kontakte ansehen und pflegen (Plugin-API).', 'nodes': pn, 'connections': pc, 'settings': {**SETTINGS, 'callerPolicy': 'none'}}

bundle = {'format': 1, 'id': 'crm', 'name': 'CRM', 'version': VERSION, 'pluginApi': 12,
  # Liest Ordnernamen, ältere E-Mails und Originale; n8n selbst kann das nicht. Neue Version nur nach Prüfung (README des Repositorys).
  'packages': [{'name': 'n8n-nodes-imap', 'version': '3.2.0'}],
  'description': 'Einfaches CRM im Hauptmenü: Heute dran mit fertigen Entwürfen für E-Mail und LinkedIn, Unternehmen mit Personen, Vorgängen, nächstem Schritt, gemeinsamem Verlauf und offenen Fragen zum Beantworten. Schritte lassen sich an KI-Mitarbeiter und Teams abgeben. Hält sich auf Wunsch aus E-Mail-Postfächern aktuell: sofort, stündlich oder nachts, auf Wunsch samt älteren E-Mails. Rechte je Benutzer; KI-Mitarbeiter arbeiten über das Werkzeug Crm mit.',
  'requires': ['WORKFLOW:Autonomy Gate', 'WORKFLOW:Model Text', 'TABLE:Personnel', 'CREDENTIAL:Portal Header Auth', 'CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL'],
  'access': {'internet': ['IMAP-Server der verbundenen Postfächer (nur lesend)'], 'coreData': ['Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)', 'Name und Recht des angemeldeten Benutzers (vom Portal)', 'n8n-API: Zugang und Lese-Workflow je Postfach anlegen', 'E-Mail-Adressen der KI-Mitarbeiter (gelten beim Abgleich als intern)'],
             'notes': ['Speichert Kontaktdaten und Kundenverlauf in eigenen Tabellen dieser Installation.', 'E-Mail-Abgleich nur mit verbundenem Postfach: Text möglicher Kunden-E-Mails geht an das Systemmodell Schnell (Kosten je Aufruf, Tageslimit einstellbar); danach wird er hier gelöscht.', 'Ältere E-Mails nur auf Wunsch (3 oder 12 Monate, einmalig): derselbe Weg, eigenes Kontingent von 1.000 Modellaufrufen am Tag.', 'Original-E-Mail zu einem Eintrag: Wer das CRM lesen darf, kann sie ansehen. Sie wird auf Klick aus dem Postfach geholt und nicht gespeichert.', 'Lage je Unternehmen (mit verbundenem Postfach an, sonst aus, umschaltbar): Vorgänge und Verlauf gehen nachts an das Systemmodell Schnell, ohne E-Mail-Adressen und Telefonnummern.', '„Heute dran“ (Voreinstellung wie die Lage, umschaltbar): Mit denselben Angaben setzt das Modell nach Neuigkeiten den nächsten Schritt und schreibt E-Mails vor; das Plugin verschickt nie etwas.', 'LinkedIn: kein Zugriff auf LinkedIn. Aus dem Postfach werden nur Benachrichtigungen zu Personen aus dem CRM eingetragen; eingefügte Beiträge gehen für den Entwurf an das Systemmodell Schnell.', 'Läufe werden nicht gespeichert.']},
  'menu': {'label': 'CRM', 'pages': [{'key': 'today', 'label': 'Heute dran'}, {'key': 'companies', 'label': 'Unternehmen'}, {'key': 'deals', 'label': 'Vorgänge'}, {'key': 'questions', 'label': 'Offene Fragen'}, {'key': 'contacts', 'label': 'Kontakte'}],
           'levels': {'reader': 'Unternehmen, Vorgänge, Fragen und Kontakte ansehen, auch die E-Mails hinter den Einträgen.', 'editor': 'Zusätzlich anlegen, ändern und Fragen beantworten.', 'manager': 'Zusätzlich Vorgänge und Kontakte endgültig löschen.'}},
  'tables': [{'key': k, 'columns': [{'name': c, 'type': t} for c, t in cols]} for k, cols in [('Contacts', CONTACTS + BRIEF), ('Deals', DEALS + DRAFT), ('Entries', ENTRIES + [('mailId', 'string')]), ('Mailboxes', MAILBOX + MAILBOX_STATE + HISTORY_STATE + [('lastMailAt', 'string')]), ('Mails', MAILS), ('MailRuns', RUNS + [('mode', 'string'), ('dailyCalls', 'number'), ('day', 'string'), ('brief', 'string'), ('drafts', 'string'), ('style', 'string')])]],
  'managed': {'table': 'Mailboxes', 'workflow': 'workflowId', 'credential': 'credentialId'},
  'workflows': [{'key': 'Tool', 'workflow': tool_wf}, {'key': 'Mailbox', 'workflow': mailbox_wf}, {'key': 'Mail Intake', 'workflow': intake_wf}, {'key': 'History', 'workflow': history_wf}, {'key': 'Mail Sync', 'workflow': sync_wf}, {'key': 'Briefs', 'workflow': brief_wf}, {'key': 'Drafts', 'workflow': draft_wf}, {'key': 'Mail View', 'workflow': view_wf}, {'key': 'Page', 'workflow': page_wf}],
  'tools': [tool], 'api': 'Page'}
json.dump(bundle, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tn), len(pn), 'Beschreibung', len(DESCRIPTION))
