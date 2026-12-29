"""Erzeugt plugins/google-calendar/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'tools'))
import google_oauth as G
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin.json')
VERSION = '2.4.0'
MAX_CALENDARS = 10  # je KI-Mitarbeiter
# Eigene Google-Verbindung des Plugins (OAuth, Einrichtung auf der Plugin-Seite); das System Setup bleibt anbieterneutral.
SCOPE = 'https://www.googleapis.com/auth/calendar'
GOOGLE = G.node_credentials('google-calendar')
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def table(name, ref, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                                  'parameters': {'operation': 'get', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'returnAll': True}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def google(name, p, post=False, method=None):
    # Google Calendar API mit der Google-Verbindung des Plugins; URL (und bei POST/PATCH der Körper) kommen aus dem Item, Antworten nie als Fehler.
    # Methode und sendBody sind fest je Knoten: n8n wertet sendBody nicht als Ausdruck aus (sonst geht ein Aufruf ohne Inhalt hinaus).
    method = method or ('POST' if post else 'GET'); post = method in ('POST', 'PATCH')
    prm = {'method': method, 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'googleOAuth2Api',
           'options': {'timeout': 20000, 'response': {'response': {'fullResponse': True, 'neverError': True}}}}
    if post: prm.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body) }}'})
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': GOOGLE, 'parameters': prm}
def n8napi(name, p):
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': N8N,
            'parameters': {'method': '={{ $json.method }}', 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'n8nApi',
                           'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body ?? {}) }}',
                           'options': {'timeout': 20000, 'response': {'response': {'fullResponse': True, 'neverError': True}}}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
API = 'https://www.googleapis.com/calendar/v3'

# ---------------- Werkzeug-Workflow ----------------
plan_tool = r"""
// Google_Calendar: benannte Kalender des aufrufenden KI-Mitarbeiters, je Zuordnung mit Recht (Plugin-Tabelle Links).
// Aufrufer und Herkunft liefert das Autonomy Gate geprüft im Feld xforce (Plugin-Vertrag 2); das Plugin liest keine Kerntabellen.
const i = $('Start').first().json, x = i.xforce;
const out = (error) => [{ json: { ok: false, error } }];
if (!x || typeof x !== 'object' || x.version !== 1 || !Number.isSafeInteger(x.memberId)) return out('Kein gültiger Laufkontext.');
const memberId = x.memberId;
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
return [{ json: { ok: true, action, memberId, agentName: String(x.agentName ?? ''), external: x.external === true, targets } }];
"""
prepare_tool = r"""
// Ein Item je Kalender (Lesen) bzw. genau eins (Eintragen); der HTTP-Knoten fragt die Kalender parallel ab.
const p = $('Plan Call').first().json, i = $('Start').first().json;
if (!p.ok) return [{ json: p }];
// Extern (E-Mail-Lauf ohne internen Absender) entscheidet das Autonomy Gate.
const external = p.external === true;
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
  if (s === 404) return 'im verbundenen Google-Konto nicht sichtbar';
  if (s === 401 || s === 400 && /invalid_grant/.test(JSON.stringify(b))) return 'Zugang zum Google Kalender funktioniert gerade nicht';
  if (s === 403) return create ? 'Google erlaubt hier nur das Lesen' : 'im verbundenen Google-Konto nicht sichtbar';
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
    'parameters': {'workflowInputs': {'values': [{'name': n} for n in ['action', 'calendar', 'eventId', 'from', 'to', 'title', 'start', 'end', 'location', 'note', 'mcpContextHeader']] + [{'name': 'xforce', 'type': 'object'}]}}})
