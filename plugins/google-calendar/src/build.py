"""Erzeugt plugins/google-calendar/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin.json')
VERSION = '2.1.0'
MAX_CALENDARS = 10  # je KI-Mitarbeiter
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
def google(name, p, post=False, method=None):
    # Google Calendar API mit dem Dienstkonto; URL (und bei POST/PATCH der Körper) kommen aus dem Item, Antworten nie als Fehler.
    # Methode und sendBody sind fest je Knoten: n8n wertet sendBody nicht als Ausdruck aus (sonst geht ein Aufruf ohne Inhalt hinaus).
    method = method or ('POST' if post else 'GET'); post = method in ('POST', 'PATCH')
    prm = {'method': method, 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'googleApi',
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
// Google_Calendar: benannte Kalender des aufrufenden KI-Mitarbeiters, je Zuordnung mit Recht (Plugin-Tabelle Links).
const i = $('Start').first().json, ctx = $('Resolve MCP Context').first().json.context;
const out = (error) => [{ json: { ok: false, error } }];
if (!ctx || typeof ctx !== 'object') return out('Kein gültiger Laufkontext.');
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const me = people.find(p => p.workflowId === ctx.callerWorkflowId && p.name === ctx.agentName) ?? people.find(p => p.workflowId === ctx.callerWorkflowId);
if (!me) return out('KI-Mitarbeiter nicht eindeutig.');
const memberId = Number(me.memberId);
const mine = $('Read Links').all().map(x => x.json).filter(l => l && Number(l.memberId) === memberId && l.calendarId && l.name)
  .sort((a, b) => String(a.name).localeCompare(String(b.name))).slice(0, """ + str(MAX_CALENDARS) + r""");
if (!mine.length) return out('Mir ist kein Kalender zugeordnet.');
const action = ['read', 'create', 'update', 'delete'].includes(i.action) ? i.action : null;
if (!action) return out('Unbekannte Aktion (read, create, update oder delete).');
const names = l => l.map(x => x.name).join(', ');
const wanted = typeof i.calendar === 'string' ? i.calendar.trim() : '';
let targets;
if (wanted) {
  const hit = mine.find(l => String(l.name).toLowerCase() === wanted.toLowerCase());
  if (!hit) return out('Der Kalender „' + wanted.slice(0, 40) + '“ ist mir nicht zugeordnet. Verfügbar: ' + names(mine) + '.');
  targets = [hit];
} else if (action === 'read') targets = mine;
else {
  const writable = mine.filter(l => l.allow === 'write');
  if (writable.length !== 1) return out(writable.length ? 'Bitte den Kalender angeben: ' + names(writable) + '.' : 'Ich darf in keinem meiner Kalender Termine eintragen oder ändern.');
  targets = writable;
}
if (action !== 'read' && targets[0].allow !== 'write') return out('Im Kalender „' + targets[0].name + '“ darf ich nur lesen.');
const senderMatch = typeof ctx.sessionId === 'string' ? ctx.sessionId.match(/_dialog_email_(.+)$/) : null;
return [{ json: { ok: true, action, memberId, agentName: ctx.agentName, channel: ctx.sourceChannel ?? '', sender: senderMatch ? senderMatch[1].toLowerCase() : '', targets } }];
"""
prepare_tool = r"""
// Ein Item je Kalender (Lesen) bzw. genau eins (Eintragen); der HTTP-Knoten fragt die Kalender parallel ab.
const p = $('Plan Call').first().json, i = $('Start').first().json;
if (!p.ok) return [{ json: p }];
const receipt = $('Read Receipt').all().map(x => x.json).find(r => r && r.sender_class);
// Extern nur bei E-Mail-Läufen ohne internen Absender; alle anderen Kanäle gelten als intern.
const external = p.channel === 'Email' && receipt?.sender_class !== 'internal';
const iso = v => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null;
const fail = error => [{ json: { ok: false, error } }];
const cal = l => '""" + API + r"""/calendars/' + encodeURIComponent(l.calendarId) + '/events';
if (p.action === 'read') {
  const from = iso(i.from) ?? new Date().toISOString(), to = iso(i.to) ?? new Date(Date.parse(from) + 7 * 864e5).toISOString();
  const span = Date.parse(to) - Date.parse(from);
  if (!(span > 0) || span > 31 * 864e5) return fail('Zeitraum ungültig (höchstens 31 Tage).');
  const q = 'timeMin=' + encodeURIComponent(new Date(from).toISOString()) + '&timeMax=' + encodeURIComponent(new Date(to).toISOString()) + '&singleEvents=true&orderBy=startTime&maxResults=250&fields=timeZone,items(id,summary,location,start,end,transparency,status,extendedProperties/private)';
  return p.targets.map(l => ({ json: { ok: true, action: 'read', external, from, to, calendar: l.name, method: 'GET', url: cal(l) + '?' + q } }));
}
// Läufe aus externen E-Mails: das Autonomy Gate verlangt dort immer eine Freigabe.
const l = p.targets[0];
if (l.access !== 'write') return fail('Google erlaubt im Kalender „' + l.name + '“ nur das Lesen.');
const tz = l.timeZone || 'Europe/Berlin';
const text = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
if (p.action === 'update' || p.action === 'delete') {
  // Erst den Termin lesen: geändert oder gelöscht wird nur, was AI-XForce selbst angelegt hat (Prüfung in „Check Own“).
  const eventId = typeof i.eventId === 'string' ? i.eventId.trim() : '';
  if (!/^[A-Za-z0-9_-]{5,1024}$/.test(eventId)) return fail('Termin-ID fehlt oder ist ungültig (id aus read).');
  const changes = { title: text(i.title, 200), start: iso(i.start), end: iso(i.end), location: text(i.location, 200), note: text(i.note, 2000) };
  if (p.action === 'update' && !Object.values(changes).some(Boolean)) return fail('Nichts zu ändern: title, start, end, location oder note angeben.');
  return [{ json: { ok: true, action: p.action, calendar: l.name, eventId, tz, changes, base: cal(l) + '/' + encodeURIComponent(eventId), method: 'GET',
    url: cal(l) + '/' + encodeURIComponent(eventId) + '?fields=id,status,summary,start,end,extendedProperties/private' } }];
}
const title = text(i.title, 201);
const start = iso(i.start), end = iso(i.end);
if (!title || title.length > 200) return fail('Titel fehlt oder ist zu lang.');
if (!start || !end || Date.parse(end) <= Date.parse(start) || Date.parse(end) - Date.parse(start) > 7 * 864e5) return fail('Beginn und Ende als Datum mit Uhrzeit angeben; Ende nach Beginn, höchstens 7 Tage.');
const withZone = v => /([zZ]|[+-]\d{2}:\d{2})$/.test(v) ? { dateTime: v } : { dateTime: v, timeZone: tz };
const body = { summary: title, location: text(i.location, 200) || undefined, description: text(i.note, 2000) || undefined, start: withZone(start), end: withZone(end),
  extendedProperties: { private: { aiXforce: '1', agent: String(p.agentName ?? '').slice(0, 60) } } };
return [{ json: { ok: true, action: 'create', calendar: l.name, method: 'POST', url: cal(l) + '?sendUpdates=none', body } }];
"""
format_tool = r"""
// Antworten in der Reihenfolge der Anfragen; ein nicht lesbarer Kalender verhindert die übrigen nicht.
const calls = $('Prepare Call').all().map(x => x.json), res = $input.all().map(x => x.json);
const when = v => v?.dateTime ?? v?.date ?? null;
const problem = (r, create) => {
  const s = r?.statusCode, b = r?.body ?? {};
  if (s >= 200 && s < 300) return null;
  if (s === 404) return 'nicht für AI-XForce freigegeben';
  if (s === 401 || s === 400 && /invalid_grant/.test(JSON.stringify(b))) return 'Zugang zum Google Kalender funktioniert gerade nicht';
  if (s === 403) return create ? 'Google erlaubt hier nur das Lesen' : 'nicht für AI-XForce freigegeben';
  return 'Google antwortet gerade nicht, bitte später erneut versuchen';
};
const c0 = calls[0];
if (c0.action === 'update' || c0.action === 'delete') {
  const r = res[0] ?? {}, b = r.body ?? {}, e = problem(r, true);
  if (e) return [{ json: { ok: false, calendar: c0.calendar, error: 'Kalender „' + c0.calendar + '“: ' + e + '.' } }];
  if (c0.action === 'delete') return [{ json: { ok: true, calendar: c0.calendar, eventId: c0.eventId, message: 'Termin gelöscht (ohne Benachrichtigung).' } }];
  return [{ json: { ok: true, calendar: c0.calendar, eventId: b.id ?? c0.eventId, title: b.summary ?? null, start: when(b.start), end: when(b.end), message: 'Termin geändert (ohne Benachrichtigung).' } }];
}
if (c0.action === 'create') {
  const r = res[0] ?? {}, b = r.body ?? {}, e = problem(r, true);
  if (e) return [{ json: { ok: false, calendar: c0.calendar, error: 'Kalender „' + c0.calendar + '“: ' + e + '.' } }];
  return [{ json: { ok: true, calendar: c0.calendar, eventId: b.id, start: when(b.start), end: when(b.end), link: b.htmlLink ?? null, message: 'Termin eingetragen (ohne Gäste, ohne Benachrichtigung).' } }];
}
const per = calls.map((c, k) => { const r = res[k] ?? {}, error = problem(r, false), b = r.body ?? {};
  return { c, error, timeZone: b.timeZone ?? null, items: error ? [] : (Array.isArray(b.items) ? b.items : []).filter(x => x.status !== 'cancelled') }; });
if (per.every(x => x.error)) return [{ json: { ok: false, error: per.map(x => 'Kalender „' + x.c.calendar + '“: ' + x.error).join('; ') + '.' } }];
if (c0.external) {
  // Nur belegte Zeiten, zusammengeführt und ohne Kalendernamen.
  const busy = per.flatMap(x => x.items.filter(e => e.transparency !== 'transparent').map(e => ({ start: when(e.start), end: when(e.end) })))
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return [{ json: { ok: true, visibility: 'busy', from: c0.from, to: c0.to, busy, ...(per.some(x => x.error) ? { incomplete: true } : {}) } }];
}
return [{ json: { ok: true, visibility: 'details', from: c0.from, to: c0.to, calendars: per.map(x => x.error ? { calendar: x.c.calendar, error: x.error } : { calendar: x.c.calendar, timeZone: x.timeZone,
  events: x.items.map(e => ({ ...(e.extendedProperties?.private?.aiXforce === '1' && e.id ? { id: e.id } : {}), title: e.summary ?? '(ohne Titel)', location: e.location ?? '', start: when(e.start), end: when(e.end), allDay: !!e.start?.date, free: e.transparency === 'transparent' })) }) } }];
"""
check_own = r"""
// Nur Termine, die AI-XForce angelegt hat (privates Merkmal aiXforce=1), dürfen geändert oder gelöscht werden.
const c = $('Prepare Call').first().json, r = $input.first().json, e = r.body ?? {};
const fail = error => [{ json: { ok: false, error } }];
if (r.statusCode === 404 || r.statusCode === 410 || e.status === 'cancelled') return fail('Den Termin gibt es im Kalender „' + c.calendar + '“ nicht (mehr).');
if (r.statusCode !== 200) return fail('Der Google Kalender antwortet gerade nicht. Bitte später erneut versuchen.');
if (e.extendedProperties?.private?.aiXforce !== '1') return fail('Diesen Termin hat AI-XForce nicht angelegt. Ich darf ihn weder ändern noch löschen.');
if (c.action === 'delete') return [{ json: { ok: true, action: 'delete', url: c.base + '?sendUpdates=none' } }];
const ch = c.changes, withZone = v => /([zZ]|[+-]\d{2}:\d{2})$/.test(v) ? { dateTime: v } : { dateTime: v, timeZone: c.tz };
const start = ch.start ?? e.start?.dateTime ?? null, end = ch.end ?? e.end?.dateTime ?? null;
if ((ch.start || ch.end) && (!start || !end || Date.parse(end) <= Date.parse(start) || Date.parse(end) - Date.parse(start) > 7 * 864e5))
  return fail('Beginn und Ende als Datum mit Uhrzeit angeben; Ende nach Beginn, höchstens 7 Tage.');
const body = { ...(ch.title ? { summary: ch.title } : {}), ...(ch.location ? { location: ch.location } : {}), ...(ch.note ? { description: ch.note } : {}),
  ...(ch.start || ch.end ? { start: withZone(start), end: withZone(end) } : {}) };
return [{ json: { ok: true, action: 'update', url: c.base + '?sendUpdates=none&fields=id,summary,start,end', body } }];
"""
tool_nodes, tc = [], {}
tool_nodes.append({'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0],
    'parameters': {'workflowInputs': {'values': [{'name': n} for n in ['action', 'calendar', 'eventId', 'from', 'to', 'title', 'start', 'end', 'location', 'note', 'mcpContextHeader']]}}})
