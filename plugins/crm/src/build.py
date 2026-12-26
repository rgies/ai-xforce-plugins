"""Erzeugt plugins/crm/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
VERSION = '1.0.0'
src = lambda name: open(os.path.join(HERE, name), encoding='utf-8').read()
CORE = src('core.js')
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}

# Tabellen: Datumsfelder sind Text JJJJ-MM-TT (ein Tag ohne Uhrzeit und Zeitzone).
CONTACTS = [('name', 'string'), ('company', 'string'), ('role', 'string'), ('email', 'string'), ('phone', 'string'), ('note', 'string')]
DEALS = [('title', 'string'), ('contactId', 'number'), ('stage', 'string'), ('nextStep', 'string'), ('dueDate', 'string'), ('owner', 'string')]
ENTRIES = [('dealId', 'number'), ('kind', 'string'), ('text', 'string'), ('date', 'string'), ('author', 'string'), ('source', 'string'), ('answer', 'string'), ('answeredBy', 'string'), ('answeredAt', 'string')]

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def tid(key): return {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:' + key + '}}'}
def read(key, p): return {'name': 'Read ' + key, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                          'parameters': {'operation': 'get', 'dataTableId': tid(key), 'returnAll': True}}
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
def delete(name, key, column, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'parameters': {'operation': 'deleteRows', 'dataTableId': tid(key),
            'filters': {'conditions': [{'keyName': column, 'condition': 'eq', 'keyValue': expr}]}, 'options': {}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
def note(text, h): return {'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -h - 80], 'parameters': {'width': 900, 'height': h, 'content': text}}

def write_chain(nodes, c, plan, x, end):
    """Schreibt Kontakt → Vorgang → Verlauf; jede Stufe nur, wenn der Plan sie enthält. Seite und Werkzeug nutzen dieselbe Kette."""
    P = f"$('{plan}').first().json"
    nodes += [
        code('Prepare Contact', f"const p = {P};\nreturn [{{ json: p.contact ? {{ write: true, ...p.contact }} : {{ write: false }} }}];", [x, 0]),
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
    param('stage', 'Kontakt, Interesse, Angebot, Beauftragt, Geleistet, Abgerechnet, Bezahlt oder Beendet'),
    param('nextStep', 'Nächster Schritt in einem Satz'),
    param('dueDate', 'Termin des nächsten Schritts, JJJJ-MM-TT'),
    param('owner', 'Wer sich kümmert (Name)'),
    param('kind', 'Art des Eintrags für log: Telefonat, E-Mail, Termin, Notiz oder Frage'),
    param('text', 'Inhalt des Eintrags, der Frage oder der Antwort'),
    param('date', 'Tag des Ereignisses, JJJJ-MM-TT; leer = heute'),
    param('source', 'Beleg, z. B. „E-Mail vom 03.02.2027“'),
]
DESCRIPTION = """Führt Kontakte, Vorgänge, Verlauf und offene Fragen im CRM.

Vorgang = ein Thema mit einem Kontakt, mit Stufe, nächstem Schritt und Termin.
action:
- search: Vorgänge suchen; ohne query alle laufenden. Immer zuerst, um deal zu kennen.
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

# ---------------- Seiten ----------------
pn, pc = [], {}
pn += [{'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
        'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/crm', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}},
       read('Contacts', [220, 0]), read('Deals', [440, 0]), read('Entries', [660, 0]), code('Plan Request', CORE + src('page-plan.js'), [880, 0]), switch('Route', ['save', 'delete', 'describe', 'respond'], [1100, 0]),
       code('Describe', CORE + src('page-describe.js'), [3080, 480]),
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
for a, b in [('Webhook', 'Read Contacts'), ('Read Contacts', 'Read Deals'), ('Read Deals', 'Read Entries'), ('Read Entries', 'Plan Request'), ('Plan Request', 'Route'), ('Describe', 'Respond'), ('Deals To Delete', 'Delete Entries'),
             ('Delete Entries', 'Deals Again'), ('Deals Again', 'Delete Deals'), ('Delete Deals', 'Contact To Delete'), ('Contact To Delete', 'Delete Contact'), ('Delete Contact', 'Deleted'), ('Deleted', 'Respond')]: link(pc, a, b)