tool_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [660, 0]))
tool_nodes.append(code('Plan Call', plan_tool, [880, 0]))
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
for a, b in [('Start', 'Read Links'), ('Read Links', 'Plan Call'), ('Plan Call', 'Prepare Call'), ('Prepare Call', 'Call Google?')]: link(tc, a, b)
tool_nodes.append(code('Refused', 'return [{ json: { ok: false, error: $json.error } }];', [2640, 320]))
link(tc, 'Call Google?', 'Route Action', 'Refused')
link(tc, 'Route Action', 'Google Read', 'Google Write', 'Google Get Event')
link(tc, 'Google Get Event', 'Check Own'); link(tc, 'Check Own', 'Own?')
link(tc, 'Own?', 'Delete?', 'Refused')
link(tc, 'Delete?', 'Google Delete', 'Google Patch')
for n in ['Google Read', 'Google Write', 'Google Delete', 'Google Patch']: link(tc, n, 'Format Result')
tool_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -420], 'parameters': {'width': 820, 'height': 340, 'content':
  "## 📅 Google Calendar\n**Funktion:** Ziel des Werkzeugs `Google_Calendar` (Plugin google-calendar), Aufruf nur über das Autonomy Gate. Aktion `read` (Wirkung Lesen), `create`, `update` oder `delete` (Wirkung Intern).\n\n**Kalender:** die dem aufrufenden KI-Mitarbeiter zugeordneten, je mit Namen und Recht (Tabelle *plugin google-calendar · Links*, höchstens 10). Lesen ohne `calendar` fragt alle parallel ab. Zugang über die eigene Google-Verbindung des Plugins (*plugin google-calendar · Google*, eingerichtet auf der Plugin-Seite).\n\n**Sichtbarkeit:** Läufe aus E-Mails ohne internen Absender sehen nur belegte Zeiten, zusammengeführt und ohne Kalendernamen; sonst Titel, Ort und Zeit je Kalender. Beschreibung und Teilnehmer nie.\n\n**Schreiben:** nur mit Recht *Lesen und Eintragen* in der Zuordnung und Google-Recht *Änderungen an Terminen vornehmen* (oder Inhaber) für das verbundene Konto, ohne Gäste, `sendUpdates=none`. Ändern und Löschen nur bei Terminen mit privatem Merkmal `aiXforce=1` (von AI-XForce angelegt); geprüft direkt vor der Ausführung."}})