tool_nodes.append(pg('Resolve MCP Context', "SELECT (SELECT context FROM public.ai_xforce_mcp_context WHERE $1::text ~ '^v1[.][0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' AND token_hash=encode(sha256(convert_to($1::text,'UTF8')),'hex') AND expires_at>now() AND context->>'purpose'='agent-task' AND context->>'version'='1') AS context;",
    "={{ [ String($json.mcpContextHeader ?? '') ] }}", [220, 0]))
tool_nodes.append(table('Read Personnel', '{{TABLE:Personnel}}', [440, 0]))
tool_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [660, 0]))
tool_nodes.append(code('Plan Call', plan_tool, [880, 0]))
tool_nodes.append(pg('Read Receipt', "SELECT sender_class FROM public.ai_xforce_ingress WHERE $1::text = 'Email' AND channel = 'Email' AND status = 'processing' AND member_id = $2::int AND sender = $3::text ORDER BY claimed_at DESC, id DESC LIMIT 1;",
    "={{ [ String($json.channel ?? ''), String($json.memberId ?? 0), String($json.sender ?? '') ] }}", [1100, 0]))
tool_nodes.append(code('Prepare Call', prepare_tool, [1320, 0]))
tool_nodes.append(iff('Call Google?', '={{ $json.ok === true }}', [1540, 0]))
tool_nodes.append({'name': 'Route Action', 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': [1760, -100], 'parameters': {'rules': {'values': [
    {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
     'conditions': [{'leftValue': "={{ $json.action === 'delete' ? 'update' : $json.action }}", 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in ['read', 'create', 'update']]}, 'options': {}}})
