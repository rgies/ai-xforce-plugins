"""Erzeugt plugins/ics-calendar/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
VERSION = '1.1.0'
MAX_CALENDARS = 10  # je KI-Mitarbeiter
ICS = open(os.path.join(HERE, 'ics.js')).read()
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def table(name, ref, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                                  'parameters': {'operation': 'get', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'returnAll': True}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def fetch(name, p):
    # Kalenderdatei laden: nur die geprüfte HTTPS-Adresse, keine Weiterleitungen (sonst könnte eine Adresse auf interne Dienste umlenken), Antwort als Text, nie als Fehler.
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput',
            'parameters': {'method': 'GET', 'url': '={{ $json.url }}', 'sendHeaders': True, 'headerParameters': {'parameters': [{'name': 'Accept', 'value': 'text/calendar, text/plain;q=0.5'}]},
                           'options': {'timeout': 20000, 'redirect': {'redirect': {'followRedirects': False}}, 'response': {'response': {'fullResponse': True, 'neverError': True, 'responseFormat': 'text'}}}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}

# Prüfung einer Kalenderadresse (Seite und Werkzeug): nur HTTPS (webcal:// wird https://), öffentlicher Hostname, Port 443, keine Zugangsdaten in der Adresse.
URL_CHECK = r"""
const icsUrl = v => {
  const u = String(v ?? '').trim().replace(/^webcals?:\/\//i, 'https://');
  const m = u.length <= 2000 && u.match(/^https:\/\/([A-Za-z0-9.-]+)(?::(443))?(\/[^\s]*)?$/);
  if (!m) return null;
  const host = m[1].toLowerCase();
  if (!host.includes('.') || /^[\d.]+$/.test(host) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa)$/.test(host)) return null;
  return { url: 'https://' + host + (m[3] ?? '/'), host };
};
"""

# ---------------- Werkzeug-Workflow ----------------
plan_tool = URL_CHECK + r"""
// Ics_Calendar: benannte ICS-Kalender des aufrufenden KI-Mitarbeiters (Plugin-Tabelle Links); Aufrufer und Herkunft liefert das Autonomy Gate in xforce.
const i = $('Start').first().json, x = i.xforce;
const out = (error) => [{ json: { ok: false, error } }];
if (!x || typeof x !== 'object' || x.version !== 1 || !Number.isSafeInteger(x.memberId)) return out('Kein gültiger Laufkontext.');
const mine = $('Read Links').all().map(r => r.json).filter(l => l && Number(l.memberId) === x.memberId && l.name && l.url)
  .sort((a, b) => String(a.name).localeCompare(String(b.name))).slice(0, """ + str(MAX_CALENDARS) + r""");