tool_wf = {'name': '📅 Google Calendar', 'description': 'Liest und schreibt die zugeordneten Google Kalender eines KI-Mitarbeiters (Plugin google-calendar).', 'nodes': tool_nodes, 'connections': tc,
           'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'all', 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- Plugin-Seite (API) ----------------
# Kalender kommen aus der Liste des verbundenen Google-Kontos (calendarList); Zugriffsrecht und Zeitzone stehen dort, ein weiterer Abruf ist nicht nötig.
plan_api = r"""
// Plugin-Seite: describe, client-set, link-set, link-edit, link-test, link-remove. Aufruf nur über die Portal-Fassade (Header-Auth).
const b = $('Webhook').first().json.body ?? {};
const links = $('Read Links').all().map(x => x.json).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const lc = $('List Calendars').first().json;
const calendars = lc.statusCode === 200 && Array.isArray(lc.body?.items) ? lc.body.items : null;
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
const A = ['describe', 'client-set', 'link-set', 'link-edit', 'link-test', 'link-remove'];
if (!b || typeof b !== 'object' || !A.includes(b.action)) return err(400, 'Ungültige Aktion.');
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const values = b.values && typeof b.values === 'object' ? b.values : {};
""" + G.plan_client_js(SCOPE) + r"""
let memberId, calendarId, name, allow, rowId = null;
const same = (l, m, n) => Number(l.memberId) === m && String(l.name ?? '').toLowerCase() === n.toLowerCase();
const edited = b.action === 'link-edit';
if (b.action !== 'link-set') {
  const row = links.find(l => String(l.id) === String(b.rowId));
  if (!row) return err(404, 'Zuordnung nicht gefunden.');
  if (b.action === 'link-remove') return [{ json: { route: 'remove', rowId: row.id } }];
  rowId = row.id; memberId = Number(row.memberId); calendarId = row.calendarId; name = String(row.name ?? ''); allow = row.allow === 'write' ? 'write' : 'read';
}
if (b.action === 'link-set' || edited) {
  // Beim Bearbeiten bleibt der KI-Mitarbeiter; Name, Kalender und Recht gelten wie beim Zuordnen.
  if (!calendars) return err(409, 'Zuerst die Google-Verbindung oben einrichten.');
  if (!edited) memberId = Number(values.memberId);
  calendarId = String(values.calendarId ?? '').trim(); name = String(values.name ?? '').trim().replace(/\s+/g, ' ');
  allow = values.allow === 'write' ? 'write' : values.allow === 'read' ? 'read' : null;
  if (!edited && !people.some(p => Number(p.memberId) === memberId && String(p.workflowId ?? '').length)) return err(400, 'KI-Mitarbeiter unbekannt.');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(name)) return err(400, 'Name ungültig: bis 40 Zeichen, z. B. „Vertrieb“.');
  if (!allow) return err(400, 'Recht wählen.');
  if (!calendars.some(c => c.id === calendarId)) return err(400, 'Diesen Kalender sieht das verbundene Google-Konto nicht.');
  const own = links.filter(l => Number(l.memberId) === memberId && l.id !== rowId);
  if (edited && own.some(l => same(l, memberId, name))) return err(409, 'Der KI-Mitarbeiter hat schon einen Kalender mit dem Namen „' + name + '“.');
  const twin = own.find(l => l.calendarId === calendarId && !same(l, memberId, name));
  if (twin) return err(409, 'Dieser Kalender ist dem KI-Mitarbeiter schon als „' + twin.name + '“ zugeordnet.');
  if (!edited && !own.some(l => same(l, memberId, name)) && own.length >= """ + str(MAX_CALENDARS) + r""") return err(409, 'Höchstens """ + str(MAX_CALENDARS) + r""" Kalender je KI-Mitarbeiter.');
}
return [{ json: { route: 'test', rowId, edited, memberId, name, allow, calendarId } }];
"""
test_result = r"""
// Recht des verbundenen Kontos aus der Kalenderliste; Meldung aus Sicht der Zuordnung: gewünschtes Recht (allow) gegen Googles Recht (access).
const t = $('Plan Request').first().json, lc = $('List Calendars').first().json;
const cal = (lc.statusCode === 200 && Array.isArray(lc.body?.items) ? lc.body.items : []).find(c => c.id === t.calendarId);
const role = cal?.accessRole ?? null;
const access = role === 'owner' || role === 'writer' ? 'write' : role === 'reader' || role === 'freeBusyReader' ? 'read' : 'none';
const message = access === 'write' ? (t.allow === 'write' ? 'Lesen und Eintragen' : 'Nur Lesen')
  : access === 'read' ? (role === 'freeBusyReader' ? 'Nur frei/belegt' : 'Nur Lesen') + (t.allow === 'write' ? ' – Google erlaubt kein Eintragen' : '')
  : lc.statusCode === 200 ? 'Im verbundenen Google-Konto nicht sichtbar' : 'Google-Verbindung fehlt';
// Bearbeiten und Testen kennen ihre Zeile; Zuordnen ersetzt eine mit demselben Namen.
const existing = t.rowId != null ? { id: t.rowId } : $('Read Links').all().map(x => x.json).find(l => l && Number(l.memberId) === t.memberId && String(l.name ?? '').toLowerCase() === t.name.toLowerCase());
return [{ json: { rowId: existing?.id ?? null, row: { memberId: t.memberId, name: t.name, calendarId: t.calendarId, allow: t.allow, access, timeZone: String(cal?.timeZone ?? '').slice(0, 60), checkedAt: new Date().toISOString(), message } } }];
"""
describe = r"""
// Seite aus drei Bausteinen (Statusliste, Formular, Zeilenliste); das Portal rendert sie generisch.
const reread = n => $(n).isExecuted ? $(n).all().map(x => x.json) : [];
const links = ($('Read Links After').isExecuted ? reread('Read Links After') : $('Read Links').all().map(x => x.json)).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const agents = people.filter(p => { try { return JSON.parse(p.profile || '{}').employeeType !== 'Human'; } catch { return true; } }).filter(p => String(p.workflowId ?? '').length);
const name = id => people.find(p => Number(p.memberId) === Number(id))?.name ?? 'Mitarbeiter ' + id;
const when = v => v ? new Date(v).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }) : '–';
const lc = $('List Calendars').first().json;
const ready = lc.statusCode === 200 && Array.isArray(lc.body?.items);
const ROLE = { owner: 'Inhaber', writer: 'Eintragen', reader: 'Lesen', freeBusyReader: 'nur frei/belegt' };
const calendars = (ready ? lc.body.items : []).filter(c => c && typeof c.id === 'string')
  .sort((a, b) => (b.primary === true) - (a.primary === true) || String(a.summaryOverride ?? a.summary ?? '').localeCompare(String(b.summaryOverride ?? b.summary ?? '')));
const title = c => String(c.summaryOverride || c.summary || c.id).slice(0, 80);
const account = calendars.find(c => c.primary)?.id ?? '';
const calName = id => { const c = calendars.find(x => x.id === id); return c ? title(c) : id; };
// ok: Google erlaubt, was die Zuordnung verlangt; warn: Eintragen gewünscht, Google erlaubt nur Lesen; error: kein Zugriff.
const tone = l => l.access === 'none' || !l.access ? 'error' : l.allow === 'write' && l.access !== 'write' ? 'warn' : 'ok';
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/google-calendar/README.md';
""" + G.sections_js('google-calendar', 'die Google Calendar API') + r"""
const problem = !lc.statusCode ? '' : lc.statusCode === 401 || lc.statusCode === 400 ? 'Anmeldung abgelaufen oder widerrufen: neu verbinden (Schritt 2).' : 'Google antwortet mit HTTP ' + lc.statusCode + '.';
const calendarOptions = calendars.slice(0, 200).map(c => ({ value: c.id, label: title(c) + ' · ' + (ROLE[c.accessRole] ?? c.accessRole ?? '?') }));
const calendarField = { name: 'calendarId', label: 'Kalender', type: 'select', required: true, options: calendarOptions };
const allowField = { name: 'allow', label: 'Recht', type: 'select', required: true, options: [{ value: 'read', label: 'Nur lesen' }, { value: 'write', label: 'Lesen und Eintragen' }] };
const sections = [
  ...googleSections(ready, account, problem),
  ...(ready ? [{ type: 'form', id: 'link', title: 'Kalender zuordnen',
    text: 'KI-Mitarbeiter, einen kurzen Namen (z. B. „Vertrieb“), den Kalender und das Recht wählen. Zur Wahl stehen alle Kalender des verbundenen Google-Kontos, auch abonnierte und per URL importierte. Fehlt einer, ihn in Google Kalender mit diesem Konto teilen oder abonnieren.\nBis zu """ + str(MAX_CALENDARS) + r""" Kalender je KI-Mitarbeiter; unter dem Namen spricht er den Kalender an, gleicher Name ersetzt die Zuordnung. Das Recht legt fest, was er darf, auch wenn Google mehr erlaubt.',
    links: [{ label: 'Google-Kalender-Einstellungen', url: 'https://calendar.google.com/calendar/u/0/r/settings' }],
    fields: [{ name: 'memberId', label: 'KI-Mitarbeiter', type: 'select', required: true, options: agents.map(p => ({ value: String(p.memberId), label: p.name })), ...(agents.length === 1 ? { default: String(agents[0].memberId) } : {}) },
             { name: 'name', label: 'Name', type: 'text', placeholder: 'Vertrieb', required: true },
             calendarField, { ...allowField, default: 'read' }], submit: { label: 'Zuordnen und testen', action: 'link-set' } }] : []),
  { type: 'rows', id: 'links', title: 'Kalender der KI-Mitarbeiter',
    text: 'In der Personalakte des KI-Mitarbeiters unter Fähigkeiten „Google Calendar“ freigeben. Ob er ohne Rückfrage einträgt, bestimmt seine Autonomiestufe. Nach einem Kontowechsel jede Zuordnung einmal testen.',
    columns: [{ key: 'agent', label: 'KI-Mitarbeiter' }, { key: 'name', label: 'Name' }, { key: 'calendar', label: 'Kalender' }, { key: 'allow', label: 'Recht' }, { key: 'checked', label: 'Geprüft' }],
    rows: links.sort((a, b) => name(a.memberId).localeCompare(name(b.memberId)) || String(a.name ?? '').localeCompare(String(b.name ?? ''))).map(l => ({ id: String(l.id), cells: { agent: name(l.memberId), name: l.name || '–', calendar: calName(l.calendarId), allow: l.allow === 'write' ? 'Lesen und Eintragen' : 'Nur lesen', checked: when(l.checkedAt) }, tone: tone(l), status: String(l.message || '–').slice(0, 60),
      ...(ready && calendars.length ? { values: { name: String(l.name ?? ''), calendarId: String(l.calendarId ?? ''), allow: l.allow === 'write' ? 'write' : 'read' } } : {}) })),
    // Ein Formular für alle Zeilen (Portal ab 2026-12-29); ein älteres Portal zeigt den Knopf nicht.
    ...(ready && calendars.length ? { edit: { label: 'Bearbeiten', submit: { label: 'Speichern und testen', action: 'link-edit' },
      fields: [{ name: 'name', label: 'Name', type: 'text', required: true, help: 'Unter diesem Namen spricht der KI-Mitarbeiter den Kalender an.' }, calendarField, allowField] } } : {}),
    actions: [{ label: 'Testen', action: 'link-test' }, { label: 'Entfernen', action: 'link-remove', danger: true }] },
];
const status = !ready ? { label: 'Einrichtung offen', tone: 'warn' } : links.some(l => tone(l) !== 'ok') ? { label: 'Prüfen', tone: 'warn' } : { label: 'Bereit', tone: 'ok' };
const msg = $('Action Message').isExecuted ? $('Action Message').first().json.message : undefined;
return [{ json: { status: 200, body: { version: 1, title: 'Google Kalender', status, sections, ...(msg ? { message: msg } : {}) } } }];
"""
api_nodes, ac = [], {}
api_nodes.append({'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
    'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/google-calendar', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}})