tool_nodes.append(google('Google Read', [1980, -300]))
tool_nodes.append(google('Google Write', [1980, -100], post=True))
tool_nodes.append(google('Google Get Event', [1980, 100]))
tool_nodes.append(code('Check Own', check_own, [2200, 100]))
tool_nodes.append(iff('Own?', '={{ $json.ok === true }}', [2420, 100]))
tool_nodes.append(iff('Delete?', "={{ $json.action === 'delete' }}", [2640, 0]))
tool_nodes.append(google('Google Delete', [2860, -60], method='DELETE'))
tool_nodes.append(google('Google Patch', [2860, 120], method='PATCH'))
tool_nodes.append(code('Format Result', format_tool, [3080, -100]))
for a, b in [('Start', 'Resolve MCP Context'), ('Resolve MCP Context', 'Read Personnel'), ('Read Personnel', 'Read Links'), ('Read Links', 'Plan Call'), ('Plan Call', 'Read Receipt'),
             ('Read Receipt', 'Prepare Call'), ('Prepare Call', 'Call Google?')]: link(tc, a, b)
tool_nodes.append(code('Refused', 'return [{ json: { ok: false, error: $json.error } }];', [2640, 320]))
link(tc, 'Call Google?', 'Route Action', 'Refused')
link(tc, 'Route Action', 'Google Read', 'Google Write', 'Google Get Event')
link(tc, 'Google Get Event', 'Check Own'); link(tc, 'Check Own', 'Own?')
link(tc, 'Own?', 'Delete?', 'Refused')
link(tc, 'Delete?', 'Google Delete', 'Google Patch')
for n in ['Google Read', 'Google Write', 'Google Delete', 'Google Patch']: link(tc, n, 'Format Result')
tool_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -420], 'parameters': {'width': 820, 'height': 340, 'content':
  "## 📅 Google Calendar\n**Funktion:** Ziel des Werkzeugs `Google_Calendar` (Plugin google-calendar), Aufruf nur über das Autonomy Gate. Aktion `read` (Wirkung Lesen), `create`, `update` oder `delete` (Wirkung Intern).\n\n**Kalender:** die dem aufrufenden KI-Mitarbeiter zugeordneten, je mit Namen und Recht (Tabelle *Google Calendar Links*, höchstens 10). Lesen ohne `calendar` fragt alle parallel ab. Zugang über das Dienstkonto *Google Calendar Service Account*.\n\n**Sichtbarkeit:** Läufe aus E-Mails ohne internen Absender sehen nur belegte Zeiten, zusammengeführt und ohne Kalendernamen; sonst Titel, Ort und Zeit je Kalender. Beschreibung und Teilnehmer nie.\n\n**Schreiben:** nur mit Recht *Lesen und Eintragen* in der Zuordnung und Google-Freigabe *Änderungen an Terminen vornehmen*, ohne Gäste, `sendUpdates=none`. Ändern und Löschen nur bei Terminen mit privatem Merkmal `aiXforce=1` (von AI-XForce angelegt); geprüft direkt vor der Ausführung."}})