if (!mine.length) return out('Mir ist kein ICS-Kalender zugeordnet.');
const wanted = typeof i.calendar === 'string' ? i.calendar.trim() : '';
let targets = mine;
if (wanted) { const hit = mine.find(l => String(l.name).toLowerCase() === wanted.toLowerCase()); if (!hit) return out('Der ICS-Kalender „' + wanted.slice(0, 40) + '“ ist mir nicht zugeordnet. Verfügbar: ' + mine.map(l => l.name).join(', ') + '.'); targets = [hit]; }
const iso = v => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null;
const from = iso(i.from) ?? new Date().toISOString(), to = iso(i.to) ?? new Date(Date.parse(from) + 7 * 864e5).toISOString();
const span = Date.parse(to) - Date.parse(from);
if (!(span > 0) || span > 31 * 864e5) return out('Zeitraum ungültig (höchstens 31 Tage).');
const checked = targets.map(l => ({ l, u: icsUrl(l.url) })), invalid = checked.filter(v => !v.u).map(v => v.l.name);
if (!checked.some(v => v.u)) return out('Die Adresse von ' + invalid.map(n => '„' + n + '“').join(', ') + ' ist ungültig; bitte neu zuordnen.');
return checked.filter(v => v.u).map(({ l, u }) => ({ json: { ok: true, calendar: l.name, url: u.url, timeZone: l.timeZone || 'Europe/Berlin', from, to, external: x.external === true, invalid } }));
"""
format_tool = ICS + r"""
// Antworten in der Reihenfolge der Anfragen; ein nicht lesbarer Kalender verhindert die übrigen nicht. Nie die Adresse ausgeben.
const calls = $('Plan Call').all().map(x => x.json).filter(c => c.ok), res = $input.all().map(x => x.json);
const c0 = calls[0];
const per = [...(c0?.invalid ?? []).map(n => ({ c: { calendar: n }, error: 'Adresse ungültig, bitte neu zuordnen' })), ...calls.map((c, k) => {
  const r = res[k] ?? {}, s = r.statusCode, text = String(r.data ?? r.body ?? '');
  if (s >= 300 && s < 400) return { c, error: 'leitet weiter; bitte die endgültige Adresse eintragen' };
  if (s === 401 || s === 403 || s === 404) return { c, error: 'nicht abrufbar (Adresse prüfen)' };
  if (!(s >= 200 && s < 300)) return { c, error: 'antwortet gerade nicht, bitte später erneut versuchen' };
  if (text.length > 5e6 || !/BEGIN:VCALENDAR/i.test(text)) return { c, error: text.length > 5e6 ? 'Kalenderdatei zu groß' : 'keine Kalenderdatei (ICS)' };
  try { return { c, ...icsEvents(text, c.from, c.to, c.timeZone) }; } catch { return { c, error: 'Kalenderdatei nicht lesbar' }; }
})];
if (!per.length) return [{ json: { ok: false, error: 'Kein ICS-Kalender abrufbar.' } }];
if (per.every(x => x.error)) return [{ json: { ok: false, error: per.map(x => 'ICS-Kalender „' + x.c.calendar + '“: ' + x.error).join('; ') + '.' } }];
if (c0.external) {
  // Läufe aus E-Mails ohne internen Absender: nur belegte Zeiten, zusammengeführt und ohne Kalendernamen.
  const busy = per.flatMap(x => (x.events ?? []).filter(e => !e.free).map(e => ({ start: e.start, end: e.end }))).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return [{ json: { ok: true, visibility: 'busy', from: c0.from, to: c0.to, busy, ...(per.some(x => x.error) ? { incomplete: true } : {}) } }];
}
return [{ json: { ok: true, visibility: 'details', readOnly: true, from: c0.from, to: c0.to, calendars: per.map(x => x.error ? { calendar: x.c.calendar, error: x.error }
  : { calendar: x.c.calendar, timeZone: x.tz, events: x.events, ...(x.truncated ? { truncated: true } : {}) }) } }];
