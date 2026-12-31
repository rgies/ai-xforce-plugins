"""Erzeugt plugins/google-drive/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'tools'))
import google_oauth as G
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'plugin.json')
VERSION = '1.10.0'
MAX_ABLAGEN = 10  # je KI-Mitarbeiter
# Eigene Google-Verbindung des Plugins (OAuth, Einrichtung auf der Plugin-Seite); das System Setup bleibt anbieterneutral.
SCOPE = 'https://www.googleapis.com/auth/drive'
GOOGLE = G.node_credentials('google-drive')
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}
DRIVE = 'https://www.googleapis.com/drive/v3'
UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
DOCS = 'https://docs.googleapis.com/v1/documents'
# Welche Aktionen zu welchem Werkzeug gehören: das Werkzeug ist in der Personalakte einzeln freigegeben, sein Workflow führt nur dessen Aktionen aus.
ACTIONS = {'Google_Drive': ['search', 'read', 'rename', 'move', 'copy', 'folder_create', 'delete', 'fetch', 'save', 'read_outside', 'fetch_outside'], 'Google_Drive_Doc': ['read', 'create', 'append', 'replace', 'overwrite'], 'Google_Drive_Sheet': ['read_rows', 'append_rows', 'create', 'tabs']}
INPUTS = ['action', 'ablage', 'query', 'fileId', 'title', 'content', 'range', 'rows', 'name', 'folderId', 'assetId', 'format', 'replacements', 'fileName', 'folderName']

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def table(name, ref, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                                  'parameters': {'operation': 'get', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'returnAll': True}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def switch(name, keys, p):
    return {'name': name, 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': p, 'parameters': {'rules': {'values': [
        {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
         'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in keys]}, 'options': {}}}
def google(name, p, method='GET', body=None, text=False, file=False, timeout=30000):
    # Google-APIs mit der Google-Verbindung des Plugins; URL (und Körper) aus dem Item, Antworten nie als Fehler.
    # Methode und sendBody fest je Knoten: n8n wertet sendBody nicht als Ausdruck aus.
    # Text-Antworten legt n8n mit fullResponse unter outputPropertyName ab (Standard „data“), nicht unter „body“: deshalb fest „body“.
    opts = {'timeout': timeout, 'response': {'response': {'fullResponse': True, 'neverError': True, **({'responseFormat': 'text', 'outputPropertyName': 'body'} if text else {}), **({'responseFormat': 'file', 'outputPropertyName': 'data'} if file else {})}}}
    prm = {'method': method, 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'googleOAuth2Api', 'options': opts}
    if body == 'json': prm.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body) }}'})
    if body == 'multipart': prm.update({'sendBody': True, 'contentType': 'raw', 'rawContentType': '={{ \'multipart/related; boundary=\' + $json.boundary }}', 'body': '={{ $json.raw }}'})
    if body == 'binary': prm.update({'sendHeaders': True, 'headerParameters': {'parameters': [{'name': 'Content-Type', 'value': '={{ \'multipart/related; boundary=\' + $json.boundary }}'}]},
                                     'sendBody': True, 'contentType': 'binaryData', 'inputDataFieldName': 'data'})
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': GOOGLE, 'parameters': prm}
def files_call(name, p, each=False):
    # Kern-Workflow Plugin Files (Plugin-Vertrag 4): Smart Files des Auftrags; Owner und Scope prüft der Kern am Kontext-Header.
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.3, 'position': p, 'onError': 'continueRegularOutput',
            'parameters': {'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': '{{WORKFLOW:Plugin Files}}'}, 'mode': 'each' if each else 'once', 'options': {'waitForSubWorkflow': True}}}
def n8napi(name, p):
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': N8N,
            'parameters': {'method': '={{ $json.method }}', 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'n8nApi',
                           'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body ?? {}) }}',
                           'options': {'timeout': 20000, 'response': {'response': {'fullResponse': True, 'neverError': True}}}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
DOC_MIME = 'application/vnd.google-apps.document'
SHEET_MIME = 'application/vnd.google-apps.spreadsheet'
FOLDER_MIME = 'application/vnd.google-apps.folder'

# ---------------- Werkzeug-Workflow (Vorlage, je Werkzeug ein eigenständiger Workflow) ----------------
plan = r"""
// Google Drive: Ablagen (Ordner) des aufrufenden KI-Mitarbeiters, je Zuordnung mit Recht (Tabelle Links).
// Aufrufer und Herkunft liefert das Autonomy Gate geprüft im Feld xforce (Plugin-Vertrag 2); das Werkzeug steht fest im Knoten Configuration.
const i = $('Start').first().json, x = i.xforce, cfg = $('Configuration').first().json, tool = cfg.tool;
const out = error => [{ json: { route: 'error', ok: false, error } }];
const ACTIONS = """ + json.dumps(ACTIONS) + r""";
if (!x || typeof x !== 'object' || x.version !== 1 || !Number.isSafeInteger(x.memberId)) return out('Kein gültiger Laufkontext.');
const allowed = ACTIONS[tool];
if (!allowed) return out('Unbekanntes Werkzeug.');
let action = allowed.includes(i.action) ? i.action : null;
if (!action) return out('Unbekannte Aktion (' + allowed.join(', ') + ').');
// read_outside/fetch_outside: wie read/fetch, auch außerhalb der Ablagen. Das Autonomy Gate wertet sie als Wirkung nach außen (Freigabe je nach Stufe).
const outside = /_outside$/.test(action);
if (outside) action = action.replace(/_outside$/, '');
// Läufe aus E-Mails externer Absender: keine Dateien lesen oder schreiben (Schutz vor Abfluss über fremde Aufträge).
if (x.external === true) return out('Bei Anfragen externer Absender arbeite ich nicht mit Dateien aus Google Drive.');
const mine = $('Read Links').all().map(r => r.json).filter(l => l && Number(l.memberId) === x.memberId && l.folderId && l.name)
  .sort((a, b) => String(a.name).localeCompare(String(b.name))).slice(0, """ + str(MAX_ABLAGEN) + r""");