tool_wf = {'name': '📅 Google Calendar', 'description': 'Liest und schreibt die zugeordneten Google Kalender eines KI-Mitarbeiters (Plugin google-calendar).', 'nodes': tool_nodes, 'connections': tc,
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
let memberId, calendarId, name, allow;
const same = (l, m, n) => Number(l.memberId) === m && String(l.name ?? '').toLowerCase() === n.toLowerCase();
if (b.action === 'link-set') {
  memberId = Number(values.memberId); calendarId = String(values.calendarId ?? '').trim(); name = String(values.name ?? '').trim().replace(/\s+/g, ' ');
  allow = values.allow === 'write' ? 'write' : values.allow === 'read' ? 'read' : null;
  if (!people.some(p => Number(p.memberId) === memberId && String(p.workflowId ?? '').length)) return err(400, 'KI-Mitarbeiter unbekannt.');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(name)) return err(400, 'Name ungültig: bis 40 Zeichen, z. B. „Vertrieb“.');
  if (!allow) return err(400, 'Recht wählen.');
  if (!/^[^\s/?#]{3,254}$/.test(calendarId)) return err(400, 'Kalender-ID ungültig.');
  const own = links.filter(l => Number(l.memberId) === memberId);
  const twin = own.find(l => l.calendarId === calendarId && !same(l, memberId, name));
  if (twin) return err(409, 'Dieser Kalender ist dem KI-Mitarbeiter schon als „' + twin.name + '“ zugeordnet.');
  if (!own.some(l => same(l, memberId, name)) && own.length >= """ + str(MAX_CALENDARS) + r""") return err(409, 'Höchstens """ + str(MAX_CALENDARS) + r""" Kalender je KI-Mitarbeiter.');
} else {
  const row = links.find(l => String(l.id) === String(b.rowId));
  if (!row) return err(404, 'Zuordnung nicht gefunden.');
  if (b.action === 'link-remove') return [{ json: { route: 'remove', rowId: row.id } }];
  memberId = Number(row.memberId); calendarId = row.calendarId; name = String(row.name ?? ''); allow = row.allow === 'write' ? 'write' : 'read';
}
// Zugriff prüfen: Kalender in die Liste des Dienstkontos aufnehmen (idempotent), dann Rolle lesen.
return [{ json: { route: 'test', memberId, name, allow, calendarId, method: 'POST', url: '""" + API + r"""/users/me/calendarList', body: { id: calendarId } } }];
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
// Meldung aus Sicht der Zuordnung: gewünschtes Recht (allow) gegen Googles Freigabe (access).
const message = access === 'write' ? (t.allow === 'write' ? 'Lesen und Eintragen' : 'Nur Lesen')
  : access === 'read' ? (role === 'freeBusyReader' ? 'Nur frei/belegt' : 'Nur Lesen') + (t.allow === 'write' ? ' – Google erlaubt kein Eintragen' : '')
  : ins.statusCode === 404 || r.statusCode === 404 ? 'Nicht freigegeben' : (r.statusCode ?? ins.statusCode) ? 'Nicht erreichbar (HTTP ' + (r.statusCode ?? ins.statusCode) + ')' : 'Google nicht erreichbar';
const why = x => String(x?.body?.error?.message ?? '').slice(0, 160);
const detail = access === 'none' && (why(ins) || why(r)) ? message + ' – Google: ' + (why(ins) || why(r)) + ' (HTTP ' + (ins.statusCode ?? '?') + '/' + (r.statusCode ?? '?') + ')' : message;
const existing = $('Read Links').all().map(x => x.json).find(l => l && Number(l.memberId) === t.memberId && String(l.name ?? '').toLowerCase() === t.name.toLowerCase());
return [{ json: { rowId: existing?.id ?? null, row: { memberId: t.memberId, name: t.name, calendarId: t.calendarId, allow: t.allow, access, timeZone: String(r.body?.timeZone ?? '').slice(0, 60), checkedAt: new Date().toISOString(), message: detail.slice(0, 280) } } }];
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
// ok: Google erlaubt, was die Zuordnung verlangt; warn: Eintragen gewünscht, Google erlaubt nur Lesen; error: kein Zugriff.
const tone = l => l.access === 'none' || !l.access ? 'error' : l.allow === 'write' && l.access !== 'write' ? 'warn' : 'ok';
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/google-calendar/README.md';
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
    text: '1. Google Kalender → Einstellungen → den Kalender wählen → „Für bestimmte Personen oder Gruppen freigeben“.\n2. Die Adresse des Dienstkontos eintragen (oben kopieren), Berechtigung „Änderungen an Terminen vornehmen“ (nur Lesen: „Alle Termindetails anzeigen“).\n3. Hier KI-Mitarbeiter, einen kurzen Namen (z. B. „Vertrieb“), die Kalender-ID und das Recht wählen. Beim Hauptkalender ist die ID die Adresse des Google-Kontos; sonst steht sie unter „Kalender integrieren“.\nBis zu """ + str(MAX_CALENDARS) + r""" Kalender je KI-Mitarbeiter; unter dem Namen spricht er den Kalender an, gleicher Name ersetzt die Zuordnung. Google braucht manchmal eine Minute, bis die Freigabe wirkt.',
    links: [{ label: 'Google-Kalender-Einstellungen', url: 'https://calendar.google.com/calendar/u/0/r/settings' }],
    fields: [{ name: 'memberId', label: 'KI-Mitarbeiter', type: 'select', required: true, options: agents.map(p => ({ value: String(p.memberId), label: p.name })), ...(agents.length === 1 ? { default: String(agents[0].memberId) } : {}) },
             { name: 'name', label: 'Name', type: 'text', placeholder: 'Vertrieb', required: true },
             { name: 'calendarId', label: 'Kalender-ID', type: 'text', placeholder: 'name@gmail.com', required: true },
             { name: 'allow', label: 'Recht', type: 'select', required: true, default: 'read', options: [{ value: 'read', label: 'Nur lesen' }, { value: 'write', label: 'Lesen und Eintragen' }] }], submit: { label: 'Zuordnen und testen', action: 'link-set' } }] : []),
  { type: 'rows', id: 'links', title: 'Kalender der KI-Mitarbeiter',
    text: 'Schritt 3: In der Personalakte des KI-Mitarbeiters unter Fähigkeiten „Google Calendar“ freigeben. Ob er ohne Rückfrage einträgt, bestimmt seine Autonomiestufe.',
    columns: [{ key: 'agent', label: 'KI-Mitarbeiter' }, { key: 'name', label: 'Name' }, { key: 'calendar', label: 'Kalender-ID' }, { key: 'allow', label: 'Recht' }, { key: 'checked', label: 'Geprüft' }],
    rows: links.sort((a, b) => name(a.memberId).localeCompare(name(b.memberId)) || String(a.name ?? '').localeCompare(String(b.name ?? ''))).map(l => ({ id: String(l.id), cells: { agent: name(l.memberId), name: l.name || '–', calendar: l.calendarId, allow: l.allow === 'write' ? 'Lesen und Eintragen' : 'Nur lesen', checked: when(l.checkedAt) }, tone: tone(l), status: l.message || '–' })),
    actions: [{ label: 'Testen', action: 'link-test' }, { label: 'Entfernen', action: 'link-remove', danger: true }] },
];
const status = !ready ? { label: acc ? 'Schlüssel ungültig' : 'Einrichtung offen', tone: acc ? 'error' : 'warn' } : links.some(l => tone(l) !== 'ok') ? { label: 'Prüfen', tone: 'warn' } : { label: 'Bereit', tone: 'ok' };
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
cols = [('memberId', 'number'), ('name', 'string'), ('calendarId', 'string'), ('allow', 'string'), ('access', 'string'), ('timeZone', 'string'), ('checkedAt', 'dateTime'), ('message', 'string')]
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
  "## 📅 Google Calendar - Seite\n**Funktion:** Seite des Plugins google-calendar im Portal (`POST /webhook/ai-xforce/plugin/google-calendar`, Header-Auth des Portals): `describe`, `key-upload`, `link-set`, `link-test`, `link-remove`.\n\n**Schlüssel:** wird nur ins n8n-Credential *Google Calendar Service Account* geschrieben (n8n-API), dann bei Google geprüft. Läufe werden nicht gespeichert.\n\n**Zuordnung:** KI-Mitarbeiter (memberId) + Name → Kalender-ID mit Recht (`allow`: read/write) in *Google Calendar Links*, höchstens 10 je KI-Mitarbeiter. Test: Kalender in die Liste des Dienstkontos aufnehmen, Rolle lesen (`access`: write, read, none).\n\n**Ohne Portal:** Credential in n8n pflegen, Zeilen in den beiden Tabellen bearbeiten."}})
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
EFFECT = json.dumps({'field': 'action', 'map': {'read': 'read', 'create': 'internal', 'update': 'internal', 'delete': 'internal'}, 'default': 'external'})  # Autonomy Gate: Wirkung je Aktion
calendar_tool = tool('Google_Calendar', EFFECT,
  'Google Kalender des KI-Mitarbeiters. action=read: Termine bzw. belegte Zeiten eines Zeitraums (höchstens 31 Tage, ohne from/to die nächsten 7 Tage); ohne calendar alle zugeordneten Kalender. action=create: Termin eintragen, ohne Gäste und ohne Benachrichtigung; vorher mit read prüfen, dass der Zeitraum frei ist. action=update/delete: Termin ändern bzw. löschen, nur Termine mit id aus read (von AI-XForce angelegt); bei update nur die zu ändernden Felder angeben. calendar = Name eines zugeordneten Kalenders; ein unbekannter Name liefert die verfügbaren. Zeiten als ISO 8601 mit Uhrzeit. Bei Fragen zur Verfügbarkeit alle verfügbaren Kalender-Werkzeuge prüfen. Erfolg nur melden, wenn die Änderung ausgeführt oder eine Freigabe angelegt wurde. Beschreibung und Teilnehmer werden nie geliefert.',
  "={{ { action: $fromAI('action', `read, create, update oder delete`, 'string'), calendar: $fromAI('calendar', `Name des Kalenders; bei read leer = alle zugeordneten`, 'string', ''), eventId: $fromAI('eventId', `update/delete: id des Termins aus read`, 'string', ''), from: $fromAI('from', `read: Beginn des Zeitraums, ISO 8601 mit Uhrzeit, z. B. 2026-12-18T08:00:00+01:00; leer = jetzt`, 'string', ''), to: $fromAI('to', `read: Ende des Zeitraums; leer = 7 Tage nach Beginn`, 'string', ''), title: $fromAI('title', `create/update: Titel des Termins, kurz und eindeutig`, 'string', ''), start: $fromAI('start', `create/update: Beginn, ISO 8601 mit Uhrzeit`, 'string', ''), end: $fromAI('end', `create/update: Ende, ISO 8601 mit Uhrzeit`, 'string', ''), location: $fromAI('location', `create/update: Ort oder Video, sonst leer`, 'string', ''), note: $fromAI('note', `create/update: kurze Notiz im Termin, sonst leer`, 'string', '') } }}",
  {'version': 1, 'action': 'den Kalender ändern', 'fields': [{'label': 'Aktion', 'path': 'action'}, {'label': 'Kalender', 'path': 'calendar'}, {'label': 'Termin', 'path': 'eventId'}, {'label': 'Titel', 'path': 'title'}, {'label': 'Beginn', 'path': 'start'}, {'label': 'Ende', 'path': 'end'}, {'label': 'Ort', 'path': 'location'}, {'label': 'Notiz', 'path': 'note'}]})