"""
tool_nodes, tc = [], {}
tool_nodes.append({'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0],
    'parameters': {'workflowInputs': {'values': [{'name': n} for n in ['calendar', 'from', 'to', 'mcpContextHeader']] + [{'name': 'xforce', 'type': 'object'}]}}})
tool_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [220, 0]))
tool_nodes.append(code('Plan Call', plan_tool, [440, 0]))
tool_nodes.append(iff('Fetch?', '={{ $json.ok === true }}', [660, 0]))
tool_nodes.append(fetch('Fetch ICS', [880, -100]))
tool_nodes.append(code('Format Result', format_tool, [1100, -100]))
tool_nodes.append(code('Refused', "return [{ json: { ok: false, error: $json.error } }];", [880, 120]))
for a, b in [('Start', 'Read Links'), ('Read Links', 'Plan Call'), ('Plan Call', 'Fetch?'), ('Fetch ICS', 'Format Result')]: link(tc, a, b)
link(tc, 'Fetch?', 'Fetch ICS', 'Refused')
tool_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -420], 'parameters': {'width': 820, 'height': 320, 'content':
  "## 📆 ICS Calendar\n**Funktion:** Ziel des Werkzeugs `Ics_Calendar` (Plugin ics-calendar), Aufruf nur über das Autonomy Gate, Wirkung Lesen.\n\n**Kalender:** die dem aufrufenden KI-Mitarbeiter zugeordneten ICS-Adressen (Tabelle *plugin ics-calendar · Links*, höchstens 10, mit Namen). Ohne `calendar` werden alle parallel geladen und ausgewertet (Serien, Ausnahmen, Zeitzonen).\n\n**Sichtbarkeit:** Läufe aus E-Mails ohne internen Absender sehen nur belegte Zeiten ohne Kalendernamen; sonst Titel, Ort und Zeit. Beschreibung und Teilnehmer nie. Adressen werden nie ausgegeben; Läufe werden nicht gespeichert, weil sie die Adresse tragen.\n\n**Abruf:** nur HTTPS, öffentlicher Hostname, keine Weiterleitungen."}})
tool_wf = {'name': '📆 ICS Calendar', 'description': 'Liest die zugeordneten ICS-Kalender (Webcal-Adressen) eines KI-Mitarbeiters (Plugin ics-calendar).', 'nodes': tool_nodes, 'connections': tc,
           'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'saveManualExecutions': False, 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- Plugin-Seite ----------------
plan_api = URL_CHECK + r"""
// Plugin-Seite: describe, link-set, link-edit, link-test, link-remove. Aufruf nur über die Portal-Fassade (Header-Auth); Läufe werden nicht gespeichert.
const b = $('Webhook').first().json.body ?? {};
const links = $('Read Links').all().map(x => x.json).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
if (!b || typeof b !== 'object' || !['describe', 'link-set', 'link-edit', 'link-test', 'link-remove'].includes(b.action)) return err(400, 'Ungültige Aktion.');
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const values = b.values && typeof b.values === 'object' ? b.values : {};
const same = (l, m, n) => Number(l.memberId) === m && String(l.name ?? '').toLowerCase() === n.toLowerCase();
const edited = b.action === 'link-edit';
let memberId, name, u, timeZone, rowId = null, newUrl = false;
if (b.action !== 'link-set') {
  const row = links.find(l => String(l.id) === String(b.rowId));
  if (!row) return err(404, 'Zuordnung nicht gefunden.');
  if (b.action === 'link-remove') return [{ json: { route: 'remove', rowId: row.id } }];
  rowId = row.id; memberId = Number(row.memberId); name = String(row.name ?? ''); timeZone = row.timeZone || 'Europe/Berlin';
  // Beim Bearbeiten bleibt die gespeicherte Adresse, solange keine neue eingetragen ist.
  newUrl = edited && String(values.url ?? '').trim() !== ''; u = icsUrl(newUrl ? values.url : row.url);
  if (!u && !newUrl) return err(409, edited ? 'Gespeicherte Adresse ungültig; bitte die ICS-Adresse neu eintragen.' : 'Gespeicherte Adresse ungültig; bitte über „Bearbeiten“ neu eintragen.');
}
if (b.action === 'link-set' || edited) {
  if (!edited) { memberId = Number(values.memberId); u = icsUrl(values.url); }
  name = String(values.name ?? '').trim().replace(/\s+/g, ' ');
  timeZone = String(values.timeZone ?? 'Europe/Berlin');
  if (!edited && !people.some(p => Number(p.memberId) === memberId && String(p.workflowId ?? '').length)) return err(400, 'KI-Mitarbeiter unbekannt.');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(name)) return err(400, 'Name ungültig: bis 40 Zeichen, z. B. „Privat“.');
  if (!u) return err(400, 'Adresse ungültig: nur https:// oder webcal:// mit öffentlichem Hostnamen.');
  try { new Intl.DateTimeFormat('en-US', { timeZone }); } catch { return err(400, 'Zeitzone ungültig.'); }
  const own = links.filter(l => Number(l.memberId) === memberId && l.id !== rowId);
  if (edited && own.some(l => same(l, memberId, name))) return err(409, 'Der KI-Mitarbeiter hat schon einen Kalender mit dem Namen „' + name + '“.');
  if (!edited && !own.some(l => same(l, memberId, name)) && own.length >= """ + str(MAX_CALENDARS) + r""") return err(409, 'Höchstens """ + str(MAX_CALENDARS) + r""" ICS-Kalender je KI-Mitarbeiter.');
}
return [{ json: { route: 'test', rowId, edited, newUrl, memberId, name, url: u.url, host: u.host, timeZone } }];
"""
test_result = ICS + r"""
const t = $('Plan Request').first().json, r = $input.first().json, s = r.statusCode, text = String(r.data ?? r.body ?? '');
let message, status = 'error', count = 0;
if (s >= 300 && s < 400) message = 'Adresse leitet weiter – bitte die endgültige Adresse eintragen';
else if (s === 401 || s === 403 || s === 404) message = 'Nicht abrufbar (HTTP ' + s + ') – Adresse prüfen';
else if (!(s >= 200 && s < 300)) message = s ? 'Nicht erreichbar (HTTP ' + s + ')' : 'Nicht erreichbar';
else if (text.length > 5e6) message = 'Kalenderdatei zu groß (über 5 MB)';
else if (!/BEGIN:VCALENDAR/i.test(text)) message = 'Keine Kalenderdatei (ICS)';
else { try { count = icsParse(text).events.length; status = 'ok'; message = count + ' Termine gefunden'; } catch { message = 'Kalenderdatei nicht lesbar'; } }
// Bearbeiten und Testen kennen ihre Zeile; Zuordnen ersetzt eine mit demselben Namen.
const existing = $('Read Links').all().map(x => x.json).find(l => l && (t.rowId != null ? l.id === t.rowId : Number(l.memberId) === t.memberId && String(l.name ?? '').toLowerCase() === t.name.toLowerCase()));
const row = { memberId: t.memberId, name: t.name, url: t.url, host: t.host, timeZone: t.timeZone, status, checkedAt: new Date().toISOString(), message };
// Eine neue Adresse ersetzt die gespeicherte nur, wenn sie lesbar ist: Die alte wird nie angezeigt und wäre sonst verloren.
const rejected = t.newUrl && status !== 'ok' && existing ? message : null;
if (rejected) for (const k of ['url', 'host', 'status', 'checkedAt', 'message']) row[k] = existing[k] ?? null;
return [{ json: { rowId: existing?.id ?? null, rejected, row } }];
"""
describe = r"""
// Seite aus drei Bausteinen; die Adressen selbst werden nie angezeigt (nur der Hostname).
const links = ($('Read Links After').isExecuted ? $('Read Links After') : $('Read Links')).all().map(x => x.json).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const agents = people.filter(p => { try { return JSON.parse(p.profile || '{}').employeeType !== 'Human'; } catch { return true; } }).filter(p => String(p.workflowId ?? '').length);
const name = id => people.find(p => Number(p.memberId) === Number(id))?.name ?? 'Mitarbeiter ' + id;
const when = v => v ? new Date(v).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }) : '–';
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/ics-calendar/README.md';
const ok = links.filter(l => l.status === 'ok').length;
const zoneField = { name: 'timeZone', label: 'Zeitzone für Termine ohne Zeitzone', type: 'select', required: true,
  options: ['Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/London', 'UTC', 'America/New_York'].map(z => ({ value: z, label: z })) };
