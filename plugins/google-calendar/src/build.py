"""Erzeugt plugins/google-calendar/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin.json')
VERSION = '1.0.2'
PG = {'postgres': {'id': '{{CREDENTIAL:Portal PostgreSQL}}', 'name': 'Postgres account'}}
SA = {'googleApi': {'id': '{{PLUGIN_CREDENTIAL:Service Account}}', 'name': 'Google Calendar Service Account'}}
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def table(name, ref, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                                  'parameters': {'operation': 'get', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'returnAll': True}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def google(name, p, post=False):
    # Google Calendar API mit dem Dienstkonto; URL (und bei POST der Körper) kommen aus dem Item, Antworten nie als Fehler.
    # sendBody ist fest: n8n wertet dort keinen Ausdruck aus (sonst geht ein POST ohne Inhalt hinaus).
    prm = {'method': 'POST' if post else 'GET', 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'googleApi',
           'options': {'timeout': 20000, 'response': {'response': {'fullResponse': True, 'neverError': True}}}}
    if post: prm.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body) }}'})
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': SA, 'parameters': prm}
def n8napi(name, p):
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': N8N,
            'parameters': {'method': '={{ $json.method }}', 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'n8nApi',
                           'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body ?? {}) }}',
                           'options': {'timeout': 20000, 'response': {'response': {'fullResponse': True, 'neverError': True}}}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
def pg(name, query, params, p):
    return {'name': name, 'type': 'n8n-nodes-base.postgres', 'typeVersion': 2.6, 'position': p, 'alwaysOutputData': True, 'executeOnce': True, 'credentials': PG,
            'parameters': {'operation': 'executeQuery', 'query': query, 'options': {'queryReplacement': params}}}
API = 'https://www.googleapis.com/calendar/v3'

# ---------------- Werkzeug-Workflow ----------------
plan_tool = r"""
// Google_Calendar_Read / _Write: Kalender des aufrufenden KI-Mitarbeiters (Zuordnung in der Plugin-Tabelle).
const i = $('Start').first().json, ctx = $('Resolve MCP Context').first().json.context;
const out = (error) => [{ json: { ok: false, error } }];
if (!ctx || typeof ctx !== 'object') return out('Kein gültiger Laufkontext.');
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const me = people.find(p => p.workflowId === ctx.callerWorkflowId && p.name === ctx.agentName) ?? people.find(p => p.workflowId === ctx.callerWorkflowId);
if (!me) return out('KI-Mitarbeiter nicht eindeutig.');
const memberId = Number(me.memberId);
const link = $('Read Links').all().map(x => x.json).find(l => Number(l.memberId) === memberId && l.calendarId);
if (!link) return out('Mir ist kein Kalender zugeordnet.');
const op = i.op === 'write' ? 'write' : i.op === 'read' ? 'read' : null;
if (!op) return out('Unbekannte Aktion.');
const senderMatch = typeof ctx.sessionId === 'string' ? ctx.sessionId.match(/_dialog_email_(.+)$/) : null;
return [{ json: { ok: true, op, memberId, agentName: ctx.agentName, channel: ctx.sourceChannel ?? '', sender: senderMatch ? senderMatch[1].toLowerCase() : '', link } }];
"""
prepare_tool = r"""
const p = $('Plan Call').first().json, i = $('Start').first().json;
if (!p.ok) return [{ json: p }];
const receipt = $('Read Receipt').all().map(x => x.json).find(r => r && r.sender_class);
// Extern nur bei E-Mail-Läufen ohne internen Absender; alle anderen Kanäle gelten als intern.
const external = p.channel === 'Email' && receipt?.sender_class !== 'internal';
const cal = encodeURIComponent(p.link.calendarId), tz = p.link.timeZone || 'Europe/Berlin';
const iso = v => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null;
const fail = error => [{ json: { ok: false, error } }];
if (p.op === 'read') {
  const from = iso(i.from) ?? new Date().toISOString(), to = iso(i.to) ?? new Date(Date.parse(from) + 7 * 864e5).toISOString();
  const span = Date.parse(to) - Date.parse(from);
  if (!(span > 0) || span > 31 * 864e5) return fail('Zeitraum ungültig (höchstens 31 Tage).');
  const q = 'timeMin=' + encodeURIComponent(new Date(from).toISOString()) + '&timeMax=' + encodeURIComponent(new Date(to).toISOString()) + '&singleEvents=true&orderBy=startTime&maxResults=250&fields=timeZone,items(summary,location,start,end,transparency,status)';
  return [{ json: { ok: true, op: 'read', external, from, to, method: 'GET', url: '""" + API + r"""/calendars/' + cal + '/events?' + q } }];
}
// Läufe aus externen E-Mails: das Autonomy Gate verlangt dort immer eine Freigabe.
if (p.link.access !== 'write') return fail('Ich darf den zugeordneten Kalender nur lesen, nicht eintragen.');
const title = typeof i.title === 'string' ? i.title.trim() : '';
const start = iso(i.start), end = iso(i.end);
if (!title || title.length > 200) return fail('Titel fehlt oder ist zu lang.');
if (!start || !end || Date.parse(end) <= Date.parse(start) || Date.parse(end) - Date.parse(start) > 7 * 864e5) return fail('Beginn und Ende als Datum mit Uhrzeit angeben; Ende nach Beginn, höchstens 7 Tage.');
const withZone = v => /([zZ]|[+-]\d{2}:\d{2})$/.test(v) ? { dateTime: v } : { dateTime: v, timeZone: tz };
const text = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const body = { summary: title, location: text(i.location, 200) || undefined, description: text(i.note, 2000) || undefined, start: withZone(start), end: withZone(end),
  extendedProperties: { private: { aiXforce: '1', agent: String(p.agentName ?? '').slice(0, 60) } } };