api_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [220, 0]))
api_nodes.append(table('Read Personnel', '{{TABLE:Personnel}}', [440, 0]))
api_nodes.append(code('Plan List', "return [{ json: { url: '" + API + "/users/me/calendarList?minAccessRole=freeBusyReader&maxResults=250&fields=items(id,summary,summaryOverride,accessRole,primary,timeZone)' } }];", [660, 0]))
api_nodes.append(google('List Calendars', [880, 0]))
api_nodes.append(code('Plan Request', plan_api, [1100, 0]))
api_nodes.append({'name': 'Route', 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': [1320, 0], 'parameters': {'rules': {'values': [
    {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
     'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in ['describe', 'test', 'remove', 'client', 'respond']]}, 'options': {}}})
api_nodes.append(n8napi('Save Client', [1540, 500]))
api_nodes.append(code('Check Client', G.CHECK_CLIENT, [1760, 500]))
api_nodes.append(iff('Client Saved?', '={{ $json.saved }}', [1980, 500]))
api_nodes.append(code('Test Result', test_result, [1540, 0]))
api_nodes.append(iff('Existing Link?', '={{ $json.rowId !== null }}', [1760, 0]))
cols = [('memberId', 'number'), ('name', 'string'), ('calendarId', 'string'), ('allow', 'string'), ('access', 'string'), ('timeZone', 'string'), ('checkedAt', 'dateTime'), ('message', 'string')]
def link_cols(): return {'mappingMode': 'defineBelow', 'value': {c: "={{ $('Test Result').first().json.row." + c + " }}" for c, _ in cols}, 'matchingColumns': [],
    'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in cols]}
api_nodes.append({'name': 'Update Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1980, -80],
    'parameters': {'operation': 'update', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Test Result').first().json.rowId }}"}]}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Insert Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1980, 80],
    'parameters': {'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Remove Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1540, 300], 'alwaysOutputData': True,
    'parameters': {'operation': 'deleteRows', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Plan Request').first().json.rowId }}"}]}}})
api_nodes.append(code('Action Message', """const r = $('Plan Request').first().json.route;
const msg = r === 'client' ? '""" + G.CLIENT_MESSAGE + """' : r === 'remove' ? 'Zuordnung entfernt.' : r === 'test' ? ($('Plan Request').first().json.edited ? 'Gespeichert. ' : '') + 'Geprüft: ' + $('Test Result').first().json.row.message + '.' : '';
return [{ json: { message: msg } }];""", [2200, 0]))
api_nodes.append(table('Read Links After', '{{PLUGIN_TABLE:Links}}', [2420, 0]))
api_nodes.append(code('Describe', describe, [2640, 0]))
api_nodes.append({'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': [2860, 0],
    'parameters': {'respondWith': 'json', 'responseBody': '={{ $json.body }}', 'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}}})
for a, b in [('Webhook', 'Read Links'), ('Read Links', 'Read Personnel'), ('Read Personnel', 'Plan List'), ('Plan List', 'List Calendars'), ('List Calendars', 'Plan Request'),
             ('Test Result', 'Existing Link?'), ('Update Link', 'Action Message'), ('Insert Link', 'Action Message'), ('Remove Link', 'Action Message'),
             ('Action Message', 'Read Links After'), ('Read Links After', 'Describe'), ('Describe', 'Respond')]: link(ac, a, b)
link(ac, 'Plan Request', 'Route')
link(ac, 'Route', 'Describe', 'Test Result', 'Remove Link', 'Save Client', 'Respond')
link(ac, 'Save Client', 'Check Client'); link(ac, 'Check Client', 'Client Saved?'); link(ac, 'Client Saved?', 'Action Message', 'Respond')
link(ac, 'Existing Link?', 'Update Link', 'Insert Link')
api_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -460], 'parameters': {'width': 820, 'height': 300, 'content':
  "## 📅 Google Calendar - Seite\n**Funktion:** Seite des Plugins google-calendar im Portal (`POST /webhook/ai-xforce/plugin/google-calendar`, Header-Auth des Portals): `describe`, `client-set`, `link-set`, `link-edit`, `link-test`, `link-remove`.\n\n**Zugang:** eigene Google-Verbindung *plugin google-calendar · Google* (OAuth): `client-set` schreibt Client-ID und Secret per n8n-API in den Zugang, die Anmeldung bei Google erfolgt in n8n (die Seite verlinkt den Zugang). Zur Auswahl stehen die Kalender aus der Kalenderliste des verbundenen Kontos (auch abonnierte); Recht und Zeitzone kommen aus derselben Liste.\n\n**Zuordnung:** Tabelle *plugin google-calendar · Links* (KI-Mitarbeiter, Name, Kalender-ID, gewünschtes Recht, Googles Recht beim letzten Test). `link-set` ersetzt eine Zuordnung mit demselben Namen, `link-edit` ändert Name, Kalender und Recht der gewählten Zeile (`rowId`), der KI-Mitarbeiter bleibt. Läufe werden nicht gespeichert."}})
api_wf = {'name': '📅 Google Calendar - Seite', 'description': 'Seite des Plugins google-calendar: Google-Verbindung (OAuth) und Kalender-Zuordnungen der KI-Mitarbeiter (Plugin-API).', 'nodes': api_nodes, 'connections': ac,
          'settings': {'executionOrder': 'v1', 'saveManualExecutions': False, 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'callerPolicy': 'none'}}

# ---------------- Werkzeug (deklarativ, Plugin-Vertrag 2): den n8n-Knoten baut der Kern ----------------
def param(name, desc, required=False): return {'name': name, 'type': 'string', 'description': desc, **({'required': True} if required else {'default': ''})}
calendar_tool = {'name': 'Google_Calendar', 'workflow': 'Calendar',
  'effect': {'field': 'action', 'map': {'read': 'read', 'create': 'internal', 'update': 'internal', 'delete': 'internal'}, 'default': 'external'},
  'description': 'Liest, erstellt, ändert und löscht Termine in den zugeordneten Google Kalendern.\n\naction=read: Termine bzw. belegte Zeiten eines Zeitraums (höchstens 31 Tage, ohne from/to die nächsten 7 Tage); ohne calendar alle zugeordneten Kalender. action=create: Termin eintragen, ohne Gäste und ohne Benachrichtigung; vorher mit read prüfen, dass der Zeitraum frei ist. action=update/delete: Termin ändern bzw. löschen, nur Termine mit id aus read (von AI-XForce angelegt); bei update nur die zu ändernden Felder angeben. calendar = Name eines zugeordneten Kalenders; ein unbekannter Name liefert die verfügbaren. Zeiten als ISO 8601 mit Uhrzeit. Bei Fragen zur Verfügbarkeit alle verfügbaren Kalender-Werkzeuge prüfen. Erfolg nur melden, wenn die Änderung ausgeführt oder eine Freigabe angelegt wurde. Beschreibung und Teilnehmer werden nie geliefert.',
  'params': [param('action', 'read, create, update oder delete', True), param('calendar', 'Name des Kalenders; bei read leer = alle zugeordneten'), param('eventId', 'update/delete: id des Termins aus read'),
             param('from', 'read: Beginn des Zeitraums, ISO 8601 mit Uhrzeit, z. B. 2026-12-18T08:00:00+01:00; leer = jetzt'), param('to', 'read: Ende des Zeitraums; leer = 7 Tage nach Beginn'),
             param('title', 'create/update: Titel des Termins, kurz und eindeutig'), param('start', 'create/update: Beginn, ISO 8601 mit Uhrzeit'), param('end', 'create/update: Ende, ISO 8601 mit Uhrzeit'),
             param('location', 'create/update: Ort oder Video, sonst leer'), param('note', 'create/update: kurze Notiz im Termin, sonst leer')],
  'display': {'version': 1, 'action': 'den Kalender ändern', 'fields': [{'label': 'Aktion', 'path': 'action'}, {'label': 'Kalender', 'path': 'calendar'}, {'label': 'Termin', 'path': 'eventId'}, {'label': 'Titel', 'path': 'title'}, {'label': 'Beginn', 'path': 'start'}, {'label': 'Ende', 'path': 'end'}, {'label': 'Ort', 'path': 'location'}, {'label': 'Notiz', 'path': 'note'}]}}

bundle = {'format': 1, 'id': 'google-calendar', 'name': 'Google Kalender', 'version': VERSION, 'pluginApi': 2,
  'description': 'Termine im Google Kalender lesen und eintragen; Anmeldung bei Google direkt im Plugin (OAuth). Werkzeug Google Calendar (lesen, eintragen, eigene Termine ändern und löschen); je KI-Mitarbeiter mehrere benannte Kalender mit eigenem Recht.',
  'requires': ['WORKFLOW:Autonomy Gate', 'TABLE:Personnel', 'CREDENTIAL:Portal Header Auth'] + G.REQUIRES,
  'access': {'internet': G.INTERNET, 'coreData': ['Personalakten (Name, Workflow) zur Zuordnung', 'Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)'],
             'notes': ['Eigene Google-Verbindung (OAuth): speichert Client-ID und -Secret als n8n-Zugang über die n8n-API; die Anmeldung bei Google erfolgt in n8n.']},
  'tables': [{'key': 'Links', 'columns': [{'name': c, 'type': {'dateTime': 'date'}.get(t, t)} for c, t in cols]}],
  'credentials': [G.credential(SCOPE)],
  'workflows': [{'key': 'Calendar', 'workflow': tool_wf}, {'key': 'Page', 'workflow': api_wf}],
  'tools': [calendar_tool], 'api': 'Page'}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(bundle, open(OUT, 'w'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tool_nodes), len(api_nodes))