const sections = [
  { type: 'status', id: 'overview', title: 'ICS-Kalender', text: 'Liest abonnierte Kalender über ihre private ICS- bzw. Webcal-Adresse, nur lesend. Die Adresse ist wie ein Passwort: Sie wird nur in n8n gespeichert und nie angezeigt.',
    links: [{ label: 'Anleitung', url: DOC }],
    items: [{ label: 'Zuordnungen', value: String(links.length) }, { label: 'Abrufbar', value: links.length ? ok + ' von ' + links.length : '–', tone: !links.length ? 'neutral' : ok === links.length ? 'ok' : 'warn' }] },
  { type: 'form', id: 'link', title: 'Kalender zuordnen',
    text: '1. Die private Adresse des Kalenders kopieren: Google Kalender → Einstellungen → Kalender → „Privatadresse im iCal-Format“; Apple iCloud → Kalender teilen → „Öffentlicher Kalender“; Outlook → Kalender veröffentlichen → ICS-Link.\n2. Hier KI-Mitarbeiter, einen kurzen Namen (z. B. „Privat“) und die Adresse eintragen. Der Name muss sich von den Namen anderer Kalender-Werkzeuge unterscheiden.\nBis zu """ + str(MAX_CALENDARS) + r""" Kalender je KI-Mitarbeiter; gleicher Name ersetzt die Zuordnung (Adresse neu eintragen).',
    fields: [{ name: 'memberId', label: 'KI-Mitarbeiter', type: 'select', required: true, options: agents.map(p => ({ value: String(p.memberId), label: p.name })), ...(agents.length === 1 ? { default: String(agents[0].memberId) } : {}) },
             { name: 'name', label: 'Name', type: 'text', placeholder: 'Privat', required: true },
             { name: 'url', label: 'ICS-Adresse', type: 'secret', placeholder: 'webcal://… oder https://…', required: true, help: 'Wird nur an n8n übertragen und nie wieder angezeigt.' },
             { ...zoneField, default: 'Europe/Berlin' }],
    submit: { label: 'Zuordnen und testen', action: 'link-set' } },
  { type: 'rows', id: 'links', title: 'ICS-Kalender der KI-Mitarbeiter',
    text: 'In der Personalakte des KI-Mitarbeiters unter Fähigkeiten „Ics Calendar“ freigeben. Lesen braucht keine Freigabe.',
    columns: [{ key: 'agent', label: 'KI-Mitarbeiter' }, { key: 'name', label: 'Name' }, { key: 'host', label: 'Quelle' }, { key: 'checked', label: 'Geprüft' }],
    rows: links.sort((a, b) => name(a.memberId).localeCompare(name(b.memberId)) || String(a.name ?? '').localeCompare(String(b.name ?? ''))).map(l => ({ id: String(l.id),
      cells: { agent: name(l.memberId), name: l.name || '–', host: l.host || '–', checked: when(l.checkedAt) }, tone: l.status === 'ok' ? 'ok' : 'error', status: l.message || '–',
      values: { name: String(l.name ?? ''), timeZone: l.timeZone || 'Europe/Berlin' } })),
    // Ein Formular für alle Zeilen (Portal ab 2026-12-29); ein älteres Portal zeigt den Knopf nicht. Die Adresse geht nie an das Portal.
    edit: { label: 'Bearbeiten', submit: { label: 'Speichern und testen', action: 'link-edit' },
      fields: [{ name: 'name', label: 'Name', type: 'text', required: true, help: 'Unter diesem Namen spricht der KI-Mitarbeiter den Kalender an.' },
               { name: 'url', label: 'Neue ICS-Adresse', type: 'secret', placeholder: 'webcal://… oder https://…', help: 'Leer lassen, um die gespeicherte Adresse zu behalten.' }, zoneField] },
    actions: [{ label: 'Testen', action: 'link-test' }, { label: 'Entfernen', action: 'link-remove', danger: true }] },
];
const status = !links.length ? { label: 'Einrichtung offen', tone: 'warn' } : ok === links.length ? { label: 'Bereit', tone: 'ok' } : { label: 'Prüfen', tone: 'warn' };
const msg = $('Action Message').isExecuted ? $('Action Message').first().json.message : undefined;
return [{ json: { status: 200, body: { version: 1, title: 'ICS-Kalender', status, sections, ...(msg ? { message: msg } : {}) } } }];
"""
cols = [('memberId', 'number'), ('name', 'string'), ('url', 'string'), ('host', 'string'), ('timeZone', 'string'), ('status', 'string'), ('checkedAt', 'dateTime'), ('message', 'string')]
def link_cols(): return {'mappingMode': 'defineBelow', 'value': {c: "={{ $('Test Result').first().json.row." + c + " }}" for c, _ in cols}, 'matchingColumns': [],
    'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in cols]}
api_nodes, ac = [], {}
api_nodes.append({'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
    'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/ics-calendar', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}})
api_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [220, 0]))
api_nodes.append(table('Read Personnel', '{{TABLE:Personnel}}', [440, 0]))
api_nodes.append(code('Plan Request', plan_api, [660, 0]))
api_nodes.append({'name': 'Route', 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': [880, 0], 'parameters': {'rules': {'values': [
    {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
     'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in ['describe', 'test', 'remove', 'respond']]}, 'options': {}}})
api_nodes.append(fetch('Fetch ICS', [1100, 0]))
api_nodes.append(code('Test Result', test_result, [1320, 0]))
api_nodes.append(iff('Existing Link?', '={{ $json.rowId !== null }}', [1540, 0]))
api_nodes.append({'name': 'Update Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1760, -80],
    'parameters': {'operation': 'update', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Test Result').first().json.rowId }}"}]}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Insert Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1760, 80],
    'parameters': {'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Remove Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1100, 300], 'alwaysOutputData': True,
    'parameters': {'operation': 'deleteRows', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Plan Request').first().json.rowId }}"}]}}})
api_nodes.append(code('Action Message', """const p = $('Plan Request').first().json;
if (p.route === 'remove') return [{ json: { message: 'Zuordnung entfernt.' } }];
const t = $('Test Result').first().json;
return [{ json: { message: t.rejected ? 'Neue Adresse nicht übernommen: ' + t.rejected + '. Die bisherige Adresse bleibt, Name und Zeitzone sind gespeichert.' : (p.edited ? 'Gespeichert. ' : '') + 'Geprüft: ' + t.row.message + '.' } }];""", [1980, 0]))
api_nodes.append(table('Read Links After', '{{PLUGIN_TABLE:Links}}', [2200, 0]))
api_nodes.append(code('Describe', describe, [2420, 0]))
api_nodes.append({'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': [2640, 0],
    'parameters': {'respondWith': 'json', 'responseBody': '={{ $json.body }}', 'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}}})
for a, b in [('Webhook', 'Read Links'), ('Read Links', 'Read Personnel'), ('Read Personnel', 'Plan Request'), ('Fetch ICS', 'Test Result'), ('Test Result', 'Existing Link?'),
             ('Update Link', 'Action Message'), ('Insert Link', 'Action Message'), ('Remove Link', 'Action Message'), ('Action Message', 'Read Links After'), ('Read Links After', 'Describe'), ('Describe', 'Respond')]: link(ac, a, b)
link(ac, 'Plan Request', 'Route')
link(ac, 'Route', 'Describe', 'Fetch ICS', 'Remove Link', 'Respond')
link(ac, 'Existing Link?', 'Update Link', 'Insert Link')
api_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -480], 'parameters': {'width': 820, 'height': 340, 'content':
  "## 📆 ICS Calendar - Seite\n**Funktion:** Seite des Plugins ics-calendar im Portal (`POST /webhook/ai-xforce/plugin/ics-calendar`, Header-Auth des Portals): `describe`, `link-set`, `link-edit`, `link-test`, `link-remove`.\n\n**Zuordnung:** KI-Mitarbeiter (memberId) + Name → ICS-Adresse in *plugin ics-calendar · Links*, höchstens 10 je KI-Mitarbeiter. Test: Datei laden (nur HTTPS, keine Weiterleitungen), Termine zählen.\n\n**Ändern:** `link-edit` ändert Name, Zeitzone und auf Wunsch die Adresse der gewählten Zeile (`rowId`), der KI-Mitarbeiter bleibt. Eine neue Adresse wird nur übernommen, wenn sie lesbar ist.\n\n**Geheimnis:** Die Adresse steht nur in der Tabelle, nie in Antworten; Läufe werden nicht gespeichert.\n\n**Ohne Portal:** Zeilen der Tabelle bearbeiten."}})
api_wf = {'name': '📆 ICS Calendar - Seite', 'description': 'Seite des Plugins ics-calendar: ICS-Kalender den KI-Mitarbeitern zuordnen (Plugin-API).', 'nodes': api_nodes, 'connections': ac,
          'settings': {'executionOrder': 'v1', 'saveManualExecutions': False, 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'callerPolicy': 'none'}}

# ---------------- Werkzeug (deklarativ) ----------------
def param(name, desc): return {'name': name, 'type': 'string', 'description': desc, 'default': ''}
ics_tool = {'name': 'Ics_Calendar', 'workflow': 'Calendar', 'effect': 'read',
  'description': 'Liest Termine aus abonnierten Kalendern (ICS/Webcal).\n\nNur lesen: Termine bzw. belegte Zeiten eines Zeitraums (höchstens 31 Tage, ohne from/to die nächsten 7 Tage); ohne calendar alle zugeordneten. calendar = Name eines zugeordneten Kalenders; ein unbekannter Name liefert die verfügbaren. Zeiten als ISO 8601 mit Uhrzeit. Eintragen, Ändern und Löschen sind hier nicht möglich. Bei Fragen zur Verfügbarkeit alle verfügbaren Kalender-Werkzeuge prüfen. Beschreibung und Teilnehmer werden nie geliefert.',
  'params': [param('calendar', 'Name des Kalenders; leer = alle zugeordneten'), param('from', 'Beginn des Zeitraums, ISO 8601 mit Uhrzeit, z. B. 2026-12-18T08:00:00+01:00; leer = jetzt'),
             param('to', 'Ende des Zeitraums; leer = 7 Tage nach Beginn')]}

bundle = {'format': 1, 'id': 'ics-calendar', 'name': 'ICS-Kalender', 'version': VERSION, 'pluginApi': 2,
  'description': 'Abonnierte Kalender (Google, Apple, Outlook u. a.) über ihre private ICS- bzw. Webcal-Adresse lesen. Werkzeug Ics Calendar, nur lesend; je KI-Mitarbeiter mehrere benannte Kalender.',
  'requires': ['WORKFLOW:Autonomy Gate', 'TABLE:Personnel', 'CREDENTIAL:Portal Header Auth'],
  'access': {'internet': ['die eingetragenen Kalender-Adressen (nur HTTPS, öffentliche Hostnamen)'], 'coreData': ['Personalakten (Name, Workflow) zur Zuordnung', 'Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)'],
             'notes': ['Speichert die privaten Kalender-Adressen in einer eigenen Tabelle; sie werden nie angezeigt und Läufe nicht gespeichert.']},
  'tables': [{'key': 'Links', 'columns': [{'name': c, 'type': {'dateTime': 'date'}.get(t, t)} for c, t in cols]}],
  'workflows': [{'key': 'Calendar', 'workflow': tool_wf}, {'key': 'Page', 'workflow': api_wf}],
  'tools': [ics_tool], 'api': 'Page'}
json.dump(bundle, open(OUT, 'w'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tool_nodes), len(api_nodes))