return [{ json: { ok: true, op: 'write', method: 'POST', url: '""" + API + r"""/calendars/' + cal + '/events?sendUpdates=none', body } }];
"""
format_tool = r"""
const c = $('Prepare Call').first().json, r = $input.first().json;
const status = r.statusCode, b = r.body ?? {};
if (status === 404) return [{ json: { ok: false, error: 'Der zugeordnete Kalender ist für AI-XForce nicht freigegeben.' } }];
if (status === 401 || status === 400 && /invalid_grant/.test(JSON.stringify(b))) return [{ json: { ok: false, error: 'Der Zugang zum Google Kalender funktioniert gerade nicht.' } }];
if (status === 403) return [{ json: { ok: false, error: c.op === 'write' ? 'Ich darf den zugeordneten Kalender nur lesen, nicht eintragen.' : 'Der zugeordnete Kalender ist für AI-XForce nicht freigegeben.' } }];
if (!(status >= 200 && status < 300)) return [{ json: { ok: false, error: 'Der Google Kalender antwortet gerade nicht. Bitte später erneut versuchen.' } }];
const when = v => v?.dateTime ?? v?.date ?? null;
if (c.op === 'read') {
  const items = (Array.isArray(b.items) ? b.items : []).filter(e => e.status !== 'cancelled');
  if (c.external) return [{ json: { ok: true, visibility: 'busy', timeZone: b.timeZone ?? null, from: c.from, to: c.to,
    busy: items.filter(e => e.transparency !== 'transparent').map(e => ({ start: when(e.start), end: when(e.end) })) } }];
  return [{ json: { ok: true, visibility: 'details', timeZone: b.timeZone ?? null, from: c.from, to: c.to,
    events: items.map(e => ({ title: e.summary ?? '(ohne Titel)', location: e.location ?? '', start: when(e.start), end: when(e.end), allDay: !!e.start?.date, free: e.transparency === 'transparent' })) } }];
}
return [{ json: { ok: true, eventId: b.id, start: when(b.start), end: when(b.end), link: b.htmlLink ?? null, message: 'Termin eingetragen (ohne Gäste, ohne Benachrichtigung).' } }];
"""
tool_nodes, tc = [], {}
tool_nodes.append({'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0],
    'parameters': {'workflowInputs': {'values': [{'name': n} for n in ['op', 'from', 'to', 'title', 'start', 'end', 'location', 'note', 'mcpContextHeader']]}}})
tool_nodes.append(pg('Resolve MCP Context', "SELECT (SELECT context FROM public.ai_xforce_mcp_context WHERE $1::text ~ '^v1[.][0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' AND token_hash=encode(sha256(convert_to($1::text,'UTF8')),'hex') AND expires_at>now() AND context->>'purpose'='agent-task' AND context->>'version'='1') AS context;",
    "={{ [ String($json.mcpContextHeader ?? '') ] }}", [220, 0]))
tool_nodes.append(table('Read Personnel', '{{TABLE:Personnel}}', [440, 0]))
tool_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [660, 0]))
tool_nodes.append(code('Plan Call', plan_tool, [880, 0]))
tool_nodes.append(pg('Read Receipt', "SELECT sender_class FROM public.ai_xforce_ingress WHERE $1::text = 'Email' AND channel = 'Email' AND status = 'processing' AND member_id = $2::int AND sender = $3::text ORDER BY claimed_at DESC, id DESC LIMIT 1;",
    "={{ [ String($json.channel ?? ''), String($json.memberId ?? 0), String($json.sender ?? '') ] }}", [1100, 0]))
tool_nodes.append(code('Prepare Call', prepare_tool, [1320, 0]))
tool_nodes.append(iff('Call Google?', '={{ $json.ok === true }}', [1540, 0]))
tool_nodes.append(iff('Write?', "={{ $json.op === 'write' }}", [1760, -100]))
tool_nodes.append(google('Google Write', [1980, -200], post=True))
tool_nodes.append(google('Google Read', [1980, 0]))
tool_nodes.append(code('Format Result', format_tool, [2200, -100]))
for a, b in [('Start', 'Resolve MCP Context'), ('Resolve MCP Context', 'Read Personnel'), ('Read Personnel', 'Read Links'), ('Read Links', 'Plan Call'), ('Plan Call', 'Read Receipt'),
             ('Read Receipt', 'Prepare Call'), ('Prepare Call', 'Call Google?')]: link(tc, a, b)
tool_nodes.append(code('Refused', 'return [{ json: { ok: false, error: $json.error } }];', [1760, 200]))
link(tc, 'Call Google?', 'Write?', 'Refused')
link(tc, 'Write?', 'Google Write', 'Google Read')
link(tc, 'Google Write', 'Format Result'); link(tc, 'Google Read', 'Format Result')
tool_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -420], 'parameters': {'width': 820, 'height': 340, 'content':
  "## 📅 Google Calendar\n**Funktion:** Ziel der Werkzeuge `Google_Calendar_Read` und `Google_Calendar_Write` (Plugin google-calendar), Aufruf nur über das Autonomy Gate.\n\n**Kalender:** der dem aufrufenden KI-Mitarbeiter zugeordnete (Tabelle *Google Calendar Links*). Zugang über das Dienstkonto *Google Calendar Service Account*.\n\n**Sichtbarkeit:** Läufe aus E-Mails ohne internen Absender sehen nur belegte Zeiten; sonst Titel, Ort und Zeit. Beschreibung und Teilnehmer nie.\n\n**Eintragen:** nur mit Google-Freigabe *Änderungen an Terminen vornehmen*, ohne Gäste, `sendUpdates=none`; in Läufen aus externen E-Mails verlangt das Gate eine Freigabe."}})
tool_wf = {'name': '📅 Google Calendar', 'description': 'Liest und schreibt den zugeordneten Google Kalender eines KI-Mitarbeiters (Plugin google-calendar).', 'nodes': tool_nodes, 'connections': tc,
           'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'all', 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- Plugin-Seite (API) ----------------
plan_api = r"""
// Plugin-Seite: describe, key-upload, link-set, link-test, link-remove. Aufruf nur über die Portal-Fassade (Header-Auth).
const b = $('Webhook').first().json.body ?? {};
const acc = $('Read Account').all().map(x => x.json).find(r => r && r.id !== undefined) ?? null;
const links = $('Read Links').all().map(x => x.json).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
const n8n = '{{CONFIG:n8n API Base URL}}'.replace(/\/$/, '');
const A = ['describe', 'key-upload', 'link-set', 'link-test', 'link-remove'];
if (!b || typeof b !== 'object' || !A.includes(b.action)) return err(400, 'Ungültige Aktion.');
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const values = b.values && typeof b.values === 'object' ? b.values : {};
if (b.action === 'key-upload') {
  let key; try { key = JSON.parse(String(values.key ?? '')); } catch { return err(400, 'Die Datei ist kein JSON-Schlüssel.'); }
  if (key?.type !== 'service_account' || typeof key.client_email !== 'string' || !/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(key.client_email) || typeof key.private_key !== 'string' || !key.private_key.includes('PRIVATE KEY'))
    return err(400, 'Das ist kein Schlüssel eines Google-Dienstkontos (JSON).');
  // Der Schlüssel geht nur ins n8n-Credential; Läufe dieses Workflows werden nicht gespeichert.
  return [{ json: { route: 'key', email: key.client_email, projectId: String(key.project_id ?? '').slice(0, 100), method: 'PATCH', url: n8n + '/credentials/{{PLUGIN_CREDENTIAL:Service Account}}',
    body: { data: { email: key.client_email, privateKey: key.private_key, httpNode: true, scopes: 'https://www.googleapis.com/auth/calendar', inpersonate: false, region: 'global' } } } }];
}
if (!acc || acc.keyStatus !== 'ok') return err(409, 'Zuerst den Schlüssel des Dienstkontos hochladen.');
let memberId, calendarId;
if (b.action === 'link-set') {
  memberId = Number(values.memberId); calendarId = String(values.calendarId ?? '').trim();
  if (!people.some(p => Number(p.memberId) === memberId && String(p.workflowId ?? '').length)) return err(400, 'KI-Mitarbeiter unbekannt.');
  if (!/^[^\s/?#]{3,254}$/.test(calendarId)) return err(400, 'Kalender-ID ungültig.');
} else {
  const row = links.find(l => String(l.id) === String(b.rowId));
  if (!row) return err(404, 'Zuordnung nicht gefunden.');
  if (b.action === 'link-remove') return [{ json: { route: 'remove', rowId: row.id } }];
  memberId = Number(row.memberId); calendarId = row.calendarId;
}
// Zugriff prüfen: Kalender in die Liste des Dienstkontos aufnehmen (idempotent), dann Rolle lesen.
return [{ json: { route: 'test', memberId, calendarId, method: 'POST', url: '""" + API + r"""/users/me/calendarList', body: { id: calendarId } } }];
"""
check_key = r"""
const k = $('Plan Request').first().json, r = $input.first().json;
if (!(r.statusCode >= 200 && r.statusCode < 300)) return [{ json: { saved: false, status: 502, error: 'Schlüssel konnte nicht gespeichert werden.' } }];
return [{ json: { saved: true, email: k.email, projectId: k.projectId, method: 'GET', url: '""" + API + r"""/users/me/calendarList?maxResults=1&fields=kind' } }];
"""
key_result = r"""
const k = $('Check Key Saved').first().json, r = $input.first().json;
const ok = r.statusCode === 200;
const message = ok ? 'Schlüssel angenommen.' : r.statusCode === 400 || r.statusCode === 401 ? 'Google lehnt den Schlüssel ab.' : r.statusCode === 403 ? 'Calendar API im Google-Cloud-Projekt nicht aktiviert.' : r.statusCode ? 'Google antwortet mit HTTP ' + r.statusCode + '.' : 'Google nicht erreichbar.';
return [{ json: { email: k.email, projectId: k.projectId, keyStatus: ok ? 'ok' : 'error', checkedAt: new Date().toISOString(), message } }];
"""
test_result = r"""
const t = $('Plan Request').first().json, ins = $('Insert Into List').first().json, r = $input.first().json;
const role = r.statusCode === 200 ? r.body?.accessRole : null;
const access = role === 'owner' || role === 'writer' ? 'write' : role === 'reader' || role === 'freeBusyReader' ? 'read' : 'none';
const message = access === 'write' ? 'Lesen und Schreiben' : access === 'read' ? (role === 'freeBusyReader' ? 'Nur frei/belegt' : 'Nur Lesen')
  : ins.statusCode === 404 || r.statusCode === 404 ? 'Nicht freigegeben' : (r.statusCode ?? ins.statusCode) ? 'Nicht erreichbar (HTTP ' + (r.statusCode ?? ins.statusCode) + ')' : 'Google nicht erreichbar';
const why = x => String(x?.body?.error?.message ?? '').slice(0, 160);
const detail = access === 'none' && (why(ins) || why(r)) ? message + ' – Google: ' + (why(ins) || why(r)) + ' (HTTP ' + (ins.statusCode ?? '?') + '/' + (r.statusCode ?? '?') + ')' : message;
const existing = $('Read Links').all().map(x => x.json).find(l => l && Number(l.memberId) === t.memberId);
return [{ json: { rowId: existing?.id ?? null, row: { memberId: t.memberId, calendarId: t.calendarId, access, timeZone: String(r.body?.timeZone ?? '').slice(0, 60), checkedAt: new Date().toISOString(), message: detail.slice(0, 280) } } }];
"""
describe = r"""
// Seite aus drei Bausteinen (Statusliste, Formular, Zeilenliste); das Portal rendert sie generisch.
const reread = n => $(n).isExecuted ? $(n).all().map(x => x.json) : [];
const acc = [...reread('Read Account After'), ...$('Read Account').all().map(x => x.json)].find(r => r && r.id !== undefined) ?? null;
const links = ($('Read Links After').isExecuted ? reread('Read Links After') : $('Read Links').all().map(x => x.json)).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const agents = people.filter(p => { try { return JSON.parse(p.profile || '{}').employeeType !== 'Human'; } catch { return true; } }).filter(p => String(p.workflowId ?? '').length);
const name = id => people.find(p => Number(p.memberId) === Number(id))?.name ?? 'Mitarbeiter ' + id;
const when = v => v ? new Date(v).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }) : '–';
const ready = acc?.keyStatus === 'ok';
const tone = a => a === 'write' ? 'ok' : a === 'read' ? 'warn' : 'error';
const notice = $('Plan Request').isExecuted && $('Plan Request').first().json.route !== 'describe' ? null : null;
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/google-calendar/README.md';
const linked = new Set(links.map(l => Number(l.memberId)));
const open = agents.filter(p => !linked.has(Number(p.memberId)));
const sections = [
  { type: 'status', id: 'account', title: 'Dienstkonto', text: ready ? 'Diese Adresse in Google bei jedem Kalender eintragen, den ein KI-Mitarbeiter nutzen soll (Schritt 2).' : 'Noch kein gültiger Schlüssel. Ohne Schlüssel liefern die Werkzeuge keine Daten.',
    links: [{ label: 'Anleitung', url: DOC }],
    items: [ { label: 'Schlüssel', value: !acc ? 'nicht hochgeladen' : acc.keyStatus === 'ok' ? 'gültig' : (acc.message || 'abgelehnt'), tone: !acc ? 'neutral' : acc.keyStatus === 'ok' ? 'ok' : 'error' },
      ...(acc?.email ? [{ label: 'Adresse zum Freigeben', value: acc.email, copy: true }] : []),
      ...(acc?.projectId ? [{ label: 'Google-Cloud-Projekt', value: acc.projectId }] : []),
      { label: 'Letzter Test', value: when(acc?.checkedAt) } ] },
  { type: 'form', id: 'key', title: ready ? 'Schritt 1 · Schlüssel ersetzen' : 'Schritt 1 · Schlüssel hochladen (einmalig)',
    text: '1. Google Cloud Console: Projekt wählen oder anlegen.\n2. Google Calendar API aktivieren.\n3. Dienstkonto anlegen (Rollen überspringen).\n4. Dienstkonto öffnen → Schlüssel → Schlüssel hinzufügen → JSON.\n5. Datei hier hochladen, danach lokal löschen. Sie wird bei Google geprüft und nur als n8n-Zugang gespeichert.',
    links: [{ label: 'Calendar API aktivieren', url: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com' }, { label: 'Dienstkonto anlegen', url: 'https://console.cloud.google.com/iam-admin/serviceaccounts/create' }],
    fields: [{ name: 'key', label: 'JSON-Schlüsseldatei', type: 'file', accept: '.json,application/json', maxBytes: 8192, required: true }], submit: { label: 'Prüfen und speichern', action: 'key-upload' } },
  ...(ready ? [{ type: 'form', id: 'link', title: 'Schritt 2 · Kalender freigeben und zuordnen',
    text: '1. Google Kalender → Einstellungen → den Kalender wählen → „Für bestimmte Personen oder Gruppen freigeben“.\n2. Die Adresse des Dienstkontos eintragen (oben kopieren), Berechtigung „Änderungen an Terminen vornehmen“ (nur Lesen: „Alle Termindetails anzeigen“).\n3. Hier KI-Mitarbeiter und Kalender-ID wählen. Beim Hauptkalender ist die ID die Adresse des Google-Kontos; sonst steht sie unter „Kalender integrieren“.\nEine vorhandene Zuordnung wird ersetzt. Google braucht manchmal eine Minute, bis die Freigabe wirkt.',
    links: [{ label: 'Google-Kalender-Einstellungen', url: 'https://calendar.google.com/calendar/u/0/r/settings' }],
    fields: [{ name: 'memberId', label: 'KI-Mitarbeiter', type: 'select', required: true, options: agents.map(p => ({ value: String(p.memberId), label: p.name })), ...(open.length === 1 ? { default: String(open[0].memberId) } : {}) },
             { name: 'calendarId', label: 'Kalender-ID', type: 'text', placeholder: 'name@gmail.com', required: true }], submit: { label: 'Zuordnen und testen', action: 'link-set' } }] : []),
  { type: 'rows', id: 'links', title: 'Kalender der KI-Mitarbeiter',
    text: 'Schritt 3: In der Personalakte des KI-Mitarbeiters unter Fähigkeiten „Google Calendar Read“ und „Google Calendar Write“ freigeben.',
    columns: [{ key: 'agent', label: 'KI-Mitarbeiter' }, { key: 'calendar', label: 'Kalender-ID' }, { key: 'checked', label: 'Geprüft' }],
    rows: links.sort((a, b) => name(a.memberId).localeCompare(name(b.memberId))).map(l => ({ id: String(l.id), cells: { agent: name(l.memberId), calendar: l.calendarId, checked: when(l.checkedAt) }, tone: tone(l.access), status: l.message || '–' })),
    actions: [{ label: 'Testen', action: 'link-test' }, { label: 'Entfernen', action: 'link-remove', danger: true }] },
];
const status = !ready ? { label: acc ? 'Schlüssel ungültig' : 'Einrichtung offen', tone: acc ? 'error' : 'warn' } : links.some(l => l.access === 'none') ? { label: 'Prüfen', tone: 'warn' } : { label: 'Bereit', tone: 'ok' };
const msg = $('Action Message').isExecuted ? $('Action Message').first().json.message : undefined;
return [{ json: { status: 200, body: { version: 1, title: 'Google Kalender', status, sections, ...(msg ? { message: msg } : {}) } } }];
"""
api_nodes, ac = [], {}
api_nodes.append({'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
    'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/google-calendar', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}})
api_nodes.append(table('Read Account', '{{PLUGIN_TABLE:Account}}', [220, 0]))
api_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [440, 0]))
api_nodes.append(table('Read Personnel', '{{TABLE:Personnel}}', [660, 0]))
api_nodes.append(code('Plan Request', plan_api, [880, 0]))
api_nodes.append({'name': 'Route', 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': [1100, 0], 'parameters': {'rules': {'values': [
    {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
     'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in ['describe', 'key', 'test', 'remove', 'respond']]}, 'options': {}}})
# Schlüssel
api_nodes.append(n8napi('Save Key', [1320, -300]))
api_nodes.append(code('Check Key Saved', check_key, [1540, -300]))
api_nodes.append(iff('Key Saved?', '={{ $json.saved }}', [1760, -300]))
api_nodes.append(google('Test Key', [1980, -400]))
api_nodes.append(code('Key Result', key_result, [2200, -400]))
api_nodes.append({'name': 'Clear Account', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [2420, -400], 'executeOnce': True, 'alwaysOutputData': True,
    'parameters': {'operation': 'deleteRows', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Account}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'gte', 'keyValue': 0}]}}})
api_nodes.append({'name': 'Write Account', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [2640, -400],
    'parameters': {'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Account}}'}, 'columns': {'mappingMode': 'defineBelow', 'value': {
        'email': "={{ $('Key Result').first().json.email }}", 'projectId': "={{ $('Key Result').first().json.projectId }}", 'keyStatus': "={{ $('Key Result').first().json.keyStatus }}",
        'checkedAt': "={{ $('Key Result').first().json.checkedAt }}", 'message': "={{ $('Key Result').first().json.message }}"}, 'matchingColumns': [], 'schema': [
        {'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in [('email', 'string'), ('projectId', 'string'), ('keyStatus', 'string'), ('checkedAt', 'dateTime'), ('message', 'string')]]}, 'options': {}}})
api_nodes.append(code('Key Failed', "return [{ json: { status: $('Check Key Saved').first().json.status, body: { version: 1, error: $('Check Key Saved').first().json.error } } }];", [1980, -200]))
# Zuordnung testen und schreiben
api_nodes.append(google('Insert Into List', [1320, 0], post=True))
api_nodes.append(code('Plan Role', """const t = $('Plan Request').first().json;
return [{ json: { method: 'GET', url: '""" + API + """/users/me/calendarList/' + encodeURIComponent(t.calendarId) + '?fields=accessRole,timeZone' } }];""", [1540, 0]))
api_nodes.append(google('Read Role', [1760, 0]))
api_nodes.append(code('Test Result', test_result, [1980, 0]))
api_nodes.append(iff('Existing Link?', '={{ $json.rowId !== null }}', [2200, 0]))
cols = [('memberId', 'number'), ('calendarId', 'string'), ('access', 'string'), ('timeZone', 'string'), ('checkedAt', 'dateTime'), ('message', 'string')]
def link_cols(): return {'mappingMode': 'defineBelow', 'value': {c: "={{ $('Test Result').first().json.row." + c + " }}" for c, _ in cols}, 'matchingColumns': [],
    'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in cols]}
api_nodes.append({'name': 'Update Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [2420, -80],
    'parameters': {'operation': 'update', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Test Result').first().json.rowId }}"}]}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Insert Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [2420, 80],
    'parameters': {'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Remove Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1320, 300], 'alwaysOutputData': True,
    'parameters': {'operation': 'deleteRows', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Plan Request').first().json.rowId }}"}]}}})
api_nodes.append(code('Action Message', """const r = $('Plan Request').first().json.route;
const msg = r === 'key' ? ($('Key Result').isExecuted ? $('Key Result').first().json.message : 'Gespeichert.') : r === 'remove' ? 'Zuordnung entfernt.' : r === 'test' ? 'Geprüft: ' + $('Test Result').first().json.row.message + '.' : '';
return [{ json: { message: msg } }];""", [2860, 0]))
api_nodes.append(table('Read Account After', '{{PLUGIN_TABLE:Account}}', [3080, 0]))
api_nodes.append(table('Read Links After', '{{PLUGIN_TABLE:Links}}', [3300, 0]))
api_nodes.append(code('Describe', describe, [3520, 0]))
api_nodes.append({'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': [3740, 0],
    'parameters': {'respondWith': 'json', 'responseBody': '={{ $json.body }}', 'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}}})
for a, b in [('Webhook', 'Read Account'), ('Read Account', 'Read Links'), ('Read Links', 'Read Personnel'), ('Read Personnel', 'Plan Request'),
             ('Save Key', 'Check Key Saved'), ('Check Key Saved', 'Key Saved?'), ('Test Key', 'Key Result'), ('Key Result', 'Clear Account'), ('Clear Account', 'Write Account'),
             ('Write Account', 'Action Message'), ('Key Failed', 'Respond'), ('Insert Into List', 'Plan Role'), ('Plan Role', 'Read Role'), ('Read Role', 'Test Result'),
             ('Test Result', 'Existing Link?'), ('Update Link', 'Action Message'), ('Insert Link', 'Action Message'), ('Remove Link', 'Action Message'),
             ('Action Message', 'Read Account After'), ('Read Account After', 'Read Links After'), ('Read Links After', 'Describe'), ('Describe', 'Respond')]: link(ac, a, b)
link(ac, 'Plan Request', 'Route')
link(ac, 'Route', 'Describe', 'Save Key', 'Insert Into List', 'Remove Link', 'Respond')
link(ac, 'Key Saved?', 'Test Key', 'Key Failed')
link(ac, 'Existing Link?', 'Update Link', 'Insert Link')
api_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -560], 'parameters': {'width': 820, 'height': 360, 'content':
  "## 📅 Google Calendar - Seite\n**Funktion:** Seite des Plugins google-calendar im Portal (`POST /webhook/ai-xforce/plugin/google-calendar`, Header-Auth des Portals): `describe`, `key-upload`, `link-set`, `link-test`, `link-remove`.\n\n**Schlüssel:** wird nur ins n8n-Credential *Google Calendar Service Account* geschrieben (n8n-API), dann bei Google geprüft. Läufe werden nicht gespeichert.\n\n**Zuordnung:** KI-Mitarbeiter (memberId) → Kalender-ID in *Google Calendar Links*. Test: Kalender in die Liste des Dienstkontos aufnehmen, Rolle lesen (Schreiben, Lesen, nicht freigegeben).\n\n**Ohne Portal:** Credential in n8n pflegen, Zeilen in den beiden Tabellen bearbeiten."}})
api_wf = {'name': '📅 Google Calendar - Seite', 'description': 'Seite des Plugins google-calendar: Dienstkonto-Schlüssel und Kalender-Zuordnungen (Plugin-API).', 'nodes': api_nodes, 'connections': ac,
          'settings': {'executionOrder': 'v1', 'saveManualExecutions': False, 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'callerPolicy': 'none'}}

# ---------------- Werkzeuge ----------------
def tool(name, effect, desc, args, display):
    schema = [{'id': k, 'displayName': k, 'required': False, 'defaultMatch': False, 'display': True, 'canBeUsedToMatch': True, 'type': t, 'removed': False}
              for k, t in [('tool', 'string'), ('target', 'string'), ('effect', 'string'), ('args', 'object'), ('mcpContextHeader', 'string'), ('display', 'string')]]
    return {'name': name, 'node': {'name': name, 'type': '@n8n/n8n-nodes-langchain.toolWorkflow', 'typeVersion': 2.2, 'position': [0, 0], 'parameters': {
        'description': desc, 'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': '{{WORKFLOW:Autonomy Gate}}'},
        'workflowInputs': {'mappingMode': 'defineBelow', 'matchingColumns': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False, 'schema': schema,
            'value': {'tool': name, 'target': '{{PLUGIN_WORKFLOW:Calendar}}', 'effect': effect, 'args': args, 'mcpContextHeader': "={{ $json.headers?.['x-xforce-context'] ?? '' }}", 'display': json.dumps(display, ensure_ascii=False)}}}}}
read_tool = tool('Google_Calendar_Read', 'read',
  'Liest Termine bzw. belegte Zeiten im zugeordneten Google Kalender für einen Zeitraum (höchstens 31 Tage), um freie Termine zu finden. from/to als ISO-Datum mit Uhrzeit; ohne Angabe die nächsten 7 Tage. In Läufen aus externen E-Mails nur belegte Zeiten ohne Inhalt. Beschreibung und Teilnehmer werden nie geliefert.',
  "={{ { op: 'read', from: $fromAI('from', `Beginn des Zeitraums, ISO 8601 mit Uhrzeit, z. B. 2026-12-18T08:00:00+01:00; leer = jetzt`, 'string', ''), to: $fromAI('to', `Ende des Zeitraums, ISO 8601; leer = 7 Tage nach Beginn`, 'string', '') } }}",
  {'version': 1, 'action': 'den Kalender lesen', 'fields': [{'label': 'Von', 'path': 'from'}, {'label': 'Bis', 'path': 'to'}]})
write_tool = tool('Google_Calendar_Write', 'internal',
  'Trägt einen Termin in den zugeordneten Google Kalender ein, ohne Gäste und ohne Benachrichtigung. Vorher mit Google_Calendar_Read prüfen, dass der Zeitraum frei ist. start/end als ISO 8601 mit Uhrzeit (Zeitzone des Kalenders, wenn ohne Versatz). Erfolg nur melden, wenn der Termin eingetragen oder eine Freigabe angelegt wurde.',
  "={{ { op: 'write', title: $fromAI('title', `Titel des Termins, kurz und eindeutig`, 'string'), start: $fromAI('start', `Beginn, ISO 8601 mit Uhrzeit`, 'string'), end: $fromAI('end', `Ende, ISO 8601 mit Uhrzeit`, 'string'), location: $fromAI('location', `Ort oder Video, sonst leer`, 'string', ''), note: $fromAI('note', `Kurze Notiz im Termin, sonst leer`, 'string', '') } }}",
  {'version': 1, 'action': 'einen Termin eintragen', 'fields': [{'label': 'Titel', 'path': 'title'}, {'label': 'Beginn', 'path': 'start'}, {'label': 'Ende', 'path': 'end'}, {'label': 'Ort', 'path': 'location'}, {'label': 'Notiz', 'path': 'note'}]})

bundle = {'format': 1, 'id': 'google-calendar', 'name': 'Google Kalender', 'version': VERSION, 'pluginApi': 1,
  'description': 'Termine im Google Kalender lesen und eintragen über ein Google-Dienstkonto. Werkzeuge Google Calendar Read und Write; Zuordnung je KI-Mitarbeiter.',
  'requires': ['WORKFLOW:Autonomy Gate', 'TABLE:Personnel', 'CREDENTIAL:Portal PostgreSQL', 'CREDENTIAL:Portal Header Auth', 'CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL'],
  'access': {'internet': ['www.googleapis.com', 'oauth2.googleapis.com'], 'coreData': ['Personalakten (Name, Workflow) zur Zuordnung', 'Laufkontext und Eingangsbelege (intern/extern)'],
             'notes': ['Speichert den Dienstkonto-Schlüssel als n8n-Zugang über die n8n-API.']},
  'tables': [{'key': 'Links', 'name': 'Google Calendar Links', 'columns': [{'name': c, 'type': {'dateTime': 'date'}.get(t, t)} for c, t in cols]},
             {'key': 'Account', 'name': 'Google Calendar Account', 'columns': [{'name': c, 'type': t} for c, t in [('email', 'string'), ('projectId', 'string'), ('keyStatus', 'string'), ('checkedAt', 'date'), ('message', 'string')]]}],
  'credentials': [{'key': 'Service Account', 'name': 'Google Calendar Service Account', 'type': 'googleApi',
                   'data': {'email': 'not-configured@not-configured.iam.gserviceaccount.com', 'privateKey': 'not-configured', 'httpNode': True, 'scopes': 'https://www.googleapis.com/auth/calendar', 'inpersonate': False, 'region': 'global'}}],
  'workflows': [{'key': 'Calendar', 'workflow': tool_wf}, {'key': 'Page', 'workflow': api_wf}],
  'tools': [read_tool, write_tool], 'api': 'Page'}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(bundle, open(OUT, 'w'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tool_nodes), len(api_nodes))