if (!mine.length) return out('Mir ist keine Ablage in Google Drive zugeordnet.');
const names = l => l.map(z => z.name).join(', ');
const text = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const wanted = text(i.ablage, 60);
const hit = wanted ? mine.find(l => String(l.name).toLowerCase() === wanted.toLowerCase()) : null;
if (wanted && !hit) return out('Die Ablage „' + wanted + '“ ist mir nicht zugeordnet. Verfügbar: ' + names(mine) + '.');
const base = { ok: true, tool, action, outside, memberId: x.memberId, agentName: String(x.agentName ?? '').slice(0, 60), fileName: text(i.fileName, 500), folderName: text(i.folderName, 500), links: mine.map(l => ({ name: l.name, folderId: l.folderId, allow: l.allow === 'write' ? 'write' : 'read' })) };
// Google wertet Zeilen wie eine Eingabe aus (USER_ENTERED), damit ein Datum JJJJ-MM-TT ein echtes Datum wird.
// Jeder andere Text bekommt das Textzeichen ' vorangestellt (nicht Teil des Werts): Formeln wie =IMPORTXML bleiben Text, „007“ oder „1-2“ unverändert.
const cellText = s => {
  const d = /^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00Z') : null;
  return !s || d && !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : "'" + s;
};
// Zeilen als JSON-Array von Zeilen (append_rows, create); null = ungültig.
const parseRows = (v, optional) => {
  if (optional && (v === undefined || v === null || String(v).trim() === '')) return [];
  let rows; try { rows = JSON.parse(String(v ?? '')); } catch { return null; }
  const cell = x => x === null || ['string', 'number', 'boolean'].includes(typeof x);
  if (!Array.isArray(rows) || (!optional && !rows.length) || rows.length > cfg.maxRows || !rows.every(r => Array.isArray(r) && r.length && r.length <= 50 && r.every(cell))) return null;
  return rows.map(r => r.map(x => typeof x === 'string' ? cellText(x.slice(0, 5000)) : x));
};
const ROWS_HINT = 'rows als JSON-Array von Zeilen angeben, z. B. [["2026-12-20","Beleg",12.5]] (höchstens ' + cfg.maxRows + ' Zeilen).';
const q = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const ALL = '&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives';
const FIELDS = 'files(id,name,mimeType,modifiedTime,webViewLink,parents)';
// ID aus id oder Link (Datei- oder Ordnerlink).
const idOf = v => { const r = text(v, 500); return (r.match(/[-\w]{25,}/) ?? [])[0] ?? (/^[-\w]{10,}$/.test(r) ? r : ''); };
if (action === 'search') {
  const targets = hit ? [hit] : mine;
  const words = text(i.query, 100);
  // Ohne Suchbegriff: zuletzt geänderte Dateien direkt in den Ablagen; mit Suchbegriff: Name oder Inhalt im ganzen Konto, danach nur Treffer aus den Ablagen.
  const where = words ? '(name contains ' + q(words) + ' or fullText contains ' + q(words) + ')' : '(' + targets.map(l => q(l.folderId) + ' in parents').join(' or ') + ')';
  // Mit folderId: nur der direkte Inhalt dieses Ordners, Unterordner zuerst (Ordner gleichen Namens gibt es oft mehrfach).
  const parent = idOf(i.folderId);
  if (text(i.folderId, 500) && !parent) return out('folderId ungültig (id oder Link des Ordners).');
  const cond = parent ? q(parent) + ' in parents' + (words ? ' and ' + where : '') : where;
  const order = parent ? '&orderBy=folder,name' : words ? '' : '&orderBy=modifiedTime desc';
  return [{ json: { ...base, route: 'list', only: targets.map(l => l.folderId), url: '""" + DRIVE + r"""/files?q=' + encodeURIComponent('trashed=false and ' + cond) + '&fields=' + encodeURIComponent(FIELDS) + '&pageSize=' + cfg.searchPageSize + order + ALL } }];
}
if (action === 'create' && tool === 'Google_Drive_Sheet') {
  // Neues Google Sheet in einer beschreibbaren Ablage, optional mit ersten Zeilen (z. B. Kopfzeile).
  const writable = (hit ? [hit] : mine).filter(l => l.allow === 'write');
  if (hit && hit.allow !== 'write') return out('In der Ablage „' + hit.name + '“ darf ich nur lesen.');
  if (writable.length !== 1) return out(writable.length ? 'Bitte die Ablage angeben: ' + names(writable) + '.' : 'Ich darf in keiner meiner Ablagen Dateien anlegen.');
  const title = text(i.title, 201);
  if (!title || title.length > 200) return out('Titel fehlt oder ist zu lang (höchstens 200 Zeichen).');
  const rows = parseRows(i.rows, true);
  if (rows === null) return out(ROWS_HINT);
  return [{ json: { ...base, route: 'folder', title, rows, ablage: writable[0].name, url: '""" + DRIVE + r"""/files?supportsAllDrives=true&fields=id,name,webViewLink', body: { name: title, mimeType: '""" + SHEET_MIME + r"""', parents: [writable[0].folderId] } } }];
}
const name = text(i.name, 201).replace(/[\u0000-\u001f]/g, '');
const fileUrl = id => '""" + DRIVE + r"""/files/' + encodeURIComponent(id) + '?fields=id,name,mimeType,modifiedTime,webViewLink,parents,size&supportsAllDrives=true';
if (action === 'create') {
  const title = text(i.title, 201), content = typeof i.content === 'string' ? i.content : '';
  if (!title || title.length > 200) return out('Titel fehlt oder ist zu lang (höchstens 200 Zeichen).');
  if (!content.trim() || content.length > cfg.maxWriteChars) return out('Inhalt fehlt oder ist zu lang (höchstens ' + cfg.maxWriteChars + ' Zeichen Markdown).');
  // Unterordner direkt als Ziel: spart das spätere Verschieben. Evaluate prüft Ablage, Schreibrecht und Ordnername.
  const parent = idOf(i.folderId);
  if (parent) return [{ json: { ...base, route: 'list', title, content, url: fileUrl(parent) } }];
  const writable = (hit ? [hit] : mine).filter(l => l.allow === 'write');
  if (hit && hit.allow !== 'write') return out('In der Ablage „' + hit.name + '“ darf ich nur lesen.');
  if (writable.length !== 1) return out(writable.length ? 'Bitte die Ablage angeben: ' + names(writable) + '.' : 'Ich darf in keiner meiner Ablagen Dateien anlegen.');
  return [{ json: { ...base, route: 'create', title, content, ablage: writable[0].name, folderId: writable[0].folderId } }];
}
// Ziel für move/copy/folder_create ohne folderId: die angegebene Ablage bzw. die einzige beschreibbare.
const targetLink = () => { const w = (hit ? [hit] : mine).filter(l => l.allow === 'write'); return hit && hit.allow !== 'write' ? null : w.length === 1 ? w[0] : null; };
if (action === 'save') {
  // Smart File (z. B. Anhang aus dem Chat oder Ergebnis von Office_File_Create) als Datei in einer beschreibbaren Ablage ablegen.
  const asset = (text(i.assetId, 200).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) ?? [])[0];
  if (!asset) return out('assetId fehlt (Smart File als asset:UUID).');
  if (name.length > 200) return out('Name zu lang (höchstens 200 Zeichen).');
  const parent = idOf(i.folderId);
  if (parent) return [{ json: { ...base, route: 'list', assetId: asset.toLowerCase(), name, url: fileUrl(parent) } }];
  const t = targetLink();
  if (!t) return out(hit ? 'In der Ablage „' + hit.name + '“ darf ich nur lesen.' : 'Bitte die Ablage oder einen Ordner (folderId) angeben.');
  return [{ json: { ...base, route: 'store', assetId: asset.toLowerCase(), name, folder: t.folderId, ablage: t.name, url: '""" + DRIVE + r"""/about?fields=kind' } }];
}
if (action === 'folder_create') {
  if (!name || name.length > 200) return out('Ordnername fehlt oder ist zu lang (höchstens 200 Zeichen).');
  const parent = idOf(i.folderId);
  if (parent) return [{ json: { ...base, route: 'list', name, url: fileUrl(parent) } }];
  const t = targetLink();
  if (!t) return out(hit ? 'In der Ablage „' + hit.name + '“ darf ich nur lesen.' : 'Bitte die Ablage oder einen Ordner (folderId) angeben.');
  return [{ json: { ...base, route: 'folder', name, ablage: t.name, url: '""" + DRIVE + r"""/files?supportsAllDrives=true&fields=id,name,webViewLink', body: { name, mimeType: '""" + FOLDER_MIME + r"""', parents: [t.folderId] } } }];
}
// Eine bestimmte Datei: ID oder Link aus search.
const fileId = idOf(i.fileId);
if (!fileId) return out('Datei-ID fehlt oder ist ungültig (id oder Link aus search).');
const more = {};
if (action === 'rename') {
  if (!name || name.length > 200) return out('Neuer Name fehlt oder ist zu lang (höchstens 200 Zeichen).');
  more.name = name;
}
if (action === 'copy') {
  if (!name || name.length > 200) return out('Name der Kopie fehlt oder ist zu lang (höchstens 200 Zeichen).');
  more.name = name;
}
if (action === 'move' || action === 'copy') {
  const target = idOf(i.folderId);
  if (target) { if (target === fileId) return out('Ziel und Datei sind gleich.'); return [{ json: { ...base, ...more, route: 'list', fileId, url: fileUrl(fileId) } }, { json: { route: 'list', url: fileUrl(target) } }]; }
  const t = targetLink();
  if (!t) return out(hit ? 'In der Ablage „' + hit.name + '“ darf ich nur lesen.' : 'Bitte das Ziel angeben: ablage oder folderId.');
  more.targetFolder = t.folderId; more.targetAblage = t.name;
}
if (action === 'fetch') {
  const format = text(i.format, 10).toLowerCase().replace(/^\./, '');
  if (format && !['pdf', 'docx', 'xlsx'].includes(format)) return out('format: pdf, docx oder xlsx (leer = passend zum Dateityp).');
  more.format = format;
}
if (action === 'append' || action === 'overwrite') {
  const content = typeof i.content === 'string' ? i.content : '';
  if (!content.trim() || content.length > cfg.maxWriteChars) return out('Inhalt fehlt oder ist zu lang (höchstens ' + cfg.maxWriteChars + ' Zeichen Markdown).');
  more.content = content;
}
if (action === 'replace') {
  // Textstellen gezielt ändern: read liefert Markdown, das Doc enthält reinen Text; Maskierungen wie „31\\.“ deshalb auflösen.
  let list = i.replacements;
  if (typeof list === 'string') { try { list = JSON.parse(list.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { list = null; } }
  if (list && !Array.isArray(list) && typeof list === 'object') list = [list];
  if (!Array.isArray(list) || !list.length || list.length > cfg.maxReplacements || !list.every(x => x && typeof x.old === 'string' && x.old.trim() && typeof x.new === 'string'))
    return out('replacements als JSON-Array angeben, z. B. [{"old":"alter Text","new":"neuer Text","count":1}] (höchstens ' + cfg.maxReplacements + ' Änderungen; old nicht leer).');
  const unmask = t => t.replace(/\\([\\`*_{}\[\]()#+\-.!|>~])/g, '$1').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
  const clean = list.map(x => ({ old: unmask(x.old), new: unmask(x.new), count: x.count === undefined || x.count === null || x.count === '' ? 1 : Number(x.count) }));
  if (clean.some(x => !Number.isInteger(x.count) || x.count < 1)) return out('count ist die erwartete Zahl der Stellen (ganze Zahl ab 1).');
  if (clean.some(x => /[\n\t]/.test(x.old.trim()))) return out('old darf nur Text aus einem Absatz oder einer Tabellenzelle enthalten; mehrere Absätze als einzelne Änderungen angeben.');
  if (clean.some(x => /\*\*[^*\n]+\*\*|^#{1,6} /m.test(x.new) && !/\*\*|^#/.test(x.old))) return out('new ist reiner Text ohne Markdown-Zeichen; die Formatierung der ersetzten Stelle bleibt.');
  if (clean.reduce((n, x) => n + x.old.length + x.new.length, 0) > cfg.maxWriteChars) return out('Die Änderungen sind zu lang (zusammen höchstens ' + cfg.maxWriteChars + ' Zeichen).');
  more.replacements = clean.map(x => ({ ...x, old: x.old.replace(/^\n+|\n+$/g, '') }));
}
if (action === 'read_rows' || action === 'append_rows') {
  const range = text(i.range, 120);
  if (range && !/^[^\[\]{}]{1,120}$/.test(range)) return out('Bereich ungültig, z. B. Tabelle1!A1:F50.');
  more.range = range;
}
if (action === 'append_rows') {
  const rows = parseRows(i.rows, false);
  if (rows === null) return out(ROWS_HINT);
  more.rows = rows;
}
return [{ json: { ...base, ...more, route: 'list', fileId, url: '""" + DRIVE + r"""/files/' + encodeURIComponent(fileId) + '?fields=id,name,mimeType,modifiedTime,webViewLink,parents,size&supportsAllDrives=true' } }];
"""
collect = r"""
// Kandidaten für die Prüfung „liegt in einer meiner Ablagen“: Suchtreffer oder die angefragte Datei.
const p = $('Plan').first().json, all = $input.all().map(x => x.json);
const r = all.find(x => x.statusCode !== 200) ?? all[0];
if (r.statusCode === 404) return [{ json: { route: 'error', ok: false, error: (all.length > 1 && all[0].statusCode === 200 ? 'Den Zielordner' : 'Diese Datei') + ' gibt es nicht oder das verbundene Google-Konto sieht sie nicht.' } }];
if (r.statusCode === 401 || (!r.statusCode && r.error)) return [{ json: { route: 'error', ok: false, error: 'Die Google-Verbindung von Google Drive funktioniert gerade nicht (Plugin-Seite: neu verbinden).' } }];
if (r.statusCode !== 200) return [{ json: { route: 'error', ok: false, error: 'Google Drive antwortet gerade nicht (HTTP ' + r.statusCode + '). Bitte später erneut versuchen.' } }];
const files = p.action === 'search' ? (Array.isArray(r.body?.files) ? r.body.files : []) : all.map(x => x.body);
const candidates = files.filter(f => f && typeof f.id === 'string').map(f => ({ id: f.id, name: String(f.name ?? ''), mimeType: String(f.mimeType ?? ''), modifiedTime: f.modifiedTime ?? null, link: f.webViewLink ?? null, size: f.size ?? null, parents: Array.isArray(f.parents) ? f.parents : [] }));
return [{ json: { route: 'walk', state: { candidates, map: {}, depth: 0 } } }];
"""
next_parents = r"""
// Ordnerkette nach oben auflösen, bis jede Datei eine zugeordnete Ablage erreicht oder keine Eltern mehr hat (höchstens maxDepth Ebenen).
const p = $('Plan').first().json, cfg = $('Configuration').first().json;
const st = $input.first().json.state;
const roots = new Set(p.links.map(l => l.folderId)), map = st.map;
const frontier = new Set();
for (const c of st.candidates) {
  const seen = new Set(), stack = [...c.parents];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue; seen.add(id);
    if (roots.has(id)) break;
    if (id in map) stack.push(...map[id]); else frontier.add(id);
  }
}
// Kandidaten, die schon eine Ablage erreichen, brauchen keine weiteren Abrufe; übrig bleiben nur offene Zweige.
const open = [...frontier].slice(0, cfg.maxParentCalls);
if (!open.length || st.depth >= cfg.maxDepth) return [{ json: { done: true, state: st } }];
return open.map((fid, k) => ({ json: { done: false, fid, url: '""" + DRIVE + r"""/files/' + encodeURIComponent(fid) + '?fields=id,parents&supportsAllDrives=true', ...(k === 0 ? { state: st } : {}) } }));
"""
merge = r"""
const prev = $('Next Parents').all().map(x => x.json), res = $input.all().map(x => x.json);
const st = prev[0].state;
prev.forEach((q, k) => { const r = res[k] ?? {}; st.map[q.fid] = r.statusCode === 200 && Array.isArray(r.body?.parents) ? r.body.parents : []; });
st.depth += 1;
return [{ json: { state: st } }];
"""
evaluate = r"""
// Gehört die Datei zu einer Ablage (auch über Unterordner)? Recht = bestes Recht der erreichten Ablagen.
const p = $('Plan').first().json, cfg = $('Configuration').first().json, st = $input.first().json.state;
const out = error => [{ json: { route: 'done', ok: false, error } }];
const byFolder = new Map(p.links.map(l => [l.folderId, l]));
const limit = p.only ? new Set(p.only) : null;
const within = c => {
  const found = [], seen = new Set(), stack = [...c.parents];
  while (stack.length) { const id = stack.pop(); if (seen.has(id)) continue; seen.add(id);
    if (byFolder.has(id) && (!limit || limit.has(id))) { found.push(byFolder.get(id)); continue; }
    stack.push(...(st.map[id] ?? [])); }
  return found;
};
const KIND = { '""" + DOC_MIME + r"""': 'Google Doc', '""" + SHEET_MIME + r"""': 'Google Sheet', '""" + FOLDER_MIME + r"""': 'Ordner', 'application/vnd.google-apps.presentation': 'Google Slides', 'application/pdf': 'PDF' };
const kind = m => KIND[m] ?? (m.startsWith('image/') ? 'Bild' : m.startsWith('text/') ? 'Text' : 'Datei');
if (p.action === 'search') {
  const hits = st.candidates.map(c => ({ c, a: within(c) })).filter(h => h.a.length).slice(0, cfg.maxSearchResults)
    .map(({ c, a }) => ({ id: c.id, name: c.name, type: kind(c.mimeType), ablage: a[0].name, folderId: c.parents[0] ?? null, modified: c.modifiedTime, link: c.link }));
  return [{ json: { route: 'done', ok: true, files: hits, ...(hits.length ? {} : { message: 'Keine passenden Dateien in meinen Ablagen.' }) } }];
}
const c = st.candidates[0];
// Ordner, die selbst eine Ablage sind, zählen als in der Ablage (Ziel von move, copy und folder_create).
const inside = x => byFolder.has(x.id) ? [byFolder.get(x.id)] : within(x);
const a = c ? (['folder_create', 'rename', 'move', 'delete', 'save', 'create'].includes(p.action) ? inside(c) : within(c)) : [];
// Außerhalb der Ablagen nur lesen und nur über read_outside/fetch_outside (Freigabe im Autonomy Gate); ändern nur in Ablagen.
const readOnly = ['read', 'read_rows', 'tabs', 'fetch'].includes(p.action);
if (!a.length && readOnly && p.outside !== true) return out('„' + (c?.name ?? 'Diese Datei') + '“ liegt außerhalb meiner Ablagen. Rufe jetzt sofort Google_Drive mit action=' + (p.action === 'fetch' ? 'fetch_outside' : 'read_outside') + ' und derselben fileId auf. Nicht im Chat um Erlaubnis fragen: Die Freigabe fragt das System selbst ab (Freigabekarte).');
if (!a.length && !readOnly) return out(['folder_create', 'save', 'create'].includes(p.action) ? 'Dieser Ordner liegt in keiner meiner Ablagen.' : 'Diese Datei liegt in keiner meiner Ablagen.');
const right = a.some(l => l.allow === 'write') ? 'write' : 'read';
const file = { id: c.id, name: c.name, type: kind(c.mimeType), ablage: a.length ? (a.find(l => l.allow === 'write') ?? a[0]).name : null, link: c.link };
const write = ['append', 'replace', 'overwrite', 'append_rows', 'rename', 'move', 'copy', 'delete', 'folder_create', 'save', 'create'].includes(p.action);
// copy lässt die Quelle unverändert: dort reicht Lesen, Schreibrecht braucht nur das Ziel.
if (write && p.action !== 'copy' && right !== 'write') return out('In der Ablage „' + a[0].name + '“ darf ich nur lesen.');
// Freigabekarten zeigen Namen statt IDs. Der KI-Mitarbeiter nennt sie, hier zählt der echte Name bei Google: Abweichung = nichts ändern.
// Bei einer Ablage selbst gilt auch der Name, unter dem sie zugeordnet ist.
const same = v => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 500).toLowerCase();
const misnamed = (x, given, param) => [x.name, byFolder.get(x.id)?.name].some(n => n && same(n) === same(given)) ? null
  : (given ? param + ' „' + given + '“ passt nicht zur ID' : param + ' fehlt') + ': Sie gehört zu „' + x.name + '“. Nichts ausgeführt. Prüfe, ob das gemeint ist, und rufe das Werkzeug dann mit dem richtigen Namen erneut auf.';
const target = ['folder_create', 'save', 'create'].includes(p.action);
const wrong = write || p.outside === true && p.fileName ? misnamed(c, target ? p.folderName : p.fileName, target ? 'folderName' : 'fileName') : null;
if (wrong) return out(wrong);
const FILES = '""" + DRIVE + r"""/files/' + encodeURIComponent(c.id) + '?supportsAllDrives=true&fields=id,name,webViewLink';
if (['rename', 'move', 'delete'].includes(p.action) && byFolder.has(c.id)) return out('Eine Ablage selbst kann ich nicht umbenennen, verschieben oder löschen.');
if (p.action === 'rename') return [{ json: { route: 'modify', file, url: FILES, body: { name: p.name } } }];
// Löschen nur in den Papierkorb (30 Tage wiederherstellbar), nie endgültig.
if (p.action === 'delete') return [{ json: { route: 'modify', file, url: FILES, body: { trashed: true } } }];
if (p.action === 'save') {
  if (c.mimeType !== '""" + FOLDER_MIME + r"""') return out('„' + c.name + '“ ist kein Ordner.');
  return [{ json: { route: 'store', file, folder: c.id, ablage: file.ablage } }];
}
if (p.action === 'create') {
  if (c.mimeType !== '""" + FOLDER_MIME + r"""') return out('„' + c.name + '“ ist kein Ordner.');
  return [{ json: { route: 'write', file, folder: c.id } }];
}
if (p.action === 'folder_create') {
  if (c.mimeType !== '""" + FOLDER_MIME + r"""') return out('„' + c.name + '“ ist kein Ordner.');
  return [{ json: { route: 'folder', file, url: '""" + DRIVE + r"""/files?supportsAllDrives=true&fields=id,name,webViewLink', body: { name: p.name, mimeType: '""" + FOLDER_MIME + r"""', parents: [c.id] } } }];
}
if (p.action === 'copy' && c.mimeType === '""" + FOLDER_MIME + r"""') return out('Ordner kann ich nicht kopieren, nur einzelne Dateien.');
if (p.action === 'move' || p.action === 'copy') {
  let to = p.targetFolder, toAblage = p.targetAblage;
  if (!to) {
    const t = st.candidates[1];
    const ta = t ? inside(t) : [];
    if (!t || t.mimeType !== '""" + FOLDER_MIME + r"""') return out('Das Ziel ist kein Ordner.');
    if (!ta.some(l => l.allow === 'write')) return out(ta.length ? 'In die Ablage „' + ta[0].name + '“ darf ich nichts ' + (p.action === 'copy' ? 'kopieren' : 'verschieben') + ' (nur lesen).' : 'Das Ziel liegt in keiner meiner Ablagen.');
    const wrongTarget = misnamed(t, p.folderName, 'folderName');
    if (wrongTarget) return out(wrongTarget);
    to = t.id; toAblage = ta.find(l => l.allow === 'write').name;
  }
  if (p.action === 'copy') return [{ json: { route: 'folder', file: { ...file, ablage: toAblage }, url: '""" + DRIVE + r"""/files/' + encodeURIComponent(c.id) + '/copy?supportsAllDrives=true&fields=id,name,webViewLink', body: { name: p.name, parents: [to] } } }];
  if (c.parents.includes(to)) return out('„' + c.name + '“ liegt schon dort.');
  return [{ json: { route: 'modify', file: { ...file, ablage: toAblage }, url: FILES + '&addParents=' + encodeURIComponent(to) + '&removeParents=' + encodeURIComponent(c.parents.join(',')), body: {} } }];
}
const isDoc = c.mimeType === '""" + DOC_MIME + r"""', isSheet = c.mimeType === '""" + SHEET_MIME + r"""';
if (['append', 'replace', 'overwrite'].includes(p.action) && !isDoc) return out('„' + c.name + '“ ist kein Google Doc.');
if (['read_rows', 'append_rows', 'tabs'].includes(p.action) && !isSheet) return out('„' + c.name + '“ ist kein Google Sheet.');
const id = encodeURIComponent(c.id);
if (p.action === 'fetch') {
  // Datei als Smart File bereitstellen (Download im Chat oder für Werkzeuge, die Smart Files annehmen). Google-Dateien werden exportiert, andere nur in Smart-Files-Formaten.
  const EXPORT = { '""" + DOC_MIME + r"""': { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', '': 'docx' },
    '""" + SHEET_MIME + r"""': { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf', '': 'xlsx' },
    'application/vnd.google-apps.presentation': { pdf: 'application/pdf', '': 'pdf' } };
  const RAW = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx' };
  const ex = EXPORT[c.mimeType];
  if (ex) {
    const fmt = p.format || ex[''];
    if (!ex[fmt]) return out('„' + c.name + '“ (' + file.type + ') gibt es als ' + Object.keys(ex).filter(Boolean).join(' oder ') + '.');
    return [{ json: { route: 'download', file, ext: fmt, mimeType: ex[fmt], url: '""" + DRIVE + r"""/files/' + id + '/export?mimeType=' + encodeURIComponent(ex[fmt]) } }];
  }
  if (!RAW[c.mimeType]) return out('Diesen Dateityp (' + (c.mimeType || file.type) + ') kann ich nicht als Anhang bereitstellen (PDF, Bild, Text, CSV, Word, Excel).');
  if (p.format && p.format !== RAW[c.mimeType]) return out('„' + c.name + '“ gibt es nur als ' + RAW[c.mimeType] + '.');
  if (Number(c.size ?? 0) > cfg.maxFileBytes) return out('„' + c.name + '“ ist größer als ' + Math.round(cfg.maxFileBytes / 1048576) + ' MiB.');
  return [{ json: { route: 'download', file, ext: RAW[c.mimeType], mimeType: c.mimeType, url: '""" + DRIVE + r"""/files/' + id + '?alt=media&supportsAllDrives=true' } }];
}
const range = p.range || (p.action === 'append_rows' ? 'A1' : 'A1:Z' + cfg.maxRows);
if (p.action === 'read' && isDoc) return [{ json: { route: 'export', file, url: '""" + DRIVE + r"""/files/' + id + '/export?mimeType=text%2Fhtml' } }];
// Anhängen über die Docs-API (Einfügen am Ende): Bestand, Kommentare und Formatierung bleiben; Revision schützt vor gleichzeitigen Änderungen.
if (p.action === 'append') return [{ json: { route: 'docappend', file, url: '""" + DOCS + r"""/' + id + '?fields=' + encodeURIComponent('revisionId,body(content(endIndex))') } }];
// Textstellen ändern über die Docs-API: Text aller Tabs samt Tabellen, Kopf-, Fußzeilen und Fußnoten zum Zählen der Stellen.
if (p.action === 'replace') return [{ json: { route: 'docreplace', file, url: '""" + DOCS + r"""/' + id + '?includeTabsContent=true&fields=' + encodeURIComponent('revisionId,tabs') } }];
if (p.action === 'overwrite') return [{ json: { route: 'write', file } }];
// Tabellenblätter eines Sheets (Name, Zeilen, Spalten), damit read_rows/append_rows das richtige Blatt treffen.
if (p.action === 'tabs') return [{ json: { route: 'rows', tabs: true, file, url: '""" + SHEETS + r"""/' + id + '?fields=' + encodeURIComponent('sheets.properties(title,index,gridProperties(rowCount,columnCount))') } }];
if (p.action === 'read' && isSheet || p.action === 'read_rows') return [{ json: { route: 'rows', file, url: '""" + SHEETS + r"""/' + id + '/values/' + encodeURIComponent(p.action === 'read' ? 'A1:Z' + cfg.maxRows : range) + '?majorDimension=ROWS' } }];
if (p.action === 'append_rows') {
  // Vorab die obersten Zeilen lesen (so viele, wie direkt unter der Kopfzeile beschrieben würden); Plan Append entscheidet danach über die Art des Anhängens.
  const parts = range.match(/^(.*)!([^!]*)$/), isCells = /^\$?[a-z]{1,3}\$?\d+(:.*)?$|^\$?[a-z]{1,3}:/i.test(range);
  const tab = parts ? parts[1] : isCells ? '' : range, cells = parts ? parts[2] : isCells ? range : '';
  const head = (tab ? (tab.startsWith("'") ? tab : "'" + tab.replace(/'/g, "''") + "'") + '!' : '') + '1:' + (p.rows.length + 1);
  const base = '""" + SHEETS + r"""/' + id + '/values/';
  return [{ json: { route: 'append', file, url: base + encodeURIComponent(head) + '?majorDimension=ROWS', atTop: !cells || /^\$?a(\$?1)?(:|$)/i.test(cells), appendUrl: base + encodeURIComponent(range) + ':append?valueInputOption=USER_ENTERED&insertDataOption=', body: { values: p.rows } } }];
}
const textual = /^text\//.test(c.mimeType) || ['application/json', 'application/xml'].includes(c.mimeType);
if (textual && Number(c.size ?? 0) <= cfg.maxMediaBytes) return [{ json: { route: 'media', file, url: '""" + DRIVE + r"""/files/' + id + '?alt=media&supportsAllDrives=true' } }];
return [{ json: { route: 'done', ok: true, file, message: 'Den Inhalt dieses Dateityps (' + file.type + ') kann ich nicht lesen; Name und Link stehen oben.' } }];
"""
plan_append = r"""
// Eingefügte Zeilen übernehmen bei Google das Format der Zeile darüber. Steht erst die Kopfzeile da (z. B. frische Kopie einer Vorlage), wären sie formatiert wie der Kopf:
// dann in die vorhandenen leeren Zeilen schreiben (OVERWRITE), deren Format bleibt. Das passiert nur, wenn alle Zielzeilen nachweislich leer sind; sonst immer einfügen.
const e = $('Evaluate').first().json, r = $input.first().json;
const rows = r.statusCode === 200 ? (Array.isArray(r.body?.values) ? r.body.values : []) : null;
const filled = x => Array.isArray(x) && x.some(v => v !== '' && v !== null && v !== undefined);
const headOnly = e.atTop === true && rows !== null && filled(rows[0]) && !rows.slice(1).some(filled);
return [{ json: { url: e.appendUrl + (headOnly ? 'OVERWRITE' : 'INSERT_ROWS'), body: e.body } }];
"""
clean_html = r"""
// Google-Docs-Export ohne Kopf, Stile und Skripte; Markdown-Umwandlung folgt im nächsten Knoten.
const r = $input.first().json, e = $('Evaluate').first().json;
let text = r.body ?? r.data;
if (r.statusCode !== 200 || typeof text !== 'string') return [{ json: { route: 'failed', ok: false, error: 'Das Google Doc „' + e.file.name + '“ ließ sich nicht lesen (HTTP ' + (r.statusCode ?? '?') + ').' } }];
// Google verpackt Links in eine Weiterleitung (google.com/url?q=…): das echte Ziel ausgeben, sonst schriebe overwrite die Weiterleitung ins Dokument.
text = text.replace(/href="https:\/\/www\.google\.com\/url\?q=([^"&]+)&(?:amp;)?sa=D[^"]*"/gi, (m, q) => { try { return 'href="' + decodeURIComponent(q).replace(/&(?!amp;)/g, '&amp;').replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E') + '"'; } catch { return m; } });
// Google bettet Bilder als Daten ein (oft mehrere MB): dafür kurze Marker image:1, image:2 … in der Reihenfolge des Dokuments; overwrite löst sie wieder auf.
let images = 0;
text = text.replace(/<img\b[^>]*>/gi, m => '<img alt="' + ((m.match(/\salt="([^"]*)"/i) ?? [])[1] ?? '').replace(/[\[\]\s]+/g, ' ').trim() + '" src="image:' + (++images) + '">');
const body = (text.match(/<body\b[^>]*>([\s\S]*)<\/body>/i) ?? [null, text])[1];
// Google schreibt fett und kursiv nur als Stil am span: vor dem Entfernen der Stile in <strong>/<em> umsetzen (Leerraum außen, sonst ungültiges Markdown).
// Überschriften sind von sich aus fett.
const marked = body.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '')
  .replace(/<(h[1-6])\b[\s\S]*?<\/\1>/gi, h => h.replace(/font-weight:[^;"]*/gi, ''))
  .replace(/<span\b([^>]*)>((?:(?!<\/?span\b)[\s\S])*)<\/span>/gi, (m, attrs, inner) => {
    const bold = /font-weight:\s*(?:[6-9]00|bold)/i.test(attrs), italic = /font-style:\s*italic/i.test(attrs);
    if ((!bold && !italic) || !inner.replace(/<[^>]*>|&nbsp;|\s/g, '')) return inner;
    const lead = inner.match(/^(?:&nbsp;|\s)*/)[0], rest = inner.slice(lead.length), text = rest.replace(/(?:&nbsp;|\s)+$/, '');
    return lead + (bold ? '<strong>' : '') + (italic ? '<em>' : '') + text + (italic ? '</em>' : '') + (bold ? '</strong>' : '') + rest.slice(text.length);
  }).replace(/<\/em><\/strong><strong><em>|<\/strong><strong>|<\/em><em>/g, '');
// Google exportiert Unterlisten als eigene Listen nebeneinander; die Ebene steht in der Klasse (lst-…-0, -1 …). Wieder ineinander setzen.
const nested = marked.replace(/(?:<(ol|ul)\b[^>]*\blst-[^"\s]*-\d+[^>]*>[\s\S]*?<\/\1>\s*)+/gi, run => {
  const open = [];
  let out = '';
  const pop = () => { out += '</li></' + open.pop().tag + '>'; };
  for (const m of run.matchAll(/<(ol|ul)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const tag = m[1].toLowerCase(), level = Number(m[2].match(/\blst-[^"\s]*-(\d+)/i)[1]), first = /\bclass="[^"]*\sstart\b/i.test(m[2]), from = m[2].match(/\sstart="(\d+)"/i)?.[1];
    while (open.length && open[open.length - 1].level > level) pop();
    let top = open[open.length - 1];
    if (top?.level === level && (top.tag !== tag || first)) { pop(); top = open[open.length - 1]; }
    let fresh = top?.level !== level;
    if (fresh) { out += '<' + tag + (tag === 'ol' && from > 1 ? ' start="' + from + '"' : '') + '>'; open.push({ tag, level }); }
    for (const li of m[3].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) { out += (fresh ? '' : '</li>') + '<li>' + li[1]; fresh = false; }
  }
  while (open.length) pop();
  return out;
});
const html = nested.replace(/\s(style|class|id)="[^"]*"/gi, '');
return [{ json: { route: 'ok', html, images } }];
"""
format_read = r"""
// Ergebnis von read/read_rows, gekürzt auf maxReadChars bzw. maxRows.
const e = $('Evaluate').first().json, cfg = $('Configuration').first().json, r = $input.first().json;
const cut = s => s.length > cfg.maxReadChars ? { content: s.slice(0, cfg.maxReadChars), truncated: true } : { content: s };
if (e.route === 'rows' && e.tabs) {
  if (r.statusCode !== 200) return [{ json: { ok: false, error: 'Die Tabellenblätter von „' + e.file.name + '“ ließen sich nicht lesen (HTTP ' + (r.statusCode ?? '?') + ').' } }];
  const tabs = (Array.isArray(r.body?.sheets) ? r.body.sheets : []).map(x => x.properties ?? {}).map(t => ({ title: t.title, rows: t.gridProperties?.rowCount ?? null, columns: t.gridProperties?.columnCount ?? null }));
  return [{ json: { ok: true, file: e.file, tabs } }];
}
if (e.route === 'rows') {
  if (r.statusCode !== 200) return [{ json: { ok: false, error: 'Das Google Sheet „' + e.file.name + '“ ließ sich nicht lesen (HTTP ' + (r.statusCode ?? '?') + (r.statusCode === 400 ? ', Bereich prüfen' : '') + ').' } }];
  const rows = (Array.isArray(r.body?.values) ? r.body.values : []).slice(0, cfg.maxRows);
  return [{ json: { ok: true, file: e.file, range: r.body?.range ?? null, rows, ...(rows.length >= cfg.maxRows ? { truncated: true } : {}) } }];
}
if (e.route === 'media') {
  if (r.statusCode !== 200) return [{ json: { ok: false, error: '„' + e.file.name + '“ ließ sich nicht lesen (HTTP ' + (r.statusCode ?? '?') + ').' } }];
  const t = r.body ?? r.data;
  return [{ json: { ok: true, file: e.file, format: 'text', ...cut(typeof t === 'string' ? t : JSON.stringify(t ?? '')) } }];
}
// Platzhalter wie {{first_name}} ohne Maskierung ausgeben.
const md = String(r.markdown ?? '').replace(/\{\{[^{}\n]+\}\}/g, m => m.replace(/\\_/g, '_')).replace(/\n{3,}/g, '\n\n').trim();
const images = $('Clean Export').first().json.images;
return [{ json: { ok: true, file: e.file, format: 'markdown', ...(images ? { images } : {}), ...cut(md) } }];
"""
# Nur einfache Formatierung übernehmen; gemeinsam für Hochladen (HTML) und Anhängen (Docs-API).
CLEAN = r"""
// Nur einfache Formatierung: keine Einbettungen, Skripte, Stile oder Ereignis-Attribute.
// Bilder nur aus Image Addresses (von Google selbst geliefert): Google ruft Bildadressen beim Umwandeln ab, eine fremde Adresse mit Daten darin wäre ein Abflusskanal ohne Freigabe.
const images = $('Image Addresses').isExecuted ? $('Image Addresses').first().json.images ?? {} : {};
const KEEP = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'code', 'pre', 'blockquote', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'sup', 'sub', 'img']);
const attr = (attrs, name) => { const h = attrs.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i')); return (h ? h[1] ?? h[2] : '').trim(); };
const quote = v => String(v).replace(/&(?!amp;|quot;|lt;|gt;|#)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clean = (x, img) => String(x).replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<(script|style|iframe|object|embed|noscript|template|svg|math|textarea|select)\b[\s\S]*?<\/\1\s*>/gi, '')
  .replace(/<\/?([A-Za-z][A-Za-z0-9-]*)\b([^>]*)>/g, (m, tag, attrs) => {
    const t = tag.toLowerCase();
    if (!KEEP.has(t)) return '';
    if (t === 'img') { const src = attr(attrs, 'src').toLowerCase(); return !m.startsWith('</') && Object.hasOwn(images, src) ? img(src, attr(attrs, 'alt')) : ''; }
    if (m.startsWith('</')) return '</' + t + '>';
    if (t !== 'a') return '<' + t + '>';
    const url = attr(attrs, 'href');
    return /^(https?:|mailto:)/i.test(url) ? '<a href="' + quote(url) + '">' : '<a>';
  });
"""
build_upload = r"""
// Neues Doc (create) oder Inhalt ersetzen (overwrite): Google wandelt HTML beim Hochladen in ein Google Doc um. Anhängen läuft über die Docs-API (Plan Doc Append).
const p = $('Plan').first().json, h = $('Content to HTML').first().json;
""" + CLEAN + r"""
const add = clean(h.html ?? '', (src, alt) => { const i = images[src]; return '<img src="' + quote(i.uri) + '" alt="' + quote(alt) + '" style="width:' + i.width + 'px;height:' + i.height + 'px">'; })
  // Tabellen ohne Kopfbereich und Zwischenraum: Google macht daraus sonst einen leeren Absatz in der Kopfzeile.
  .replace(/<\/?(?:thead|tbody)>/g, '').replace(/<(\/?)th>/g, '<$1td>').replace(/>\s+(?=<\/?(?:table|tr|td)>)/g, '>').trim();
if (!add) return [{ json: { route: 'failed', ok: false, error: 'Der Inhalt ließ sich nicht umwandeln.' } }];
// Lesbares Grundformat (fest, nie aus dem Inhalt).
const STYLE = 'body{font-family:Arial,sans-serif;line-height:1.6;color:#000000}h1,h2,h3,h4,h5,h6{color:#111111;margin-top:24px;margin-bottom:12px}p{margin-bottom:16px}li{margin-bottom:4px}td{padding:3pt;vertical-align:top}td p{margin-bottom:0}';
let html = '<html><head><meta charset="utf-8"><style>' + STYLE + '</style></head><body>' + add + '</body></html>', meta;
if (p.action === 'create') {
  meta = { name: p.title, mimeType: '""" + DOC_MIME + r"""', parents: [$('Evaluate').isExecuted ? $('Evaluate').first().json.folder : p.folderId], description: 'Angelegt von AI-XForce (' + (p.agentName || 'KI-Mitarbeiter') + ')' };
} else {
  meta = { mimeType: '""" + DOC_MIME + r"""' };
}
// Grenze je Aufruf zufällig und nicht im Inhalt (sonst wäre der Upload abgeschnitten).
let boundary;
do boundary = 'xforce' + Array.from({ length: 3 }, () => Math.random().toString(36).slice(2)).join(''); while (html.includes(boundary));
const raw = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n' + html + '\r\n--' + boundary + '--\r\n';
const e = $('Evaluate').isExecuted ? $('Evaluate').first().json : null;
const url = p.action === 'create' ? '""" + UPLOAD + r"""/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink'
  : '""" + UPLOAD + r"""/files/' + encodeURIComponent(e.file.id) + '?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink';
return [{ json: { route: p.action === 'create' ? 'create' : 'update', raw, boundary, url } }];
"""
plan_images = r"""
// Bilder im neuen Inhalt: asset:UUID (Smart File) und bei overwrite image:N (N-tes Bild des bisherigen Dokuments, wie read es nennt).
const p = $('Plan').first().json, cfg = $('Configuration').first().json, h = $input.first().json;
const fail = error => [{ json: { route: 'failed', ok: false, error: 'Nichts geschrieben. ' + error } }];
const UUID = /^asset:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refs = [], next = p.action === 'append' ? 'docappend' : 'upload';
for (const m of String(h.html ?? '').matchAll(/<img\b([^>]*)>/gi)) {
  const src = (m[1].match(/\ssrc\s*=\s*"([^"]*)"/i)?.[1] ?? '').trim().toLowerCase();
  if (/^image:[1-9]\d{0,2}$/.test(src)) { if (p.action !== 'overwrite') return fail('image:N (vorhandenes Bild) gibt es nur bei overwrite im selben Dokument. Neue Bilder als ![Beschreibung](asset:UUID) angeben.'); }
  else if (!UUID.test(src)) return fail('Bilder nur als ![Beschreibung](asset:UUID) aus einem Smart File' + (p.action === 'overwrite' ? ' oder als ![Beschreibung](image:N) aus read' : '') + '. Andere Bildadressen übernehme ich nicht: „' + src.slice(0, 120) + '“. Im Internet liegende Bilder als Link einfügen oder als Datei geben lassen.');
  if (!refs.includes(src)) refs.push(src);
}
if (refs.length > cfg.maxImages) return fail('Zu viele Bilder (höchstens ' + cfg.maxImages + ').');
const url = $('Evaluate').isExecuted ? $('Evaluate').first().json.url : undefined;
if (!refs.length) return [{ json: { route: next, images: {}, url } }];
if (refs.some(r => r.startsWith('image:'))) return [{ json: { route: 'export', refs, url: '""" + DRIVE + r"""/files/' + encodeURIComponent($('Evaluate').first().json.file.id) + '/export?mimeType=text%2Fhtml' } }];
return [{ json: { route: 'assets', refs, url: '""" + DRIVE + r"""/about?fields=kind' } }];
"""
plan_assets = r"""
// Smart Files holen: ein Auftrag je Bild; ohne neue Bilder direkt weiter.
const refs = $('Plan Images').first().json.refs.filter(r => r.startsWith('asset:'));
if (!refs.length) return [{ json: { fetch: false } }];
return refs.map(r => ({ json: { fetch: true, operation: 'fetch', mcpContextHeader: $('Start').first().json.mcpContextHeader, assetId: r.slice(6) } }));
"""
build_image_doc = r"""
// Google Docs nimmt Bilder nur von einer Adresse an, die Google selbst lesen kann. Statt Bilder öffentlich abzulegen, wandelt Google sie über ein
// kurzlebiges Hilfsdokument um (DOCX mit genau diesen Bildern): Dessen Bildadressen gelten etwa 30 Minuten. Danach kommt es in den Papierkorb.
const cfg = $('Configuration').first().json, refs = $('Plan Images').first().json.refs;
const fail = error => [{ json: { route: 'failed', ok: false, error: 'Nichts geschrieben. ' + error } }];
const bytes = {}, shown = {};
const news = refs.filter(r => r.startsWith('asset:')), old = refs.filter(r => r.startsWith('image:'));
if (old.length) {
  const r = $('Google Image Export').first().json, html = r.body ?? r.data;
  if (r.statusCode !== 200 || typeof html !== 'string') return fail('Die vorhandenen Bilder ließen sich nicht lesen (HTTP ' + (r.statusCode ?? '?') + '). Mit replace oder append bleiben sie unberührt.');
  const tags = html.match(/<img\b[^>]*>/gi) ?? [];
  for (const ref of old) {
    const tag = tags[Number(ref.slice(6)) - 1], data = tag?.match(/\ssrc="data:image\/[a-z.+-]+;base64,([A-Za-z0-9+/=\s]+)"/i);
    if (!data) return fail('Das Bild ' + ref + ' gibt es im Dokument nicht (vorhanden: ' + tags.length + '). Bitte neu lesen.');
    bytes[ref] = Buffer.from(data[1], 'base64');
    const w = Number(tag.match(/[";\s]width:\s*([\d.]+)px/i)?.[1]), h = Number(tag.match(/[";\s]height:\s*([\d.]+)px/i)?.[1]);
    if (w > 0 && h > 0) shown[ref] = { width: w, height: h };
  }
}
if (news.length) {
  const items = $input.all();
  for (let k = 0; k < news.length; k++) {
    const j = items[k]?.json ?? {}, cause = String(j.error?.message ?? j.error ?? (j.status !== 'ready' ? 'Status ' + (j.status ?? 'fehlt') : !items[k].binary?.data ? 'keine Binärdatei zurück' : '')).slice(0, 300);
    if (cause) return fail('Das Bild ' + news[k] + ' ist nicht verfügbar (' + cause + ').');
    bytes[news[k]] = await this.helpers.getBinaryDataBuffer(k, 'data');
  }
}
// Format und Größe aus den Bilddaten (PNG, JPEG, GIF).
const probe = b => {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { ext: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('latin1', 0, 3) === 'GIF') return { ext: 'gif', w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 4 && b.readUInt16BE(0) === 0xffd8) for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { ext: 'jpeg', w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    if (m === 0x01 || m >= 0xd0 && m <= 0xd9) { i += 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
};
const list = [];
let total = 0;
for (const ref of refs) {
  const b = bytes[ref], x = probe(b);
  if (!x || !x.w || !x.h) return fail('Das Bild ' + ref + ' ist kein PNG, JPEG oder GIF.');
  if (x.w * x.h > 25000000) return fail('Das Bild ' + ref + ' ist zu groß (Google Docs erlaubt höchstens 25 Megapixel).');
  total += b.length;
  // Seitenbreite nicht überschreiten; vorhandene Bilder behalten ihre Größe.
  const f = Math.min(1, cfg.maxImageWidth / x.w), size = shown[ref] ?? { width: Math.max(1, Math.round(x.w * f)), height: Math.max(1, Math.round(x.h * f)) };
  list.push({ ref, b, ext: x.ext, size, emu: [x.w, x.h].map(v => Math.round(v * f) * 9525 || 9525) });
}
if (total > cfg.maxFileBytes) return fail('Die Bilder sind zusammen größer als ' + Math.round(cfg.maxFileBytes / 1048576) + ' MiB.');
// DOCX = ZIP ohne Kompression aus vier festen XML-Teilen und den Bildern.
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', O = 'http://schemas.openxmlformats.org/';
const parts = [
  ['[Content_Types].xml', X + '<Types xmlns="' + O + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + ['png', 'jpeg', 'gif'].map(t => '<Default Extension="' + t + '" ContentType="image/' + t + '"/>').join('') + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['_rels/.rels', X + '<Relationships xmlns="' + O + 'package/2006/relationships"><Relationship Id="rId1" Type="' + O + 'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ['word/_rels/document.xml.rels', X + '<Relationships xmlns="' + O + 'package/2006/relationships">' + list.map((x, k) => '<Relationship Id="rId' + (k + 1) + '" Type="' + O + 'officeDocument/2006/relationships/image" Target="media/image' + (k + 1) + '.' + x.ext + '"/>').join('') + '</Relationships>'],
  ['word/document.xml', X + '<w:document xmlns:w="' + O + 'wordprocessingml/2006/main" xmlns:r="' + O + 'officeDocument/2006/relationships" xmlns:wp="' + O + 'drawingml/2006/wordprocessingDrawing" xmlns:a="' + O + 'drawingml/2006/main" xmlns:pic="' + O + 'drawingml/2006/picture"><w:body>'
    + list.map((x, k) => { const n = k + 1, [cx, cy] = x.emu; return '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + n + '" name="Bild ' + n + '"/><a:graphic><a:graphicData uri="' + O + 'drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="' + n + '" name="image' + n + '.' + x.ext + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId' + n + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'; }).join('')
    + '<w:sectPr/></w:body></w:document>'],
].map(([n, t]) => [n, Buffer.from(t, 'utf8')]).concat(list.map((x, k) => ['word/media/image' + (k + 1) + '.' + x.ext, x.b]));
const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const out = [], dir = [];
let pos = 0;
for (const [n, b] of parts) {
  const name = Buffer.from(n), h = Buffer.alloc(26);
  h.writeUInt16LE(20, 0); h.writeUInt16LE(0x21, 8); h.writeUInt32LE(crc(b), 10); h.writeUInt32LE(b.length, 14); h.writeUInt32LE(b.length, 18); h.writeUInt16LE(name.length, 22);
  const at = Buffer.alloc(14); at.writeUInt32LE(pos, 10);
  out.push(Buffer.from('504b0304', 'hex'), h, name, b);
  dir.push(Buffer.from('504b01021400', 'hex'), h, at, name);
  pos += 30 + name.length + b.length;
}
const cd = Buffer.concat(dir), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(pos, 16);
const docx = Buffer.concat([...out, cd, end]), text = docx.toString('latin1');
// Ohne Ordner: liegt nur in „Meine Ablage“ des verbundenen Kontos, nie in einer Ablage der KI-Mitarbeiter.
const meta = { name: 'AI-XForce Bildübernahme (temporär)', mimeType: '""" + DOC_MIME + r"""' };
let boundary;
do boundary = 'xforce' + Array.from({ length: 3 }, () => Math.random().toString(36).slice(2)).join(''); while (text.includes(boundary));
const body = Buffer.concat([Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n'), docx, Buffer.from('\r\n--' + boundary + '--\r\n')]);
const data = await this.helpers.prepareBinaryData(body, 'upload', 'multipart/related; boundary=' + boundary);
return [{ json: { route: 'ok', boundary, sizes: list.map(x => ({ ref: x.ref, ...x.size })), url: '""" + UPLOAD + r"""/files?uploadType=multipart&fields=id' }, binary: { data } }];
"""
plan_image_doc = r"""
// Hilfsdokument mit den Bildadressen lesen; ohne id (Anlegen gescheitert) meldet Image Addresses den Fehler.
const r = $input.first().json, id = r.statusCode === 200 ? r.body?.id ?? null : null;
return [{ json: { tempId: id, status: r.statusCode ?? null, url: '""" + DOCS + r"""/' + encodeURIComponent(id ?? 'fehlt') + '?fields=' + encodeURIComponent('inlineObjects,body(content(paragraph(elements(inlineObjectElement(inlineObjectId)))))') } }];
"""
image_addresses = r"""
// Bildadressen in der Reihenfolge des Hilfsdokuments den Bildern zuordnen.
const p = $('Plan').first().json, t = $('Plan Image Doc').first().json, r = $input.first().json, b = r.body ?? {};
const fail = error => [{ json: { route: 'failed', ok: false, error: 'Nichts geschrieben. ' + error } }];
if (!t.tempId) return fail('Google hat die Bilder nicht angenommen (HTTP ' + (t.status ?? '?') + ').');
if (r.statusCode === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(JSON.stringify(b.error ?? ''))) return fail('Die Google Docs API ist im Google-Cloud-Projekt nicht aktiviert (Plugin-Seite, Schritt 1: Docs API aktivieren).');
const sizes = $('Build Image Doc').first().json.sizes;
const uris = (Array.isArray(b.body?.content) ? b.body.content : []).flatMap(c => c.paragraph?.elements ?? []).map(x => x.inlineObjectElement?.inlineObjectId).filter(Boolean)
  .map(id => b.inlineObjects?.[id]?.inlineObjectProperties?.embeddedObject?.imageProperties?.contentUri);
if (r.statusCode !== 200 || uris.length !== sizes.length || !uris.every(u => /^https:\/\/[a-z0-9.-]+\.(googleusercontent|google)\.com\//i.test(String(u ?? '')))) return fail('Google hat die Bilder nicht vollständig übernommen (' + uris.filter(Boolean).length + ' von ' + sizes.length + ').');
return [{ json: { route: p.action === 'append' ? 'docappend' : 'upload', images: Object.fromEntries(sizes.map((x, k) => [x.ref, { uri: uris[k], width: x.width, height: x.height }])), url: $('Evaluate').isExecuted ? $('Evaluate').first().json.url : undefined } }];
"""
plan_cleanup = r"""
// Hilfsdokument der Bildübernahme in den Papierkorb legen; das Ergebnis des Werkzeugs läuft unverändert weiter.
const { route, ...result } = $input.first().json;
return [{ json: { result, url: '""" + DRIVE + r"""/files/' + encodeURIComponent($('Plan Image Doc').first().json.tempId) + '?fields=id', body: { trashed: true } } }];
"""
after_cleanup = r"""
const c = $('Plan Cleanup').first().json, r = $input.first().json;
return [{ json: { ...c.result, ...(r.statusCode === 200 ? {} : { note: 'Das Hilfsdokument „AI-XForce Bildübernahme (temporär)“ liegt noch in „Meine Ablage“ des verbundenen Google-Kontos und kann gelöscht werden.' }) } }];
"""
plan_store = r"""
// Heruntergeladene Datei als Smart File ablegen: Dateiname aus dem Drive-Namen, Typ aus der Prüfung.
const e = $('Evaluate').first().json, cfg = $('Configuration').first().json, r = $input.first();
const code = r.json.statusCode;
if (code !== 200 || !r.binary?.data) return [{ json: { route: 'failed', ok: false, error: '„' + e.file.name + '“ ließ sich nicht herunterladen (HTTP ' + (code ?? '?') + (code === 403 ? ', Export zu groß oder nicht erlaubt' : '') + ').' } }];
const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
if (!buf.length || buf.length > cfg.maxFileBytes) return [{ json: { route: 'failed', ok: false, error: '„' + e.file.name + '“ ist leer oder größer als ' + Math.round(cfg.maxFileBytes / 1048576) + ' MiB.' } }];
const base = String(e.file.name).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.[A-Za-z0-9]{1,5}$/, '').slice(0, 120).replace(/[. ]+$/, '') || 'Datei';
const data = await this.helpers.prepareBinaryData(buf, base + '.' + e.ext, e.mimeType);
return [{ json: { route: 'ok', operation: 'store', mcpContextHeader: $('Start').first().json.mcpContextHeader }, binary: { data } }];
"""
plan_fetch = r"""
// Smart File holen, das in einer Ablage gespeichert werden soll.
const s = $('Evaluate').isExecuted ? $('Evaluate').first().json : $('Plan').first().json, p = $('Plan').first().json;
return [{ json: { operation: 'fetch', mcpContextHeader: $('Start').first().json.mcpContextHeader, assetId: p.assetId, folder: s.folder, ablage: s.ablage } }];
"""
build_binary_upload = r"""
// Smart File als Datei hochladen (ohne Umwandlung): multipart/related aus Metadaten und Originalbytes.
const p = $('Plan').first().json, cfg = $('Configuration').first().json, r = $input.first(), t = $('Plan Fetch').first().json;
// Ursache mitgeben (Meldung von Plugin Files bzw. Smart Files, ohne Dateiinhalt), damit Fehler ohne gespeicherte Executions eingrenzbar sind.
const cause = String(r.json.error?.message ?? r.json.error ?? (r.json.status !== 'ready' ? 'Status ' + (r.json.status ?? 'fehlt') : !r.binary?.data ? 'keine Binärdatei zurück' : '')).slice(0, 300);
if (cause) return [{ json: { route: 'failed', ok: false, assetId: p.assetId, cause, error: 'Das Smart File ist nicht verfügbar (' + cause + '). Ursache dem Nutzer wörtlich nennen; nicht neu hochladen lassen, solange die Ursache unklar ist.' } }];
const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
const name = p.name || String(r.json.fileName || 'Datei');
const meta = { name, parents: [t.folder], description: 'Abgelegt von AI-XForce (' + (p.agentName || 'KI-Mitarbeiter') + ')' };
const head = buf.toString('latin1');
let boundary;
do boundary = 'xforce' + Array.from({ length: 3 }, () => Math.random().toString(36).slice(2)).join(''); while (head.includes(boundary));
const body = Buffer.concat([Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + boundary + '\r\nContent-Type: ' + r.json.mimeType + '\r\n\r\n'), buf, Buffer.from('\r\n--' + boundary + '--\r\n')]);
const data = await this.helpers.prepareBinaryData(body, 'upload', 'multipart/related; boundary=' + boundary);
return [{ json: { route: 'ok', ablage: t.ablage, boundary, url: '""" + UPLOAD + r"""/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink' }, binary: { data } }];
"""
format_file = r"""
// Ergebnis von fetch: Referenz asset:UUID für den Chat oder Werkzeuge, die Smart Files annehmen.
const e = $('Evaluate').first().json, r = $input.first().json;
if (r.error || r.status !== 'ready' || !r.assetId) return [{ json: { ok: false, file: e.file, cause: String(r.error?.message ?? r.error ?? 'Status ' + r.status).slice(0, 300), error: 'Die Datei ließ sich nicht als Smart File bereitstellen' + (/keine Smart Files/.test(String(r.error?.message ?? r.error ?? '')) ? ' (in diesem Lauf gibt es keine Smart Files, z. B. bei zeitgesteuerten Aufträgen).' : '.') } }];
return [{ json: { ok: true, file: e.file, attachment: { reference: r.reference, fileName: r.fileName, mimeType: r.mimeType, sizeBytes: r.sizeBytes, expiresAt: r.expiresAt },
  message: 'Als Smart File bereitgestellt (7 Tage). Referenz exakt weitergeben (im Chat wird die Datei zum Download angezeigt).' } }];
"""
plan_doc_append = r"""
// Inhalt ans Ende des Docs einfügen (Docs-API batchUpdate): Überschriften, Listen (auch verschachtelt), Tabellen, Bilder, Trennlinien, Zitate, Code, fett, kursiv, Links.
// Grundlage ist dasselbe HTML wie beim Anlegen. Indizes zählen in UTF-16 wie JavaScript-Strings.
const p = $('Plan').first().json, e = $('Evaluate').first().json, r = $input.first().json, b = r.body ?? {};
const fail = error => [{ json: { route: 'failed', ok: false, error } }];
const msg = String(b.error?.message ?? '') + JSON.stringify(b.error?.details ?? '');
if (r.statusCode === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg)) return fail('Die Google Docs API ist im Google-Cloud-Projekt nicht aktiviert (Plugin-Seite, Schritt 1: Docs API aktivieren).');
if (r.statusCode !== 200 || typeof b.revisionId !== 'string') return fail('Das Google Doc „' + e.file.name + '“ ließ sich nicht öffnen (HTTP ' + (r.statusCode ?? '?') + ').');
const content = Array.isArray(b.body?.content) ? b.body.content : [];
const end = Number(content[content.length - 1]?.endIndex);
if (!Number.isSafeInteger(end) || end < 2) return fail('Das Ende des Google Docs „' + e.file.name + '“ ließ sich nicht bestimmen.');
""" + CLEAN + r"""
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = t => t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, n) => { if (n[0] !== '#') return ENT[n.toLowerCase()] ?? m; const c = /^#x/i.test(n) ? parseInt(n.slice(2), 16) : Number(n.slice(1)); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; })
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
// HTML → Absätze (Textstücke mit Format, Bilder) und Tabellen.
const blocks = [], on = { b: 0, i: 0, s: 0, c: 0 }, lists = [];
let cur = null, link = null, pre = false, quoteDepth = 0, table = null, cell = null, listId = 0;
const FORMAT = { strong: 'b', b: 'b', em: 'i', i: 'i', s: 's', del: 's', code: 'c' };
const start = (x = {}) => { close(); cur = { segs: [], style: 'NORMAL_TEXT', quote: quoteDepth > 0, ...x }; };
function close() {
  if (!cur) return;
  const segs = cur.segs, lastText = segs[segs.length - 1];
  if (!cur.keep && lastText?.text) lastText.text = lastText.text.replace(/[ \n]+$/, '');
  if (segs.some(x => x.img || x.text) || cur.hr || cur.keep) (cell ?? blocks).push(cur);
  cur = null;
}
const src = clean($('Content to HTML').first().json.html ?? '', s0 => '<img src="' + s0 + '">');
for (const m of src.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+|<)/g)) {
  if (m[4] !== undefined) {
    let t = decode(m[4]);
    if (pre) { t.split('\n').forEach((line, k) => { if (k) start({ keep: true }); if (line) cur.segs.push({ text: line.replace(/\t/g, '    '), c: true }); }); continue; }
    t = t.replace(/[ \t\r\n]+/g, ' ');
    if (!cur || !cur.segs.length || cur.segs[cur.segs.length - 1].text === '\u000b') t = t.replace(/^ /, '');
    if (!t) continue;
    if (!cur) start();
    cur.segs.push({ text: t, b: on.b > 0, i: on.i > 0, s: on.s > 0, c: on.c > 0, link });
    continue;
  }
  const open = !m[1], t = m[2];
  if (FORMAT[t]) on[FORMAT[t]] = Math.max(0, on[FORMAT[t]] + (open ? 1 : -1));
  else if (t === 'a') link = open ? decode(attr(m[3], 'href')) || null : null;
  else if (t === 'img') { if (!cur) start(); cur.segs.push({ img: images[attr(m[3], 'src')], link }); }
  else if (t === 'br') { if (cur) cur.segs.push({ text: '\u000b' }); }
  else if (t === 'p') { if (open) { if (!(cur?.list && !cur.segs.length)) start(); } else close(); }
  else if (/^h[1-6]$/.test(t)) { if (open) start({ style: 'HEADING_' + t[1] }); else close(); }
  else if (t === 'ul' || t === 'ol') { close(); if (open) { if (!lists.length) listId++; lists.push(t); } else lists.pop(); }
  else if (t === 'li') { if (open) start({ list: { id: listId, ordered: lists[0] === 'ol', level: Math.max(0, lists.length - 1) } }); else close(); }
  else if (t === 'blockquote') { close(); quoteDepth = Math.max(0, quoteDepth + (open ? 1 : -1)); }
  else if (t === 'pre') { if (open) { start({ keep: true }); pre = true; } else { pre = false; if (cur && !cur.segs.length) cur = null; close(); } }
  else if (t === 'hr') { start({ hr: true }); close(); }
  else if (t === 'table') { close(); if (open && !table) table = { rows: [] }; else if (!open && table) { if (table.rows.some(x => x.length)) blocks.push({ table }); table = null; cell = null; } }
  else if (t === 'tr' && table && open) table.rows.push([]);
  else if ((t === 'td' || t === 'th') && table) { close(); if (open) { if (!table.rows.length) table.rows.push([]); cell = []; table.rows[table.rows.length - 1].push(cell); } else cell = null; }
}
close();
if (!blocks.length) return fail('Der Inhalt ist leer.');
if (blocks.some(x => x.table && Math.max(...x.table.rows.map(c => c.length)) > 20)) return fail('Tabellen in Google Docs haben höchstens 20 Spalten.');
// Absätze derselben Liste bzw. aufeinanderfolgende andere Absätze gemeinsam einfügen.
const groups = [];
for (const x of blocks) {
  const last = groups[groups.length - 1], key = x.table ? null : x.list?.id ?? 0;
  if (last && key !== null && last.key === key) last.paras.push(x); else groups.push(x.table ? { key, table: x.table } : { key, paras: [x] });
}
const req = [], PT = v => ({ magnitude: v, unit: 'PT' });
const RESET = 'bold,italic,underline,strikethrough,link,weightedFontFamily,backgroundColor,foregroundColor,fontSize,baselineOffset,smallCaps';
// Absätze an Position at einfügen. open: der letzte Absatz nutzt den dort schon stehenden Zeilenumbruch. In Tabellenzellen (inCell) gibt es nichts zurückzusetzen.
function insert(paras, at, open, inCell) {
  const lead = x => '\t'.repeat(x.list?.level ?? 0);
  const text = paras.map(x => lead(x) + x.segs.map(g => g.text ?? '').join('')).join('\n') + (open ? '' : '\n');
  if (text) req.push({ insertText: { location: { index: at }, text } });
  // Endgültige Positionen: ein Bild zählt ein Zeichen.
  const runs = [], placed = [];
  let pos = at;
  for (const x of paras) {
    const s0 = pos;
    pos += lead(x).length;
    for (const g of x.segs) { const s1 = pos; pos += g.img ? 1 : g.text.length; if (g.img) req.push({ insertInlineImage: { location: { index: s1 }, uri: g.img.uri, objectSize: { width: PT(g.img.width * 0.75), height: PT(g.img.height * 0.75) } } }); runs.push({ g, range: { startIndex: s1, endIndex: pos } }); }
    pos += 1;
    placed.push({ x, range: { startIndex: s0, endIndex: pos } });
  }
  const all = { startIndex: at, endIndex: pos };
  // Neue Absätze erben sonst Stil, Liste und Zeichenformat der Einfügestelle.
  if (!inCell) { req.push({ updateTextStyle: { range: all, textStyle: {}, fields: RESET } }); req.push({ deleteParagraphBullets: { range: all } }); }
  for (const { x, range } of placed) if (!inCell || x.list || x.style !== 'NORMAL_TEXT') req.push({ updateParagraphStyle: { range,
    paragraphStyle: { namedStyleType: x.style, indentStart: PT(x.quote ? 36 : 0), indentFirstLine: PT(x.quote ? 36 : 0), spaceBelow: PT(x.list ? 3 : x.keep || inCell || !x.segs.length && !x.hr ? 0 : 12),
      ...(x.hr ? { borderBottom: { color: { color: { rgbColor: { red: 0.6, green: 0.6, blue: 0.6 } } }, width: PT(1), padding: PT(1), dashStyle: 'SOLID' } } : {}) },
    fields: 'namedStyleType,indentStart,indentFirstLine,borderBottom' + (x.style === 'NORMAL_TEXT' ? ',spaceBelow' : '') } });
  for (const { g, range } of runs) {
    if (range.endIndex <= range.startIndex) continue;
    if (g.link) req.push({ updateTextStyle: { range, textStyle: { link: { url: g.link } }, fields: 'link' } });
    const st = { ...(g.b ? { bold: true } : {}), ...(g.i ? { italic: true } : {}), ...(g.s ? { strikethrough: true } : {}), ...(g.c ? { weightedFontFamily: { fontFamily: 'Courier New' } } : {}) };
    if (Object.keys(st).length) req.push({ updateTextStyle: { range, textStyle: st, fields: Object.keys(st).join(',') } });
  }
  // Zuletzt: Google entfernt dabei die Tabulatoren, die die Ebene angeben.
  if (paras[0].list) req.push({ createParagraphBullets: { range: all, bulletPreset: paras[0].list.ordered ? 'NUMBERED_DECIMAL_ALPHA_ROMAN' : 'BULLET_DISC_CIRCLE_SQUARE' } });
}
const EMPTY = { segs: [], style: 'NORMAL_TEXT' };
// Bestand mit einem Leerabsatz abschließen; ein leeres Dokument wird direkt gefüllt.
let at = 1;
if (end > 2) { req.push({ insertText: { location: { index: end - 1 }, text: '\n\n' } }); at = end + 1; }
// Der angefügte Schluss erbt das Format des letzten Absatzes: zurücksetzen.
{ const range = { startIndex: at === 1 ? 1 : end, endIndex: at + 1 };
  req.push({ updateTextStyle: { range, textStyle: {}, fields: RESET } }, { deleteParagraphBullets: { range } }, { updateParagraphStyle: { range, paragraphStyle: { namedStyleType: 'NORMAL_TEXT', indentStart: PT(0), indentFirstLine: PT(0) }, fields: 'namedStyleType,indentStart,indentFirstLine,borderBottom' } }); }
// Von hinten nach vorn immer an derselben Stelle einfügen: So verschiebt sich keine schon berechnete Position.
for (let k = groups.length - 1; k >= 0; k--) {
  const g = groups[k], last = k === groups.length - 1;
  if (!g.table) { insert(g.paras, at, last || !!groups[k + 1].table, false); continue; }
  if (!last) insert([EMPTY], at, false, false);
  const rows = g.table.rows.filter(x => x.length), columns = Math.max(...rows.map(x => x.length));
  req.push({ insertTable: { rows: rows.length, columns, location: { index: at } } });
  // Google setzt vor die Tabelle einen Zeilenumbruch; danach zählen Tabelle, Zeile und Zelle je eine Position, eine leere Zelle zwei.
  for (let y = rows.length - 1; y >= 0; y--) for (let z = rows[y].length - 1; z >= 0; z--) if (rows[y][z].length) insert(rows[y][z], at + 4 + y * (2 * columns + 1) + 2 * z, true, true);
}
return [{ json: { route: 'ok', url: '""" + DOCS + r"""/' + encodeURIComponent(e.file.id) + ':batchUpdate', body: { requests: req, writeControl: { requiredRevisionId: b.revisionId } } } }];
"""
plan_doc_replace = r"""
// Textstellen gezielt ersetzen (Docs-API replaceAllText): Formatierung, Bilder und Kommentare daneben bleiben. Erst zählen, dann alles oder nichts.
const p = $('Plan').first().json, e = $('Evaluate').first().json, r = $input.first().json, b = r.body ?? {};
const fail = error => [{ json: { route: 'failed', ok: false, error } }];
const msg = String(b.error?.message ?? '') + JSON.stringify(b.error?.details ?? '');
if (r.statusCode === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(msg)) return fail('Die Google Docs API ist im Google-Cloud-Projekt nicht aktiviert (Plugin-Seite, Schritt 1: Docs API aktivieren).');
if (r.statusCode !== 200 || typeof b.revisionId !== 'string') return fail('Das Google Doc „' + e.file.name + '“ ließ sich nicht öffnen (HTTP ' + (r.statusCode ?? '?') + ').');
// Alle Absätze einsammeln; Bilder, Chips und Fußnotenzeichen trennen den Text (\uFFFC). Inhaltsverzeichnisse erzeugt Google selbst.
let paras = [];
const walk = v => {
  if (Array.isArray(v)) { v.forEach(walk); return; }
  if (!v || typeof v !== 'object') return;
  if (Array.isArray(v.paragraph?.elements)) { paras.push(v.paragraph.elements.map(x => typeof x.textRun?.content === 'string' ? x.textRun.content : '\uFFFC').join('')); return; }
  for (const [k, x] of Object.entries(v)) if (k !== 'tableOfContents') walk(x);
};
walk(b.tabs);
// Geschützte Leerzeichen im Doc gelten wie normale; ersetzt wird jeweils die tatsächliche Schreibweise.
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const requests = [], errors = [];
p.replacements.forEach((x, k) => {
  const re = new RegExp(esc(x.old).replace(/[ \u00a0\u202f]/g, '[ \\u00a0\\u202f]'), 'g');
  const found = paras.flatMap(t => t.match(re) ?? []), short = '„' + (x.old.length > 80 ? x.old.slice(0, 80) + '…' : x.old) + '“';
  if (found.length !== x.count) {
    errors.push('Änderung ' + (k + 1) + ': ' + short + (found.length ? ' kommt ' + found.length + '-mal vor, erwartet ' + x.count + '. Längeren, eindeutigen Text nehmen oder count anpassen, wenn alle Stellen gemeint sind.' : ' steht nicht im Dokument. Reinen Text ohne Markdown-Zeichen aus einem Absatz oder einer Tabellenzelle nehmen.'));
    return;
  }
  for (const v of new Set(found)) {
    requests.push({ replaceAllText: { containsText: { text: v, matchCase: true }, replaceText: x.new } });
    paras = paras.map(t => t.split(v).join(x.new));
  }
});
if (errors.length) return fail('Nichts geändert. ' + errors.join(' '));
return [{ json: { route: 'ok', expected: p.replacements.reduce((n, x) => n + x.count, 0), url: '""" + DOCS + r"""/' + encodeURIComponent(e.file.id) + ':batchUpdate', body: { requests, writeControl: { requiredRevisionId: b.revisionId } } } }];
"""
format_write = r"""
const p = $('Plan').first().json, r = $input.first().json, b = r.body ?? {};
if (p.action === 'create' && p.tool === 'Google_Drive_Sheet') {
  // Neues Sheet: Ergebnis des Anlegens; erste Zeilen (falls gegeben) wurden danach angehängt.
  const c = $('Google Create File').first().json, cb = c.body ?? {};
  if (c.statusCode === 403) return [{ json: { ok: false, error: 'Google erlaubt dem verbundenen Konto hier kein Anlegen (Ablage „' + p.ablage + '“).' } }];
  if (c.statusCode !== 200) return [{ json: { ok: false, error: 'Google Drive hat das Anlegen nicht bestätigt (HTTP ' + (c.statusCode ?? '?') + '). Bitte Stand prüfen und nicht blind wiederholen.' } }];
  const rowsNote = !p.rows?.length ? '' : r.statusCode === 200 && r !== c ? ' Zeilen übernommen.' : ' Zeilen nicht übernommen (HTTP ' + (r.statusCode ?? '?') + '), bitte mit append_rows nachtragen.';
  return [{ json: { ok: true, id: cb.id ?? null, name: cb.name ?? null, link: cb.webViewLink ?? null, ablage: p.ablage, message: 'Google Sheet angelegt.' + rowsNote } }];
}
const ablage = p.action === 'save' ? $('Plan Fetch').first().json.ablage : $('Evaluate').isExecuted ? $('Evaluate').first().json.file?.ablage ?? p.ablage : p.ablage;
if (r.statusCode === 403) return [{ json: { ok: false, error: 'Google erlaubt dem verbundenen Konto hier kein Schreiben (Ablage „' + ablage + '“).' } }];
if (['append', 'replace'].includes(p.action) && r.statusCode === 400 && /revision/i.test(String(b.error?.message ?? ''))) return [{ json: { ok: false, error: 'Das Google Doc wurde gerade von jemand anderem geändert. Bitte erneut lesen und dann ' + (p.action === 'append' ? 'anhängen.' : 'ändern.') } }];
if (r.statusCode !== 200) return [{ json: { ok: false, error: 'Google Drive hat nicht bestätigt (HTTP ' + (r.statusCode ?? '?') + '). Bitte Stand prüfen und nicht blind wiederholen.' } }];
if (p.action === 'append') {
  // Docs-API: Antwort ohne Name und Link; die kommen aus der Prüfung.
  const f = $('Evaluate').first().json.file;
  return [{ json: { ok: true, id: f.id, name: f.name, link: f.link, ablage, message: 'Inhalt angehängt; Bestand, Kommentare und Formatierung bleiben.' } }];
}
if (p.action === 'replace') {
  const f = $('Evaluate').first().json.file, expected = $('Plan Doc Replace').first().json.expected;
  const changed = (Array.isArray(b.replies) ? b.replies : []).reduce((n, x) => n + Number(x?.replaceAllText?.occurrencesChanged ?? 0), 0);
  if (changed !== expected) return [{ json: { ok: false, id: f.id, link: f.link, error: 'Google hat ' + changed + ' von ' + expected + ' Stellen geändert. Bitte das Dokument lesen und den Stand prüfen, nicht blind wiederholen.' } }];
  return [{ json: { ok: true, id: f.id, name: f.name, link: f.link, ablage, changed, message: 'Textstellen geändert; alles andere samt Formatierung, Bildern und Kommentaren ist unverändert.' } }];
}
if (p.action === 'append_rows') return [{ json: { ok: true, ablage, updatedRange: b.updates?.updatedRange ?? null, rows: b.updates?.updatedRows ?? null, message: 'Zeilen angehängt.' } }];
const msg = { save: 'In Google Drive gespeichert.', create: 'Google Doc angelegt.', append: 'Text angehängt.', overwrite: 'Inhalt ersetzt; der vorige Stand bleibt im Versionsverlauf.', rename: 'Umbenannt.', move: 'Verschoben.', copy: 'Kopie angelegt; das Original ist unverändert.',
  delete: 'In den Papierkorb verschoben; dort 30 Tage wiederherstellbar.', folder_create: 'Ordner angelegt.' }[p.action];
return [{ json: { ok: true, id: b.id ?? null, name: b.name ?? null, link: b.webViewLink ?? null, ablage, message: msg } }];
"""

core_nodes, cc = [], {}
core_nodes.append({'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0],
    'parameters': {'workflowInputs': {'values': [{'name': n} for n in INPUTS + ['mcpContextHeader']] + [{'name': 'xforce', 'type': 'object'}]}}})
core_nodes.append({'name': 'Configuration', 'type': 'n8n-nodes-base.set', 'typeVersion': 3.4, 'position': [220, 0], 'parameters': {'assignments': {'assignments': [
    {'id': 'tool', 'name': 'tool', 'type': 'string', 'value': ''},
    ] + [
    {'id': k, 'name': k, 'type': 'number', 'value': v} for k, v in [('searchPageSize', 50), ('maxSearchResults', 20), ('maxReadChars', 60000), ('maxWriteChars', 50000), ('maxReplacements', 30), ('maxRows', 200),
                                                                   ('maxMediaBytes', 1000000), ('maxImages', 20), ('maxImageWidth', 600), ('maxFileBytes', 20971520), ('maxDepth', 8), ('maxParentCalls', 40)]]}, 'options': {}}})
core_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [440, 0]))
core_nodes.append(code('Plan', plan, [660, 0]))
core_nodes.append(switch('Route Plan', ['error', 'list', 'create', 'folder', 'store'], [880, 0]))
core_nodes.append(google('Google Find', [1100, -200]))
core_nodes.append(code('Collect', collect, [1320, -200]))
core_nodes.append(iff('Walk?', "={{ $json.route === 'walk' }}", [1540, -200]))
core_nodes.append(code('Next Parents', next_parents, [1760, -300]))
core_nodes.append(iff('Resolved?', '={{ $json.done === true }}', [1980, -300]))
core_nodes.append(google('Google Parent', [2200, -200]))
core_nodes.append(code('Merge Parents', merge, [2420, -200]))
core_nodes.append(code('Evaluate', evaluate, [2200, -500]))
core_nodes.append(switch('Route File', ['done', 'export', 'write', 'rows', 'append', 'media', 'modify', 'folder', 'download', 'store', 'docappend', 'docreplace'], [2420, -500]))
core_nodes.append(google('Google Modify', [2640, -200], method='PATCH', body='json'))
core_nodes.append(google('Google Create File', [2640, -100], method='POST', body='json'))
core_nodes.append(iff('Initial Rows?', "={{ $('Plan').first().json.tool === 'Google_Drive_Sheet' && ($('Plan').first().json.rows ?? []).length > 0 && $json.statusCode === 200 }}", [2860, -100]))
core_nodes.append(code('Plan Initial Rows', "const p = $('Plan').first().json, r = $input.first().json;\nreturn [{ json: { url: '" + SHEETS + "/' + encodeURIComponent(r.body.id) + '/values/A1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS', body: { values: p.rows } } }];", [3080, -100]))
core_nodes.append(google('Google Head Rows', [2640, 0]))
core_nodes.append(code('Plan Append', plan_append, [2860, 0]))
core_nodes.append(google('Google Export', [2640, -800], text=True))
core_nodes.append(code('Clean Export', clean_html, [2860, -800]))
core_nodes.append(iff('Export OK?', "={{ $json.route === 'ok' }}", [3080, -800]))
core_nodes.append({'name': 'HTML to Markdown', 'type': 'n8n-nodes-base.markdown', 'typeVersion': 1, 'position': [3520, -900], 'parameters': {'html': '={{ $json.html }}', 'destinationKey': 'markdown', 'options': {}}})
core_nodes.append({'name': 'Content to HTML', 'type': 'n8n-nodes-base.markdown', 'typeVersion': 1, 'position': [3520, -600],
    'parameters': {'mode': 'markdownToHtml', 'markdown': "={{ $('Plan').first().json.content }}", 'destinationKey': 'html',
    # Unterstriche in Wörtern sind Text (sonst zerstört _…_ Platzhalter wie {{first_name}}); Unterlisten schon ab zwei Leerzeichen.
    'options': {'simplifiedAutoLink': True, 'strikethrough': True, 'tables': True, 'literalMidWordUnderscores': True, 'disableForced4SpacesIndentedSublists': True}}})
core_nodes.append(code('Build Upload', build_upload, [3740, -600]))
core_nodes.append(switch('Route Upload', ['create', 'update', 'failed'], [3960, -600]))
core_nodes.append(google('Google Create', [4180, -700], method='POST', body='multipart', timeout=120000))
core_nodes.append(google('Google Update', [4180, -500], method='PATCH', body='multipart', timeout=120000))
core_nodes.append(google('Google Rows', [2640, -400]))
core_nodes.append(google('Google Media', [2640, -300], text=True))
core_nodes.append(google('Google Append Rows', [2640, -600], method='POST', body='json'))
core_nodes.append(code('Format Read', format_read, [3740, -900]))
core_nodes.append(code('Format Write', format_write, [4400, -600]))
core_nodes.append(google('Google Download', [2640, 100], file=True))
core_nodes.append(google('Google Doc Get', [2640, 500]))
core_nodes.append(code('Plan Doc Append', plan_doc_append, [2860, 500]))
core_nodes.append(google('Google Doc Text', [2640, 700]))
core_nodes.append(code('Plan Doc Replace', plan_doc_replace, [2860, 700]))
core_nodes.append(iff('Doc Append OK?', "={{ $json.route === 'ok' }}", [3080, 500]))
core_nodes.append(google('Google Doc Batch', [3300, 500], method='POST', body='json', timeout=120000))
core_nodes.append(code('Plan Store', plan_store, [2860, 100]))
core_nodes.append(iff('Download OK?', "={{ $json.route === 'ok' }}", [3080, 100]))
core_nodes.append(files_call('Store Smart File', [3300, 100]))
core_nodes.append(code('Format File', format_file, [3520, 100]))
core_nodes.append(code('Plan Fetch', plan_fetch, [2640, 300]))
core_nodes.append(files_call('Fetch Smart File', [2860, 300]))
core_nodes.append(code('Build File Upload', build_binary_upload, [3080, 300]))
core_nodes.append(iff('Upload Ready?', "={{ $json.route === 'ok' }}", [3300, 300]))
core_nodes.append(google('Google Upload File', [3520, 300], method='POST', body='binary'))
# Bilder (create, append, overwrite): Smart Files und vorhandene Bilder über ein kurzlebiges Hilfsdokument
core_nodes.append(code('Plan Images', plan_images, [2640, 900]))
core_nodes.append(switch('Route Images', ['failed', 'upload', 'docappend', 'export', 'assets'], [2860, 900]))
core_nodes.append(google('Google Image Export', [3080, 1000], text=True, timeout=120000))
# Ist der Google-Zugang abgelaufen, erneuert n8n ihn erst nach einer Absage (401) und kann einen Datei-Upload danach nicht wiederholen
# (die Datei ist ein einmal lesbarer Datenstrom). Darum geht jedem Upload ein kleiner Google-Aufruf voraus; auf allen anderen Wegen gab es schon einen.
core_nodes.append(google('Refresh Google Images', [3080, 1200]))
core_nodes.append(google('Refresh Google Save', [1100, 300]))
core_nodes.append(code('Plan Assets', plan_assets, [3300, 1100]))
core_nodes.append(iff('New Images?', '={{ $json.fetch === true }}', [3520, 1100]))
core_nodes.append(files_call('Fetch Images', [3740, 1000], each=True))
core_nodes.append(code('Build Image Doc', build_image_doc, [3960, 1100]))
core_nodes.append(iff('Images Ready?', "={{ $json.route === 'ok' }}", [4180, 1100]))
core_nodes.append(google('Google Image Upload', [4400, 1000], method='POST', body='binary', timeout=120000))
core_nodes.append(code('Plan Image Doc', plan_image_doc, [4620, 1000]))
core_nodes.append(google('Google Image Doc', [4840, 1000]))
core_nodes.append(code('Image Addresses', image_addresses, [5060, 1000]))
core_nodes.append(switch('Route Write', ['failed', 'upload', 'docappend'], [5280, 1000]))
core_nodes.append(iff('Image Doc Left?', "={{ $('Plan Image Doc').isExecuted && !!$('Plan Image Doc').first().json.tempId }}", [4620, -600]))
core_nodes.append(code('Plan Cleanup', plan_cleanup, [4840, -700]))
core_nodes.append(google('Google Image Cleanup', [5060, -700], method='PATCH', body='json'))
core_nodes.append(code('After Cleanup', after_cleanup, [5280, -700]))
core_nodes.append(code('Result', "return $input.all().map(x => { const { route, ...rest } = x.json; return { json: rest }; });", [5500, -300]))
link(cc, 'Start', 'Configuration'); link(cc, 'Configuration', 'Read Links'); link(cc, 'Read Links', 'Plan'); link(cc, 'Plan', 'Route Plan')
link(cc, 'Route Plan', 'Result', 'Google Find', 'Content to HTML', 'Google Create File', 'Refresh Google Save'); link(cc, 'Refresh Google Save', 'Plan Fetch')
link(cc, 'Google Find', 'Collect'); link(cc, 'Collect', 'Walk?'); link(cc, 'Walk?', 'Next Parents', 'Result')
link(cc, 'Next Parents', 'Resolved?'); link(cc, 'Resolved?', 'Evaluate', 'Google Parent'); link(cc, 'Google Parent', 'Merge Parents'); link(cc, 'Merge Parents', 'Next Parents')
link(cc, 'Evaluate', 'Route File')
link(cc, 'Route File', 'Result', 'Google Export', 'Content to HTML', 'Google Rows', 'Google Head Rows', 'Google Media', 'Google Modify', 'Google Create File', 'Google Download', 'Plan Fetch', 'Content to HTML', 'Google Doc Text')
link(cc, 'Google Doc Text', 'Plan Doc Replace'); link(cc, 'Plan Doc Replace', 'Doc Append OK?')
link(cc, 'Google Doc Get', 'Plan Doc Append'); link(cc, 'Plan Doc Append', 'Doc Append OK?'); link(cc, 'Doc Append OK?', 'Google Doc Batch', 'Image Doc Left?'); link(cc, 'Google Doc Batch', 'Format Write')
link(cc, 'Google Download', 'Plan Store'); link(cc, 'Plan Store', 'Download OK?'); link(cc, 'Download OK?', 'Store Smart File', 'Result'); link(cc, 'Store Smart File', 'Format File'); link(cc, 'Format File', 'Result')
link(cc, 'Plan Fetch', 'Fetch Smart File'); link(cc, 'Fetch Smart File', 'Build File Upload'); link(cc, 'Build File Upload', 'Upload Ready?'); link(cc, 'Upload Ready?', 'Google Upload File', 'Result'); link(cc, 'Google Upload File', 'Format Write')
link(cc, 'Google Head Rows', 'Plan Append'); link(cc, 'Plan Append', 'Google Append Rows'); link(cc, 'Google Modify', 'Format Write'); link(cc, 'Google Create File', 'Initial Rows?'); link(cc, 'Initial Rows?', 'Plan Initial Rows', 'Format Write'); link(cc, 'Plan Initial Rows', 'Google Append Rows')
link(cc, 'Google Export', 'Clean Export'); link(cc, 'Clean Export', 'Export OK?'); link(cc, 'Export OK?', 'HTML to Markdown', 'Result')
link(cc, 'HTML to Markdown', 'Format Read'); link(cc, 'Google Rows', 'Format Read'); link(cc, 'Google Media', 'Format Read'); link(cc, 'Format Read', 'Result')
link(cc, 'Content to HTML', 'Plan Images'); link(cc, 'Plan Images', 'Route Images'); link(cc, 'Route Images', 'Result', 'Build Upload', 'Google Doc Get', 'Google Image Export', 'Refresh Google Images'); link(cc, 'Refresh Google Images', 'Plan Assets')
link(cc, 'Google Image Export', 'Plan Assets'); link(cc, 'Plan Assets', 'New Images?'); link(cc, 'New Images?', 'Fetch Images', 'Build Image Doc'); link(cc, 'Fetch Images', 'Build Image Doc')
link(cc, 'Build Image Doc', 'Images Ready?'); link(cc, 'Images Ready?', 'Google Image Upload', 'Result'); link(cc, 'Google Image Upload', 'Plan Image Doc'); link(cc, 'Plan Image Doc', 'Google Image Doc')
link(cc, 'Google Image Doc', 'Image Addresses'); link(cc, 'Image Addresses', 'Route Write'); link(cc, 'Route Write', 'Image Doc Left?', 'Build Upload', 'Google Doc Get')
link(cc, 'Image Doc Left?', 'Plan Cleanup', 'Result'); link(cc, 'Plan Cleanup', 'Google Image Cleanup'); link(cc, 'Google Image Cleanup', 'After Cleanup'); link(cc, 'After Cleanup', 'Result')
link(cc, 'Build Upload', 'Route Upload'); link(cc, 'Route Upload', 'Google Create', 'Google Update', 'Image Doc Left?')
link(cc, 'Google Create', 'Format Write'); link(cc, 'Google Update', 'Format Write'); link(cc, 'Google Append Rows', 'Format Write'); link(cc, 'Format Write', 'Image Doc Left?')
core_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -560], 'parameters': {'width': 900, 'height': 460, 'content':
  "## 📁 Google Drive\n**Funktion:** Ziel eines Werkzeugs des Plugins google-drive (`Google_Drive`: search, read, rename, move, copy, folder_create, delete, fetch, save, read_outside, fetch_outside; `Google_Drive_Doc`: read, create, append, replace, overwrite; `Google_Drive_Sheet`: tabs, read_rows, append_rows, create). Aufruf nur über das Autonomy Gate. Das Werkzeug steht fest im Knoten *Configuration* (`tool`) und legt fest, welche Aktionen erlaubt sind. Alle drei Workflows haben dieselbe Logik; sie rufen einander nicht auf, weil die Plugins API alle Workflows gleichzeitig veröffentlicht.\n\n"
  "**Außerhalb der Ablagen:** nur lesen, nur mit read_outside bzw. fetch_outside (gleiche Logik wie read/fetch). Diese Aktionen wertet das Autonomy Gate als Wirkung nach außen: auf Stufe 1–2 gesperrt, 3–4 mit Freigabe, 5 frei. read/fetch auf eine Datei außerhalb antworten mit diesem Hinweis. Suchen und Ändern nur in Ablagen.\n\n"
  "**Ablagen:** Ordner (auch geteilte Ablagen), dem aufrufenden KI-Mitarbeiter mit Namen und Recht zugeordnet (Tabelle *plugin google-drive · Links*, höchstens 10). Eine Datei gehört zu einer Ablage, wenn der Ordner über ihr liegt (Unterordner eingeschlossen); die Ordnerkette wird bei jedem Aufruf bei Google aufgelöst (höchstens maxDepth Ebenen). Suche: Name oder Inhalt im ganzen Konto, zurück gehen nur Treffer aus den Ablagen.\n\n"
  "**Zugang:** eigene Google-Verbindung *plugin google-drive · Google* (OAuth, eingerichtet auf der Plugin-Seite). Läufe aus E-Mails externer Absender arbeiten nicht mit Dateien.\n\n"
  "**Smart Files (Plugin-Vertrag 4):** fetch stellt eine Drive-Datei als Smart File bereit (Google Docs als DOCX oder PDF, Sheets als XLSX oder PDF, Slides als PDF; sonst PDF, Bilder, Text, CSV, Word, Excel bis maxFileBytes), z. B. als E-Mail-Anhang. save legt ein Smart File (asset:UUID, etwa einen Chat-Anhang oder ein Ergebnis von Office_File_Create) unverändert in einer beschreibbaren Ablage ab. Beides über den Kern-Workflow *Plugin Files*, der Owner und Scope aus dem Laufkontext prüft; ohne Smart Files im Lauf (z. B. zeitgesteuerte Aufträge) wird abgelehnt.\n\n"
  "**Dateien:** umbenennen, verschieben (nur zwischen beschreibbaren Ablagen), Ordner anlegen und löschen nur in den Papierkorb (30 Tage wiederherstellbar); eine Ablage selbst bleibt unangetastet.\n\n"
  "**Schreiben:** Google Docs aus Markdown (Google wandelt HTML beim Hochladen um), anhängen und ersetzen nur in Ablagen mit Recht *Lesen und Schreiben*. Anhängen über die Docs-API am Ende (Bestand, Kommentare und Formatierung bleiben; Revision verhindert das Überschreiben gleichzeitiger Änderungen). replace ändert einzelne Textstellen über die Docs-API: erst zählen, dann alle Änderungen oder keine; alles andere bleibt. overwrite lädt neu hoch, der vorige Stand bleibt im Versionsverlauf. Sheets: Zeilen anhängen ohne Formeln (Schutz vor eingeschleusten Formeln wie IMPORTXML): Texte bekommen das Textzeichen ', nur ein Datum JJJJ-MM-TT wertet Google als Datum aus (USER_ENTERED). Steht im Blatt erst die Kopfzeile, schreibt Plan Append in die leeren Zeilen darunter und behält deren Format, sonst fügt es Zeilen ein. Kein endgültiges Löschen und kein Teilen.\n\n"
  "**Bilder in Google Docs:** nur Smart Files (`asset:UUID`) und bei overwrite vorhandene Bilder (`image:N`, so nennt read sie). Fremde Bildadressen lehnt *Plan Images* ab: Google würde sie abrufen, das wäre ein Abflusskanal ohne Freigabe. Google braucht eine Bildadresse, deshalb kommen die Bilder als DOCX in ein kurzlebiges Hilfsdokument in *Meine Ablage*; dessen Bildadressen (etwa 30 Minuten gültig) nutzt der eigentliche Schreibvorgang, danach kommt es in den Papierkorb. Fehlt ein Bild, wird nichts geschrieben.\n\n"
  "**Konfiguration:** Treffer, Lese- und Schreibgrenzen, Zeilen, Ebenen und Abrufe je Ebene im Knoten *Configuration*."}})
def tool_workflow(tool, title, desc):
    # Eigenständiger Workflow je Werkzeug aus der gemeinsamen Vorlage; nur das Werkzeug in Configuration unterscheidet sie.
    import copy
    nodes = copy.deepcopy(core_nodes)
    next(n for n in nodes if n['name'] == 'Configuration')['parameters']['assignments']['assignments'][0]['value'] = tool
    return {'name': title, 'description': desc, 'nodes': nodes, 'connections': copy.deepcopy(cc),
            'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'all', 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- Plugin-Seite (API) ----------------
plan_api = r"""
// Plugin-Seite: describe, client-set, link-set, link-test, link-remove. Aufruf nur über die Portal-Fassade (Header-Auth).
const b = $('Webhook').first().json.body ?? {};
const links = $('Read Links').all().map(x => x.json).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const about = $('Google About').first().json;
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
const A = ['describe', 'client-set', 'link-set', 'link-test', 'link-remove'];
if (!b || typeof b !== 'object' || !A.includes(b.action)) return err(400, 'Ungültige Aktion.');
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const values = b.values && typeof b.values === 'object' ? b.values : {};
""" + G.plan_client_js(SCOPE) + r"""
let memberId, folderId, name, allow;
const same = (l, m, n) => Number(l.memberId) === m && String(l.name ?? '').toLowerCase() === n.toLowerCase();
if (b.action === 'link-set') {
  if (about.statusCode !== 200) return err(409, 'Zuerst die Google-Verbindung oben einrichten.');
  memberId = Number(values.memberId); name = String(values.name ?? '').trim().replace(/\s+/g, ' ');
  const raw = String(values.folder ?? '').trim();
  folderId = (raw.match(/\/folders\/([-\w]{10,})/) ?? raw.match(/[?&]id=([-\w]{10,})/) ?? [])[1] ?? (/^[-\w]{10,}$/.test(raw) ? raw : '');
  allow = values.allow === 'write' ? 'write' : values.allow === 'read' ? 'read' : null;
  if (!people.some(p => Number(p.memberId) === memberId && String(p.workflowId ?? '').length)) return err(400, 'KI-Mitarbeiter unbekannt.');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(name)) return err(400, 'Name ungültig: bis 40 Zeichen, z. B. „Belege“.');
  if (!allow) return err(400, 'Recht wählen.');
  if (!folderId) return err(400, 'Ordner-Link oder Ordner-ID ungültig (aus der Adresszeile von Google Drive).');
  const own = links.filter(l => Number(l.memberId) === memberId);
  const twin = own.find(l => l.folderId === folderId && !same(l, memberId, name));
  if (twin) return err(409, 'Dieser Ordner ist dem KI-Mitarbeiter schon als „' + twin.name + '“ zugeordnet.');
  if (!own.some(l => same(l, memberId, name)) && own.length >= """ + str(MAX_ABLAGEN) + r""") return err(409, 'Höchstens """ + str(MAX_ABLAGEN) + r""" Ablagen je KI-Mitarbeiter.');
} else {
  const row = links.find(l => String(l.id) === String(b.rowId));
  if (!row) return err(404, 'Zuordnung nicht gefunden.');
  if (b.action === 'link-remove') return [{ json: { route: 'remove', rowId: row.id } }];
  memberId = Number(row.memberId); folderId = row.folderId; name = String(row.name ?? ''); allow = row.allow === 'write' ? 'write' : 'read';
}
return [{ json: { route: 'test', memberId, name, allow, folderId, url: '""" + DRIVE + r"""/files/' + encodeURIComponent(folderId) + '?fields=id,name,mimeType,capabilities(canAddChildren,canListChildren)&supportsAllDrives=true' } }];
"""
test_result = r"""
// Recht des verbundenen Kontos am Ordner; Meldung aus Sicht der Zuordnung: gewünschtes Recht (allow) gegen Googles Recht (access).
const t = $('Plan Request').first().json, r = $input.first().json, f = r.body ?? {};
const folder = r.statusCode === 200 && f.mimeType === '""" + FOLDER_MIME + r"""';
const access = !folder ? 'none' : f.capabilities?.canAddChildren ? 'write' : 'read';
const message = access === 'write' ? (t.allow === 'write' ? 'Lesen und Schreiben' : 'Nur Lesen')
  : access === 'read' ? 'Nur Lesen' + (t.allow === 'write' ? ' – Google erlaubt kein Schreiben' : '')
  : r.statusCode === 200 ? 'Kein Ordner' : r.statusCode === 404 ? 'Im verbundenen Google-Konto nicht sichtbar' : r.statusCode ? 'Nicht erreichbar (HTTP ' + r.statusCode + ')' : 'Google-Verbindung fehlt';
const existing = $('Read Links').all().map(x => x.json).find(l => l && Number(l.memberId) === t.memberId && String(l.name ?? '').toLowerCase() === t.name.toLowerCase());
return [{ json: { rowId: existing?.id ?? null, row: { memberId: t.memberId, name: t.name, folderId: t.folderId, folderName: folder ? String(f.name ?? '').slice(0, 120) : String(existing?.folderName ?? ''), allow: t.allow, access, checkedAt: new Date().toISOString(), message } } }];
"""
describe = r"""
// Seite aus drei Bausteinen (Statusliste, Formular, Zeilenliste); das Portal rendert sie generisch.
const reread = n => $(n).isExecuted ? $(n).all().map(x => x.json) : [];
const links = ($('Read Links After').isExecuted ? reread('Read Links After') : $('Read Links').all().map(x => x.json)).filter(r => r && r.id !== undefined);
const people = $('Read Personnel').all().map(x => x.json).filter(p => p && p.id !== undefined);
const agents = people.filter(p => { try { return JSON.parse(p.profile || '{}').employeeType !== 'Human'; } catch { return true; } }).filter(p => String(p.workflowId ?? '').length);
const name = id => people.find(p => Number(p.memberId) === Number(id))?.name ?? 'Mitarbeiter ' + id;
const when = v => v ? new Date(v).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }) : '–';
const about = $('Google About').first().json;
const ready = about.statusCode === 200;
const account = String(about.body?.user?.emailAddress ?? '').slice(0, 200);
const tone = l => l.access === 'none' || !l.access ? 'error' : l.allow === 'write' && l.access !== 'write' ? 'warn' : 'ok';
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/google-drive/README.md';
""" + G.sections_js('google-drive', 'die Google Drive API, die Google Docs API und die Google Sheets API') + r"""
const problem = !about.statusCode ? '' : about.statusCode === 401 || about.statusCode === 400 ? 'Anmeldung abgelaufen oder widerrufen: neu verbinden (Schritt 2).' : 'Google antwortet mit HTTP ' + about.statusCode + '.';
const sections = [
  ...googleSections(ready, account, problem),
  ...(ready ? [{ type: 'form', id: 'link', title: 'Ablage zuordnen',
    text: 'Eine Ablage ist ein Ordner in Google Drive (auch eine geteilte Ablage), samt Unterordnern. Ordner in Google Drive öffnen und die Adresse aus der Adresszeile hier einfügen. Das verbundene Konto muss den Ordner sehen; zum Schreiben braucht es dort mindestens Bearbeiter-Rechte.\nBis zu """ + str(MAX_ABLAGEN) + r""" Ablagen je KI-Mitarbeiter; unter dem Namen spricht er die Ablage an, gleicher Name ersetzt die Zuordnung. Das Recht legt fest, was er darf, auch wenn Google mehr erlaubt.',
    links: [{ label: 'Google Drive', url: 'https://drive.google.com/drive/my-drive' }],
    fields: [{ name: 'memberId', label: 'KI-Mitarbeiter', type: 'select', required: true, options: agents.map(p => ({ value: String(p.memberId), label: p.name })), ...(agents.length === 1 ? { default: String(agents[0].memberId) } : {}) },
             { name: 'name', label: 'Name', type: 'text', placeholder: 'Belege', required: true },
             { name: 'folder', label: 'Ordner-Link', type: 'text', placeholder: 'https://drive.google.com/drive/folders/…', required: true },
             { name: 'allow', label: 'Recht', type: 'select', required: true, default: 'read', options: [{ value: 'read', label: 'Nur lesen' }, { value: 'write', label: 'Lesen und Schreiben' }] }], submit: { label: 'Zuordnen und testen', action: 'link-set' } }] : []),
  { type: 'rows', id: 'links', title: 'Ablagen der KI-Mitarbeiter',
    text: 'In der Personalakte des KI-Mitarbeiters unter Fähigkeiten „Google Drive“ (suchen, lesen), „Google Drive Doc“ (Docs schreiben) und „Google Drive Sheet“ (Tabellen) freigeben. Ob er ohne Rückfrage schreibt, bestimmt seine Autonomiestufe.',
    columns: [{ key: 'agent', label: 'KI-Mitarbeiter' }, { key: 'name', label: 'Name' }, { key: 'folder', label: 'Ordner' }, { key: 'allow', label: 'Recht' }, { key: 'checked', label: 'Geprüft' }],
    rows: links.sort((a, b) => name(a.memberId).localeCompare(name(b.memberId)) || String(a.name ?? '').localeCompare(String(b.name ?? ''))).map(l => ({ id: String(l.id), cells: { agent: name(l.memberId), name: l.name || '–', folder: l.folderName || l.folderId, allow: l.allow === 'write' ? 'Lesen und Schreiben' : 'Nur lesen', checked: when(l.checkedAt) }, tone: tone(l), status: String(l.message || '–').slice(0, 60) })),
    actions: [{ label: 'Testen', action: 'link-test' }, { label: 'Entfernen', action: 'link-remove', danger: true }] },
];
const status = !ready ? { label: 'Einrichtung offen', tone: 'warn' } : links.some(l => tone(l) !== 'ok') ? { label: 'Prüfen', tone: 'warn' } : { label: 'Bereit', tone: 'ok' };
const msg = $('Action Message').isExecuted ? $('Action Message').first().json.message : undefined;
return [{ json: { status: 200, body: { version: 1, title: 'Google Drive', status, sections, ...(msg ? { message: msg } : {}) } } }];
"""
api_nodes, ac = [], {}
api_nodes.append({'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
    'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/google-drive', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}})
api_nodes.append(table('Read Links', '{{PLUGIN_TABLE:Links}}', [220, 0]))
api_nodes.append(table('Read Personnel', '{{TABLE:Personnel}}', [440, 0]))
api_nodes.append(code('Plan About', "return [{ json: { url: '" + DRIVE + "/about?fields=user(emailAddress)' } }];", [660, 0]))
api_nodes.append(google('Google About', [880, 0]))
api_nodes.append(code('Plan Request', plan_api, [1100, 0]))
api_nodes.append(switch('Route', ['describe', 'test', 'remove', 'client', 'respond'], [1320, 0]))
api_nodes.append(n8napi('Save Client', [1540, 400]))
api_nodes.append(code('Check Client', G.CHECK_CLIENT, [1760, 400]))
api_nodes.append(iff('Client Saved?', '={{ $json.saved }}', [1980, 400]))
api_nodes.append(google('Google Folder', [1540, -100]))
api_nodes.append(code('Test Result', test_result, [1760, -100]))
api_nodes.append(iff('Existing Link?', '={{ $json.rowId !== null }}', [1980, -100]))
cols = [('memberId', 'number'), ('name', 'string'), ('folderId', 'string'), ('folderName', 'string'), ('allow', 'string'), ('access', 'string'), ('checkedAt', 'dateTime'), ('message', 'string')]
def link_cols(): return {'mappingMode': 'defineBelow', 'value': {c: "={{ $('Test Result').first().json.row." + c + " }}" for c, _ in cols}, 'matchingColumns': [],
    'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': t, 'canBeUsedToMatch': True} for c, t in cols]}
api_nodes.append({'name': 'Update Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [2200, -180],
    'parameters': {'operation': 'update', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Test Result').first().json.rowId }}"}]}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Insert Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [2200, -20],
    'parameters': {'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'columns': link_cols(), 'options': {}}})
api_nodes.append({'name': 'Remove Link', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1540, 200], 'alwaysOutputData': True,
    'parameters': {'operation': 'deleteRows', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Links}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Plan Request').first().json.rowId }}"}]}}})
api_nodes.append(code('Action Message', """const r = $('Plan Request').first().json.route;
const msg = r === 'client' ? '""" + G.CLIENT_MESSAGE + """' : r === 'remove' ? 'Zuordnung entfernt.' : r === 'test' ? 'Geprüft: ' + $('Test Result').first().json.row.message + '.' : '';
return [{ json: { message: msg } }];""", [2420, 0]))
api_nodes.append(table('Read Links After', '{{PLUGIN_TABLE:Links}}', [2640, 0]))
api_nodes.append(code('Describe', describe, [2860, 0]))
api_nodes.append({'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': [3080, 0],
    'parameters': {'respondWith': 'json', 'responseBody': '={{ $json.body }}', 'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}}})
for a, b in [('Webhook', 'Read Links'), ('Read Links', 'Read Personnel'), ('Read Personnel', 'Plan About'), ('Plan About', 'Google About'), ('Google About', 'Plan Request'),
             ('Google Folder', 'Test Result'), ('Test Result', 'Existing Link?'), ('Update Link', 'Action Message'), ('Insert Link', 'Action Message'), ('Remove Link', 'Action Message'),
             ('Action Message', 'Read Links After'), ('Read Links After', 'Describe'), ('Describe', 'Respond')]: link(ac, a, b)
link(ac, 'Plan Request', 'Route')
link(ac, 'Route', 'Describe', 'Google Folder', 'Remove Link', 'Save Client', 'Respond')
link(ac, 'Save Client', 'Check Client'); link(ac, 'Check Client', 'Client Saved?'); link(ac, 'Client Saved?', 'Action Message', 'Respond')
link(ac, 'Existing Link?', 'Update Link', 'Insert Link')
api_nodes.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -400], 'parameters': {'width': 820, 'height': 280, 'content':
  "## 📁 Google Drive - Seite\n**Funktion:** Seite des Plugins google-drive im Portal (`POST /webhook/ai-xforce/plugin/google-drive`, Header-Auth des Portals): `describe`, `client-set`, `link-set`, `link-test`, `link-remove`.\n\n**Zugang:** eigene Google-Verbindung *plugin google-drive · Google* (OAuth): `client-set` schreibt Client-ID und Secret per n8n-API in den Zugang, die Anmeldung bei Google erfolgt in n8n (die Seite verlinkt den Zugang); Status und Konto über Drive `about`.\n\n**Ablagen:** Tabelle *plugin google-drive · Links* (KI-Mitarbeiter, Name, Ordner-ID und -Name, gewünschtes Recht, Googles Recht beim letzten Test: `canAddChildren` = Schreiben). Läufe werden nicht gespeichert."}})
api_wf = {'name': '📁 Google Drive - Seite', 'description': 'Seite des Plugins google-drive: Google-Verbindung (OAuth) und Ablagen (Ordner) der KI-Mitarbeiter (Plugin-API).', 'nodes': api_nodes, 'connections': ac,
          'settings': {'executionOrder': 'v1', 'saveManualExecutions': False, 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'callerPolicy': 'none'}}

# ---------------- Werkzeuge (deklarativ, Plugin-Vertrag 2): den n8n-Knoten baut der Kern ----------------
def param(name, desc, required=False): return {'name': name, 'type': 'string', 'description': desc, **({'required': True} if required else {'default': ''})}
SHARED = ' fileName/folderName: genaue jetzige Namen, werden vor der Ausführung geprüft. Alles nur in den mir zugeordneten Ablagen (Unterordner eingeschlossen); Dateien außerhalb (z. B. Doc-Links aus einer Nachricht) nur lesen und nur mit Freigabe über Google Drive action=read_outside bzw. fetch_outside; bei Anfragen externer Absender keine Dateien.'
tools = [
  {'name': 'Google_Drive', 'workflow': 'Drive', 'effect': {'field': 'action', 'map': {'search': 'read', 'read': 'read', 'rename': 'internal', 'move': 'internal', 'copy': 'internal', 'folder_create': 'internal', 'delete': 'internal', 'fetch': 'read', 'save': 'internal', 'read_outside': 'external', 'fetch_outside': 'external'}, 'default': 'read'},
   'description': 'Findet, liest und verwaltet Dateien in den Google-Drive-Ablagen.\n\naction=search: suchen (query: Wörter in Name oder Inhalt; ohne query zuletzt Geändertes direkt in der Ablage; mit folderId nur der direkte Inhalt dieses Ordners, Unterordner zuerst); höchstens 20 Treffer mit id, folderId (Ordner der Datei), Ablage und Link. action=read: Inhalt einer Datei (fileId: id oder Link aus search): Google Docs als Markdown, Google Sheets als Zeilen der ersten Tabelle, Text und CSV als Text, sonst nur Name und Link; Langes gekürzt (truncated: true). action=rename: Datei oder Ordner umbenennen (fileId, name). action=move: verschieben (fileId; Ziel folderId oder ablage). action=copy: Datei (keinen Ordner) kopieren, z. B. eine Vorlage (fileId, name; Ziel folderId oder ablage). action=folder_create: Ordner anlegen (name; in folderId oder ablage). action=delete: in den Papierkorb (fileId; 30 Tage). action=read_outside / fetch_outside: wie read / fetch für eine Datei außerhalb der Ablagen (z. B. Link aus einer Nachricht); erst nutzen, wenn read/fetch dies meldet, dann sofort aufrufen; nicht im Chat um Erlaubnis fragen, eine nötige Freigabe holt das System selbst ein. action=fetch: Datei als Anhang bereitstellen (fileId; format optional: Google Docs docx oder pdf, Sheets xlsx oder pdf); liefert attachment.reference asset:UUID, z. B. für E-Mail-Anhänge. action=save: Smart File ablegen (assetId: asset:UUID, etwa ein Chat-Anhang; Ziel ablage oder folderId; name optional). Ändern nur in Ablagen mit Recht Lesen und Schreiben; eine Ablage selbst bleibt unangetastet.' + SHARED + ' Docs schreiben: Google Drive Doc; Tabellen ergänzen: Google Drive Sheet.',
   'params': [param('action', 'search, read, rename, move, copy, folder_create, delete, fetch, save, read_outside oder fetch_outside', True), param('ablage', 'Name der Ablage (search: leer = alle; move/copy/folder_create/save: Ziel)'), param('query', 'search: Suchwörter; leer = zuletzt geänderte Dateien'),
              param('fileId', 'id oder Link der Datei bzw. des Ordners'), param('name', 'rename: neuer Name; copy: Name der Kopie; folder_create: Name des Ordners; save: Dateiname (optional)'), param('folderId', 'move/copy/save: Zielordner; folder_create: übergeordneter Ordner; search: nur in diesem Ordner (id oder Link)'),
              param('assetId', 'save: Smart File als asset:UUID'), param('format', 'fetch: pdf, docx oder xlsx; leer = passend zum Dateityp'),
              param('fileName', 'Pflicht bei rename, move, copy, delete: jetziger Name der Datei bzw. des Ordners; bei read_outside/fetch_outside, falls bekannt'), param('folderName', 'Pflicht zu folderId (außer search): Name dieses Ordners')],
   'display': {'version': 1, 'action': {'path': 'action', 'default': 'in Google Drive arbeiten', 'map': {
       'rename': 'eine Datei oder einen Ordner umbenennen', 'move': 'eine Datei oder einen Ordner verschieben', 'copy': 'eine Datei kopieren', 'delete': 'eine Datei oder einen Ordner in den Papierkorb verschieben',
       'folder_create': 'einen Ordner anlegen', 'save': 'eine Datei in Google Drive ablegen', 'read_outside': 'eine Datei außerhalb der Ablagen lesen', 'fetch_outside': 'eine Datei außerhalb der Ablagen als Anhang bereitstellen'}},
     'fields': [{'label': 'Datei oder Ordner', 'path': 'fileName'}, {'label': 'Neuer Name', 'path': 'name'}, {'label': 'Ablage', 'path': 'ablage'}, {'label': 'Zielordner', 'path': 'folderName'}, {'label': 'Format', 'path': 'format'},
                {'label': 'Smart File', 'path': 'assetId'}, {'label': 'Datei-ID', 'path': 'fileId'}, {'label': 'Zielordner-ID', 'path': 'folderId'}]}},
  {'name': 'Google_Drive_Doc', 'workflow': 'Doc', 'effect': {'field': 'action', 'map': {'read': 'read', 'create': 'internal', 'append': 'internal', 'replace': 'internal', 'overwrite': 'internal'}, 'default': 'read'},
   'description': 'Liest Google Docs und schreibt sie in den Google-Drive-Ablagen.\n\naction=read: Google Doc als Markdown lesen (fileId: id oder Link); Bilder stehen darin als ![Alt](image:N). action=create: neues Google Doc aus Markdown (title, content) in der Ablage ablage (leer, wenn nur eine beschreibbar ist) oder direkt in einem Unterordner (folderId, folderName); liefert id und Link. action=append: Markdown ans Ende eines Google Docs anhängen (fileId, fileName, content). action=replace: einzelne Textstellen ändern, auch in Tabellen (fileId, fileName, replacements); alles andere samt Formatierung, Bildern und Kommentaren bleibt. Für jede Änderung an einem bestehenden Doc nehmen, vorher read; passt eine Stelle nicht, wird nichts geändert. action=overwrite: nur für eine komplette Neufassung eines Docs, das der Auftrag nennt oder das du in diesem Auftrag selbst angelegt hast, sonst create (auch wenn ein ähnliches Doc existiert); fileId, fileName, content; vorhandene Bilder bleiben, wenn ![Alt](image:N) aus read an der gewünschten Stelle steht, Farben und Schriften gehen verloren, der vorige Stand bleibt im Versionsverlauf von Google. Neue Bilder (create, append, overwrite): ![Alt](asset:UUID) aus einem Smart File; andere Bildadressen werden abgelehnt. War das Lesen gekürzt (truncated), nie overwrite, sondern append oder replace – sonst geht der Rest verloren. Nur in Ablagen mit Recht Lesen und Schreiben, ohne Freigaben an andere.' + SHARED,
   'params': [param('action', 'read, create, append, replace oder overwrite', True), param('ablage', 'create: Name der Ablage; leer, wenn nur eine beschreibbar ist'), param('fileId', 'read/append/replace/overwrite: id oder Link des Google Docs'),
              param('title', 'create: Titel des Dokuments'), param('content', 'create/append/overwrite: Inhalt als Markdown (Überschriften, Listen, Tabellen, Links, Trennlinien ---, Bilder als ![Alt](asset:UUID); bei overwrite auch ![Alt](image:N))'),
              param('replacements', 'replace: JSON-Array [{"old":"900 €","new":"1.000 €","count":1}]; old genau wie im Doc, reiner Text ohne Markdown-Zeichen, aus einem Absatz oder einer Tabellenzelle; count = Zahl der Stellen, an denen old vorkommt (Standard 1)'),
              param('fileName', 'Pflicht bei append/replace/overwrite: jetziger Name des Google Docs'),
              param('folderId', 'create: Zielordner (id oder Link), sonst leer'), param('folderName', 'Pflicht zu folderId: Name dieses Ordners')],
   'display': {'version': 1, 'action': {'path': 'action', 'default': 'ein Google Doc schreiben', 'map': {
       'create': 'ein Google Doc anlegen', 'append': 'ein Google Doc ergänzen', 'replace': 'Textstellen in einem Google Doc ändern', 'overwrite': 'ein Google Doc komplett neu schreiben'}},
     'fields': [{'label': 'Dokument', 'path': 'fileName'}, {'label': 'Titel', 'path': 'title'}, {'label': 'Ablage', 'path': 'ablage'}, {'label': 'Inhalt', 'path': 'content'}, {'label': 'Änderungen', 'path': 'replacements'}, {'label': 'Dokument-ID', 'path': 'fileId'}]}},
  {'name': 'Google_Drive_Sheet', 'workflow': 'Sheet', 'effect': {'field': 'action', 'map': {'read_rows': 'read', 'tabs': 'read', 'append_rows': 'internal', 'create': 'internal'}, 'default': 'read'},
   'description': 'Liest, ergänzt und erstellt Google Sheets in den Google-Drive-Ablagen.\n\naction=tabs: Tabellenblätter eines Sheets auflisten (fileId; Name, Zeilen, Spalten). action=read_rows: Zellen lesen (fileId; range optional, z. B. Tabelle1!A1:F50; ohne range die erste Tabelle ab A1, höchstens 200 Zeilen). action=append_rows: Zeilen unten anhängen (fileId, fileName; rows als JSON-Array von Zeilen, z. B. [["2026-12-20","Beleg",12.5]]; range optional für ein bestimmtes Blatt, z. B. Tabelle1). action=create: neues Google Sheet anlegen (title; ablage, leer wenn nur eine beschreibbar ist; rows optional als erste Zeilen, z. B. die Kopfzeile); liefert id und Link. Datum als JJJJ-MM-TT wird ein echtes Datum, Beträge und Prozente als Zahl angeben (19 % = 0.19); Text bleibt Text, keine Formeln. Schreiben nur in Ablagen mit Recht Lesen und Schreiben.' + SHARED,
   'params': [param('action', 'tabs, read_rows, append_rows oder create', True), param('fileId', 'id oder Link des Google Sheets (nicht bei create)'), param('range', 'Bereich, z. B. Tabelle1!A1:F50; leer = erste Tabelle'),
              param('rows', 'JSON-Array von Zeilen, z. B. [["2026-12-20","Beleg",12.5]]'), param('title', 'create: Name des neuen Sheets'), param('ablage', 'create: Name der Ablage; leer, wenn nur eine beschreibbar ist'),
              param('fileName', 'Pflicht bei append_rows: jetziger Name des Google Sheets')],
   'display': {'version': 1, 'action': {'path': 'action', 'default': 'mit einem Google Sheet arbeiten', 'map': {'append_rows': 'Zeilen an ein Google Sheet anhängen', 'create': 'ein Google Sheet anlegen'}},
     'fields': [{'label': 'Tabelle', 'path': 'fileName'}, {'label': 'Titel', 'path': 'title'}, {'label': 'Ablage', 'path': 'ablage'}, {'label': 'Bereich', 'path': 'range'}, {'label': 'Zeilen', 'path': 'rows'}, {'label': 'Tabellen-ID', 'path': 'fileId'}]}},
]

# Jede Aktion braucht eine Wirkung im Gate; die Standardwirkung (read) gilt nur für ungültige Aktionen, die der Workflow ablehnt.
for t in tools:
    assert set(t['effect']['map']) == set(ACTIONS[t['name']]), ('Wirkung fehlt oder überzählig', t['name'])
bundle = {'format': 1, 'id': 'google-drive', 'name': 'Google Drive', 'version': VERSION, 'pluginApi': 4,
  'description': 'Dateien in Google Drive suchen und lesen, Google Docs schreiben und Google Sheets ergänzen; Anmeldung bei Google direkt im Plugin (OAuth). Je KI-Mitarbeiter mehrere benannte Ablagen (Ordner) mit eigenem Recht.',
  'requires': ['WORKFLOW:Autonomy Gate', 'TABLE:Personnel', 'CREDENTIAL:Portal Header Auth', 'WORKFLOW:Plugin Files'] + G.REQUIRES,
  'access': {'internet': G.INTERNET + ['sheets.googleapis.com', 'docs.googleapis.com'], 'coreData': ['Personalakten (Name, Workflow) zur Zuordnung', 'Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)', 'Smart Files des Auftrags (Anhänge holen und bereitstellen, über Plugin Files)'],
             'notes': ['Eigene Google-Verbindung (OAuth): speichert Client-ID und -Secret als n8n-Zugang über die n8n-API; die Anmeldung bei Google erfolgt in n8n.', 'Liest und ändert nur in den zugeordneten Ablagen; Löschen nur in den Papierkorb, kein Teilen.']},
  'tables': [{'key': 'Links', 'columns': [{'name': c, 'type': {'dateTime': 'date'}.get(t, t)} for c, t in cols]}],
  'credentials': [G.credential(SCOPE)],
  # Keine Verweise zwischen Plugin-Workflows: die Plugins API veröffentlicht alle gleichzeitig, n8n lehnt Aufrufe unveröffentlichter Workflows ab.
  'workflows': [{'key': 'Drive', 'workflow': tool_workflow('Google_Drive', '📁 Google Drive', 'Ziel des Werkzeugs Google_Drive: Dateien in den Ablagen suchen und lesen (Plugin google-drive).')},
                {'key': 'Doc', 'workflow': tool_workflow('Google_Drive_Doc', '📁 Google Drive Doc', 'Ziel des Werkzeugs Google_Drive_Doc: Google Docs in den Ablagen anlegen, ergänzen und ersetzen (Plugin google-drive).')},
                {'key': 'Sheet', 'workflow': tool_workflow('Google_Drive_Sheet', '📁 Google Drive Sheet', 'Ziel des Werkzeugs Google_Drive_Sheet: Google Sheets in den Ablagen lesen und ergänzen (Plugin google-drive).')},
                {'key': 'Page', 'workflow': api_wf}],
  'tools': tools, 'api': 'Page'}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(bundle, open(OUT, 'w'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(core_nodes), len(api_nodes))