bundle = {'format': 1, 'id': 'google-calendar', 'name': 'Google Kalender', 'version': VERSION, 'pluginApi': 1,
  'description': 'Termine im Google Kalender lesen und eintragen über ein Google-Dienstkonto. Werkzeug Google Calendar (lesen, eintragen, eigene Termine ändern und löschen); je KI-Mitarbeiter mehrere benannte Kalender mit eigenem Recht.',
  'requires': ['WORKFLOW:Autonomy Gate', 'TABLE:Personnel', 'CREDENTIAL:Portal PostgreSQL', 'CREDENTIAL:Portal Header Auth', 'CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL'],
  'access': {'internet': ['www.googleapis.com', 'oauth2.googleapis.com'], 'coreData': ['Personalakten (Name, Workflow) zur Zuordnung', 'Laufkontext und Eingangsbelege (intern/extern)'],
             'notes': ['Speichert den Dienstkonto-Schlüssel als n8n-Zugang über die n8n-API.']},
  'tables': [{'key': 'Links', 'name': 'Google Calendar Links', 'columns': [{'name': c, 'type': {'dateTime': 'date'}.get(t, t)} for c, t in cols]},
             {'key': 'Account', 'name': 'Google Calendar Account', 'columns': [{'name': c, 'type': t} for c, t in [('email', 'string'), ('projectId', 'string'), ('keyStatus', 'string'), ('checkedAt', 'date'), ('message', 'string')]]}],
  'credentials': [{'key': 'Service Account', 'name': 'Google Calendar Service Account', 'type': 'googleApi',
                   'data': {'email': 'not-configured@not-configured.iam.gserviceaccount.com', 'privateKey': 'not-configured', 'httpNode': True, 'scopes': 'https://www.googleapis.com/auth/calendar', 'inpersonate': False, 'region': 'global'}}],
  'workflows': [{'key': 'Calendar', 'workflow': tool_wf}, {'key': 'Page', 'workflow': api_wf}],
  'tools': [calendar_tool], 'api': 'Page'}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(bundle, open(OUT, 'w'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tool_nodes), len(api_nodes))