write_chain(pn, pc, 'Plan Request', 1320, """const p = $('Plan Request').first().json;
// Nach dem Anlegen direkt in die neue Akte.
const id = p.open === 'deal' ? $('Save Deal').first().json.id : p.open === 'contact' ? $('Save Contact').first().json.id : null;
return [{ json: { status: 200, body: { version: 1, message: p.message, ...(id !== null ? { open: { item: String(id) } } : {}) } } }];""")
link(pc, 'Saved', 'Respond')
link(pc, 'Route', 'Prepare Contact', 'Deals To Delete', 'Describe', 'Respond')
pn.append(note("""## 📇 CRM - Seite
**Funktion:** Seiten des Plugins crm im Portal (`POST /webhook/ai-xforce/plugin/crm`, Header-Auth des Portals): Hauptmenü *CRM* mit *Vorgänge*, *Offene Fragen*, *Kontakte* und der Akte je Eintrag; ohne `page` die Einrichtungsseite.

**Rechte:** Das Portal prüft Person und Stufe und schickt sie als `viewer`. Lesen = ansehen, Bearbeiten = anlegen, ändern, antworten, Verwalten = zusätzlich endgültig löschen. *Describe* bietet nur Erlaubtes an, *Plan Request* prüft jede Schreibaktion erneut.

**Daten:** *plugin crm · Contacts*, *· Deals*, *· Entries*; auch direkt in n8n pflegbar (Datum als JJJJ-MM-TT). Löschen: Verlauf → Vorgänge → Kontakt.

**Läufe** werden nicht gespeichert (Kundendaten).""", 380))
page_wf = {'name': '📇 CRM - Seite', 'description': 'Seiten des Plugins crm im Hauptmenü des Portals: Vorgänge, offene Fragen und Kontakte ansehen und pflegen (Plugin-API).', 'nodes': pn, 'connections': pc, 'settings': {**SETTINGS, 'callerPolicy': 'none'}}

bundle = {'format': 1, 'id': 'crm', 'name': 'CRM', 'version': VERSION, 'pluginApi': 7,
  'description': 'Einfaches CRM im Hauptmenü: Kontakte, Vorgänge mit Stufe und nächstem Schritt, Verlauf und offene Fragen zum Beantworten. Rechte je Benutzer; KI-Mitarbeiter arbeiten über das Werkzeug Crm mit.',
  'requires': ['WORKFLOW:Autonomy Gate', 'CREDENTIAL:Portal Header Auth'],
  'access': {'internet': [], 'coreData': ['Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)', 'Name und Recht des angemeldeten Benutzers (vom Portal)'],
             'notes': ['Speichert Kontaktdaten und Kundenverlauf in eigenen Tabellen dieser Installation.', 'Kein Sprachmodell und keine Kosten; Läufe werden nicht gespeichert.']},
  'menu': {'label': 'CRM', 'pages': [{'key': 'deals', 'label': 'Vorgänge'}, {'key': 'questions', 'label': 'Offene Fragen'}, {'key': 'contacts', 'label': 'Kontakte'}],
           'levels': {'reader': 'Vorgänge, Fragen und Kontakte ansehen.', 'editor': 'Zusätzlich anlegen, ändern und Fragen beantworten.', 'manager': 'Zusätzlich Vorgänge und Kontakte endgültig löschen.'}},
  'tables': [{'key': k, 'columns': [{'name': c, 'type': t} for c, t in cols]} for k, cols in [('Contacts', CONTACTS), ('Deals', DEALS), ('Entries', ENTRIES)]],
  'workflows': [{'key': 'Tool', 'workflow': tool_wf}, {'key': 'Page', 'workflow': page_wf}],
  'tools': [tool], 'api': 'Page'}
json.dump(bundle, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tn), len(pn), 'Beschreibung', len(DESCRIPTION))
