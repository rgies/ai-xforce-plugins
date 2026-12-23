"""Erzeugt plugins/whatsapp/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
SHARED = open(os.path.join(HERE, 'shared.js')).read()
VERSION = '1.1.0'
GRAPH = 'https://graph.facebook.com/v25.0'
HOOK_PATH = 'ai-xforce/plugin/whatsapp/public/webhook'
MAX_FILE = 20 * 1024 * 1024
MAX_LINKS = 10  # Empfänger je KI-Mitarbeiter
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}
N8N = {'n8nApi': {'id': '{{CREDENTIAL:n8n API}}', 'name': 'n8n API - AI Workforce'}}
META = {'whatsAppApi': {'id': '{{PLUGIN_CREDENTIAL:Meta}}', 'name': 'plugin whatsapp · Meta'}}
SECRET = {'crypto': {'id': '{{PLUGIN_CREDENTIAL:App Secret}}', 'name': 'plugin whatsapp · App Secret'}}

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def ref(t): return {'__rl': True, 'mode': 'id', 'value': t}
def table(name, t, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                               'parameters': {'operation': 'get', 'dataTableId': ref(t), 'returnAll': True}}
def write(name, op, t, match, cols, p, **more):
    """Zeile schreiben (update/upsert) bzw. löschen: match und cols = Spalte → Ausdruck; alle Bedingungen müssen zutreffen."""
    prm = {'operation': op, 'dataTableId': ref(t), 'matchType': 'allConditions', 'filters': {'conditions': [{'keyName': k, 'condition': 'eq', 'keyValue': v} for k, v in match.items()]}}
    if cols: prm['columns'] = {'mappingMode': 'defineBelow', 'value': cols, 'matchingColumns': [], 'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': 'number' if c == 'memberId' else 'boolean' if c == 'configured' else 'string', 'canBeUsedToMatch': True} for c in cols]}
    if op != 'deleteRows': prm['options'] = {}
    return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'parameters': prm, **more}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def http(name, method, p, creds, ctype, fmt=None, one=False):
    """Aufruf mit URL (und bei POST/PATCH Körper) aus dem Item; Antwort nie als Fehler. Keine Weiterleitungen: das Token geht nur an die geprüfte Adresse."""
    resp = {'fullResponse': True, 'neverError': True}
    if fmt == 'file': resp.update({'responseFormat': 'file', 'outputPropertyName': 'data'})
    else: resp.update({'responseFormat': 'json'})
    prm = {'method': method, 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType', 'nodeCredentialType': ctype, 'options': {'timeout': 60000 if fmt == 'file' else 20000, 'redirect': {'redirect': {'followRedirects': False}}, 'response': {'response': resp}}}
    if method != 'GET': prm.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': '={{ JSON.stringify($json.body ?? {}) }}'})
    # Teile einer langen Nachricht nacheinander senden, sonst kommen sie in falscher Reihenfolge an.
    if one: prm['options']['batching'] = {'batch': {'batchSize': 1, 'batchInterval': 300}}
    return {'name': name, 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': p, 'onError': 'continueRegularOutput', 'credentials': creds, 'parameters': prm}
def meta(name, method, p, **k): return http(name, method, p, META, 'whatsAppApi', **k)
def respond(name, body, p, kind='json'):
    return {'name': name, 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': p, 'parameters': {'respondWith': kind, 'responseBody': body,
            'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}] + ([{'name': 'Content-Type', 'value': 'text/plain; charset=utf-8'}, {'name': 'X-Content-Type-Options', 'value': 'nosniff'}] if kind == 'text' else [])}}}}
def ingress(name, p):
    """Aufruf von Plugin Ingress je Nachricht; Fehler kommen als Item zurück."""
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.3, 'position': p, 'onError': 'continueRegularOutput',
            'parameters': {'source': 'database', 'workflowId': ref('{{WORKFLOW:Plugin Ingress}}'), 'workflowInputs': {'mappingMode': 'autoMapInputData', 'value': {}, 'matchingColumns': [], 'schema': [], 'attemptToConvertTypes': False, 'convertFieldsToString': False}, 'mode': 'each', 'options': {'waitForSubWorkflow': True}}}
def sticky(text, w=860, h=420, y=-520): return {'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, y], 'parameters': {'width': w, 'height': h, 'content': text}}
def link(c, a, *outs): c[a] = {'main': [[{'node': n, 'type': 'main', 'index': 0} for n in ([b] if isinstance(b, str) else b or [])] for b in outs]}
QUIET = {'executionOrder': 'v1', 'saveManualExecutions': False, 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none'}

# ---------------- Auslöser-Workflow ----------------
check_verify = r"""
// Prüfung der Webhook-Adresse durch Meta (GET): nur mit dem Verify-Token dieser Installation, sonst 403. Die Challenge ist eine kurze Kennung.
const q = $('Meta Verify (GET)').first().json.query ?? {}, s = $input.all().map(i => i.json).find(r => r && r.key === 'main');
const token = String(s?.verifyToken ?? ''), challenge = String(q['hub.challenge'] ?? '');
const ok = token.length >= 16 && q['hub.mode'] === 'subscribe' && String(q['hub.verify_token'] ?? '') === token && /^[A-Za-z0-9_-]{1,100}$/.test(challenge);
return [{ json: { status: ok ? 200 : 403, body: ok ? challenge : 'forbidden' } }];
"""
read_raw = r"""
// Rohinhalt so lesen, wie Meta ihn signiert hat (Bytes, nicht neu serialisiert). Ohne Signaturkopf oder bei Übergröße endet der Lauf hier.
const item = $input.first(), sig = String(item.json.headers?.['x-hub-signature-256'] ?? '').toLowerCase();
if (!item.binary?.data || !/^sha256=[0-9a-f]{64}$/.test(sig)) return [];
const buf = await this.helpers.getBinaryDataBuffer(0, 'data');
if (!buf.length || buf.length > 1048576) return [];
return [{ json: { signature: sig.slice(7), raw: buf.toString('utf8') }, binary: { data: item.binary.data } }];
"""
verify_event = r"""
// Echtheit: HMAC über den Rohinhalt muss zur Signatur passen; ohne eingerichtetes App-Secret wird nichts angenommen. Erst danach wird der Inhalt gelesen.
const r = $('Read Raw').first().json, h = String($('Sign Raw').first().json.hmac ?? ''), s = $input.all().map(i => i.json).find(x => x && x.key === 'main');
if (s?.configured !== true || h.length !== 64) return [];
let diff = 0; for (let i = 0; i < 64; i++) diff |= h.charCodeAt(i) ^ r.signature.charCodeAt(i);
if (diff) return [];
let b; try { b = JSON.parse(r.raw); } catch { return []; }
if (b?.object !== 'whatsapp_business_account') return [];
const messages = [], failed = [], str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
for (const e of Array.isArray(b.entry) ? b.entry : []) for (const c of Array.isArray(e?.changes) ? e.changes : []) {
  const v = c?.value; if (c?.field !== 'messages' || !v) continue;
  const phoneNumberId = String(v.metadata?.phone_number_id ?? ''); if (!/^[0-9]{5,25}$/.test(phoneNumberId)) continue;
  // Zustellfehler früherer Antworten: nur der Fehlercode, für den Status auf der Plugin-Seite.
  for (const x of Array.isArray(v.statuses) ? v.statuses : []) if (x?.status === 'failed') failed.push({ phoneNumberId, code: Number(x.errors?.[0]?.code) || 0 });
  for (const m of Array.isArray(v.messages) ? v.messages : []) {
    if (!m || typeof m.id !== 'string' || m.group_id) continue; // Gruppen werden nicht unterstützt
    const base = { phoneNumberId, messageId: m.id.slice(0, 500), sender: /^[1-9][0-9]{6,14}$/.test(String(m.from ?? '')) ? '+' + m.from : '', text: '', mediaId: '', kind: '', fileName: '', sentAt: /^[0-9]{9,11}$/.test(String(m.timestamp ?? '')) ? new Date(Number(m.timestamp) * 1000).toISOString() : '' };
    const media = o => /^[0-9]{5,40}$/.test(String(o?.id ?? '')) ? String(o.id) : '';
    if (m.type === 'text') messages.push({ ...base, text: str(m.text?.body, 6000) });
    else if (m.type === 'audio' && media(m.audio)) messages.push({ ...base, mediaId: media(m.audio), kind: 'audio' });
    else if (m.type === 'image' && media(m.image)) messages.push({ ...base, text: str(m.image.caption, 2000), mediaId: media(m.image), kind: 'file', fileName: 'Bild' });
    else if (m.type === 'document' && media(m.document)) {
      const name = str(m.document.filename, 200).replace(/[\u0000-\u001f\u007f\/\\]/g, ' ').trim() || 'Dokument', type = str(m.document.mime_type, 100).split(';')[0].trim().toLowerCase(), caption = str(m.document.caption, 2000);
      if (['application/pdf', 'image/png', 'image/jpeg'].includes(type)) messages.push({ ...base, text: caption, mediaId: media(m.document), kind: 'file', fileName: name });
      else messages.push({ ...base, text: [caption, '[Datei „' + name + '“ nicht übernommen: über WhatsApp gehen nur PDF, PNG und JPEG]'].filter(Boolean).join('\n\n') });
    } // Video, Sticker, Standort, Kontakte, Reaktionen: ignoriert
  }
}
return messages.length || failed.length ? [{ json: { messages: messages.slice(0, 120), failed: failed.slice(0, 50) } }] : [];
"""
check_request = r"""
// Vorprüfung im Kern, bevor etwas von Meta geladen wird: darf dieser Absender schreiben? externalId leer: ein älterer Kern antwortet dann no_message_id und startet nichts.
return $input.all().map(it => ({ json: { triggerWorkflowId: $workflow.id, routeKey: it.json.phoneNumberId, externalId: '', sender: it.json.sender, text: '', operation: 'check' } }));
"""
check_result = r"""
// Laden nur bei allowed (oder älterem Kern ohne Vorprüfung). Sonst geht die Nachricht ohne Medien an den Kern, der sie protokolliert und ablehnt.
const src = $('Has Media?').all().map(i => i.json);
return $input.all().map((it, i) => { const r = it.json ?? {}, load = r.status === 'allowed' || (r.status === 'ignored' && r.reason === 'no_message_id'); return { json: { ...src[i], load, ...(load ? {} : { why: 'Prüfung des Absenders nicht bestanden' }) } }; });
"""
interrupted_request = r"""
// Nachrichten, deren Lauf ein Neustart von n8n abgebrochen hat, beim Kern erfragen. Direkt nach dem Start 30 Sekunden Abstand: Was während des Starts eintraf, kann schon laufen.
// Zehn Minuten später mit der genauen Startzeit; ohne Start (alle 30 Minuten) gilt die Zeitgrenze des Kerns.
const t = $('Instance Start').isExecuted ? Date.parse($('Instance Start').first().json.timestamp) || Date.now() - 6e5 : NaN;
const before = Number.isFinite(t) ? new Date($('Wait 10 Minutes').isExecuted ? t : t - 3e4).toISOString() : '';
return [{ json: { triggerWorkflowId: $workflow.id, routeKey: '', externalId: '', sender: '', text: '', operation: 'interrupted', before } }];
"""
interrupted_replies = r"""
// Je Nummer und Absender ein Hinweis (fester Text, ohne LLM). Der Kern meldet jeden Beleg nur einmal; ein älterer Kern meldet einen Fehler, dann passiert nichts.
const rows = new Map();
for (const e of Array.isArray($input.first().json.entries) ? $input.first().json.entries : []) {
  if (!/^[0-9]{5,25}$/.test(String(e?.routeKey)) || !/^\+[1-9][0-9]{6,14}$/.test(String(e?.sender))) continue;
  const k = e.routeKey + '|' + e.sender, old = rows.get(k); if (!old || old.receivedAt < e.receivedAt) rows.set(k, e);
}
return [...rows.values()].map(e => ({ json: { phoneNumberId: String(e.routeKey), to: String(e.sender).slice(1), lastResult: 'interrupted', lastMessageAt: String(e.receivedAt),
  text: 'Deine letzte Nachricht konnte ich wegen einer technischen Unterbrechung nicht fertig bearbeiten. Bitte schick sie noch einmal. Falls es ein Auftrag war: Schau vorher kurz nach, ob er schon erledigt ist.' } }));
"""
check_media = r"""
// Adresse der Mediendatei: nur Meta-Hosts bekommen das Zugangstoken; Größe vor dem Laden prüfen.
const src = $('Load Media?').all().map(i => i.json);
const TYPES = { audio: /^audio\//, file: /^(application\/pdf|image\/(png|jpeg))$/ };
return $input.all().map((it, i) => {
  const m = src[i], b = it.json?.body ?? {}, mime = String(b.mime_type ?? '').split(';')[0].trim().toLowerCase(), url = String(b.url ?? ''), size = Number(b.file_size) || 0;
  const host = (url.match(/^https:\/\/([a-z0-9.-]+)\//i) ?? [])[1]?.toLowerCase() ?? '';
  const why = Number(it.json?.statusCode) !== 200 || !/(^|\.)(fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net)$/.test(host) ? 'nicht abrufbar' : !TYPES[m.kind].test(mime) ? 'Format nicht unterstützt' : size > """ + str(MAX_FILE) + r""" ? 'größer als 20 MB' : '';
  return { json: { ...m, ok: !why, why, url, mime } };
});
"""
NOTE = r"""
const note = (m, why) => [m.text, '[' + (m.kind === 'audio' ? 'Sprachnachricht' : 'Anhang „' + m.fileName + '“') + ' nicht übernommen: ' + why + ']'].filter(Boolean).join('\n\n');
"""
attach_media = NOTE + r"""
// Sprachnachricht als Binärdatei audio (Plugin Ingress wandelt sie erst nach seinen Prüfungen um), Bild und PDF als Anhang.
const src = $('Media OK?').all().map(i => i.json), EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'application/pdf': 'pdf' };
return $input.all().map((it, i) => {
  const m = src[i], d = it.binary?.data;
  if (Number(it.json?.statusCode) !== 200 || !d) return { json: { ...m, text: note(m, 'nicht abrufbar') } };
  const fileName = m.kind === 'audio' ? 'Sprachnachricht.ogg' : /\.[a-z0-9]{2,5}$/i.test(m.fileName) ? m.fileName : m.fileName + '.' + EXT[m.mime];
  return { json: m, binary: { [m.kind === 'audio' ? 'audio' : 'attachment']: { ...d, mimeType: m.mime, fileName } } };
});
"""
prepare_call = NOTE + r"""
// Aufruf von Plugin Ingress: nur eigene Workflow-ID, Telefonnummer-ID, Nachrichten-ID, Absender und Text. KI-Mitarbeiter und Rechte bestimmt der Kern.
return $input.all().map(it => { const m = it.json; return { json: { triggerWorkflowId: $workflow.id, routeKey: m.phoneNumberId, externalId: m.messageId, sender: m.sender, text: m.why ? note(m, m.why) : m.text }, ...(it.binary ? { binary: it.binary } : {}) }; });
"""
plan_reply = r"""
// Ergebnis je Nachricht: Antwort des KI-Mitarbeiters zustellen; feste Hinweise (ohne LLM) nur an Absender, die der Kern angenommen hat. Unbekannte Absender bekommen nie eine Antwort.
const calls = $('Prepare Call').all().map(i => i.json), sentAt = new Map($('Messages').all().map(i => [i.json.messageId, i.json.sentAt])), out = [];
for (const [i, it] of $input.all().entries()) {
  const c = calls[i], r = it.json ?? {}; if (!c) continue;
  let text = '', result = 'failed';
  if (r.error !== undefined && r.status === undefined) result = /nicht eindeutig zugeordnet/.test(String(r.error?.message ?? r.error)) ? 'not_assigned' : 'failed';
  else if (r.status === 'duplicate') result = 'duplicate';
  else if (r.status === 'done') { text = String(r.output ?? '').trim(); result = text ? 'answered' : 'no_output'; }
  else if (r.status === 'failed') text = 'Das hat gerade nicht geklappt. Bitte versuche es später noch einmal.';
  else if (r.status === 'ignored') { result = String(r.reason || 'ignored'); if (/^rate_limit/.test(result)) text = 'Gerade sind es zu viele Nachrichten. Bitte versuche es in einer Stunde noch einmal.'; }
  // accepted: Der Kern kennt den Absender als intern. Nur dann öffnet sich das 24-Stunden-Fenster für Whatsapp_Send.
  const accepted = ['done', 'failed'].includes(r.status) || /^rate_limit/.test(result);
  out.push({ json: { accepted, sender: c.sender, inboundAt: sentAt.get(c.externalId) || new Date().toISOString(), phoneNumberId: c.routeKey, to: c.sender.replace(/^\+/, ''), text, reply: !!text && !!c.sender, lastResult: result, lastMessageAt: new Date().toISOString() } });
}
return out;
"""
reply_chunks = SHARED + r"""
return $input.all().flatMap(it => chunks(toWhatsApp(it.json.text)).map(body => ({ json: { phoneNumberId: it.json.phoneNumberId, lastResult: it.json.lastResult, lastMessageAt: it.json.lastMessageAt,
  url: '""" + GRAPH + r"""/' + it.json.phoneNumberId + '/messages', body: { messaging_product: 'whatsapp', recipient_type: 'individual', to: it.json.to, type: 'text', text: { preview_url: false, body } } } })));
"""
reply_result = SHARED + r"""
// Status je Telefonnummer; ein Sendefehler ersetzt „beantwortet“. Kein Inhalt und keine Absendernummer.
const sent = $('Reply Chunks').all().map(i => i.json), rows = new Map();
for (const [i, it] of $input.all().entries()) { const s = sent[i]; if (!s) continue; const e = graphError(it.json), old = rows.get(s.phoneNumberId);
  rows.set(s.phoneNumberId, { phoneNumberId: s.phoneNumberId, lastMessageAt: s.lastMessageAt, lastResult: e ? 'send_error:' + e.code : String(old?.lastResult ?? '').startsWith('send_error') ? old.lastResult : s.lastResult }); }
return [...rows.values()].map(json => ({ json }));
"""
hook, hc = [], {}
hook += [
  {'name': 'Meta Verify (GET)', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, -160], 'parameters': {'httpMethod': 'GET', 'path': HOOK_PATH, 'responseMode': 'responseNode', 'options': {'onlyRunIf': "={{ $json.query?.['hub.mode'] === 'subscribe' && JSON.stringify($json.body ?? {}).length <= 2 }}"}}},
  table('Read Verify Token', '{{PLUGIN_TABLE:Settings}}', [220, -160]), code('Check Verify', check_verify, [440, -160]), respond('Respond Verify', '={{ $json.body }}', [660, -160], 'text'),
  # Sofort mit 200 quittieren: Meta wiederholt sonst, während der KI-Mitarbeiter noch arbeitet.
  # onlyRunIf: n8n legt sonst schon vor der Signaturprüfung einen Lauf mit dem ganzen Inhalt an; so entsteht ohne Signaturkopf oder über 1 MB keiner.
  {'name': 'Meta Event (POST)', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 120], 'parameters': {'httpMethod': 'POST', 'path': HOOK_PATH, 'responseMode': 'onReceived', 'options': {'rawBody': True, 'onlyRunIf': "={{ /^sha256=[0-9a-f]{64}$/i.test($json.headers?.['x-hub-signature-256'] ?? '') && JSON.stringify($json.body ?? {}).length <= 1048576 }}"}}},
  code('Read Raw', read_raw, [220, 120]),
  {'name': 'Sign Raw', 'type': 'n8n-nodes-base.crypto', 'typeVersion': 2, 'position': [440, 120], 'onError': 'continueRegularOutput', 'credentials': SECRET,
   'parameters': {'action': 'hmac', 'type': 'SHA256', 'binaryData': True, 'binaryPropertyName': 'data', 'dataPropertyName': 'hmac', 'encoding': 'hex'}},
  table('Read Settings', '{{PLUGIN_TABLE:Settings}}', [660, 120]), code('Verify Event', verify_event, [880, 120]),
  code('Failed Deliveries', "return ($input.first().json.failed ?? []).map(f => ({ json: { phoneNumberId: f.phoneNumberId, lastResult: 'send_error:' + f.code, lastMessageAt: new Date().toISOString() } }));", [1100, -160]),
  code('Messages', "return ($input.first().json.messages ?? []).map(json => ({ json }));", [1100, 120]),
  iff('Has Media?', "={{ $json.mediaId !== '' }}", [1320, 120]),
  code('Check Request', check_request, [1540, 220]), ingress('Check Sender', [1760, 220]), code('Check Result', check_result, [1980, 220]), iff('Load Media?', '={{ $json.load === true }}', [2200, 220]),
  code('Media Request', "return $input.all().map(i => ({ json: { url: '" + GRAPH + "/' + i.json.mediaId + '?phone_number_id=' + i.json.phoneNumberId } }));", [1540, 40]),
  meta('Media Info', 'GET', [1760, 40]), code('Check Media', check_media, [1980, 40]), iff('Media OK?', '={{ $json.ok === true }}', [2200, 40]),
  meta('Download Media', 'GET', [2420, -40], fmt='file'), code('Attach Media', attach_media, [2640, -40]), code('Prepare Call', prepare_call, [2860, 120]),
  # Vor dem Start vermerken: Bricht n8n während des Laufs ab, bleibt der Vermerk auf der Plugin-Seite sichtbar.
  write('Mark Running', 'upsert', '{{PLUGIN_TABLE:Numbers}}', {'phoneNumberId': '={{ $json.routeKey }}'}, {'phoneNumberId': '={{ $json.routeKey }}', 'lastMessageAt': '={{ $now.toUTC().toISO() }}', 'lastResult': 'running'}, [3080, -80], onError='continueRegularOutput'),
  ingress('Start Agent', [3080, 120]),
  code('Plan Reply', plan_reply, [3300, 120]),
  # 24-Stunden-Fenster: nur Absender, die der Kern angenommen hat (Whitelist), und nur eingetragene Empfänger von Whatsapp_Send.
  iff('Accepted?', '={{ $json.accepted === true }}', [3520, -120]),
  write('Touch Window', 'update', '{{PLUGIN_TABLE:Recipients}}', {'phoneNumberId': '={{ $json.phoneNumberId }}', 'number': '={{ $json.sender }}'}, {'lastInboundAt': '={{ $json.inboundAt }}'}, [3740, -120], onError='continueRegularOutput'),
  iff('Reply?', '={{ $json.reply === true }}', [3520, 120]),
  code('Reply Chunks', reply_chunks, [3740, 40]), meta('Send Reply', 'POST', [3960, 40], one=True), code('Reply Result', reply_result, [4180, 40]),
  write('Save Status', 'upsert', '{{PLUGIN_TABLE:Numbers}}', {'phoneNumberId': '={{ $json.phoneNumberId }}'}, {'phoneNumberId': '={{ $json.phoneNumberId }}', 'lastMessageAt': '={{ $json.lastMessageAt }}', 'lastResult': '={{ $json.lastResult }}'}, [4400, 120], onError='continueRegularOutput'),
  # Abgebrochene Läufe: Meta hat die Nachricht schon quittiert bekommen und schickt sie nicht erneut.
  {'name': 'Instance Start', 'type': 'n8n-nodes-base.n8nTrigger', 'typeVersion': 1, 'position': [2640, 420], 'parameters': {'events': ['init']}},
  # Unterhalb der Sofortprüfung: n8n arbeitet Zweige von oben nach unten ab, Warten hält den ganzen Lauf an.
  {'name': 'Wait 10 Minutes', 'type': 'n8n-nodes-base.wait', 'typeVersion': 1.1, 'position': [2860, 780], 'parameters': {'amount': 10, 'unit': 'minutes'}},
  {'name': 'Every 30 Minutes', 'type': 'n8n-nodes-base.scheduleTrigger', 'typeVersion': 1.2, 'position': [2860, 600], 'parameters': {'rule': {'interval': [{'field': 'minutes', 'minutesInterval': 30}]}}},
  code('Interrupted Request', interrupted_request, [3080, 500]), ingress('Close Interrupted', [3300, 500]), code('Interrupted Replies', interrupted_replies, [3520, 420]),
  sticky("## 💬 WhatsApp - Auslöser\n**Funktion:** Öffentlicher Webhook der WhatsApp Cloud API (`" + HOOK_PATH + "`). GET beantwortet die Prüfung von Meta mit dem Verify-Token, POST nimmt Nachrichten an, startet über *Plugin Ingress* den zugeordneten KI-Mitarbeiter und schickt dessen Antwort an den Absender zurück.\n\n**Echtheit:** `X-Hub-Signature-256` über den Rohinhalt (Crypto-Knoten, App-Secret im Zugang *plugin whatsapp · App Secret*). Ohne Signaturkopf oder über 1 MB entsteht gar kein Lauf (*Only Run If*); ohne gültige Signatur oder ohne Einrichtung endet er still. Meta bekommt sofort 200; Wiederholungen fängt der Duplikatschutz im Kern ab.\n\n**Medien:** erst nach der Vorprüfung im Kern laden (*Check Sender*); von nicht freigegebenen Absendern wird nichts heruntergeladen.\n\n**Neustart:** Bricht n8n einen Lauf ab, bittet das Plugin den Absender, neu zu schreiben (gleich nach dem Start, zehn Minuten später und alle 30 Minuten, *Close Interrupted*).\n\n**Inhalt:** Text, Sprachnachrichten (Umwandlung erst im Kern nach dessen Prüfungen), Bilder und PDF bis 20 MB. Video, Sticker, Standort, Gruppen und Reaktionen werden ignoriert.\n\n**Rechte:** Welcher KI-Mitarbeiter läuft, wer schreiben darf und wie oft, entscheidet nur der Kern (*Agent Triggers*, Whitelist, Mengenbremse). Feste Hinweise gehen nur an angenommene Absender.\n\n**Daten:** Läufe werden nicht gespeichert. *Numbers* hält je Telefonnummer-ID Zeitpunkt und Ergebnis der letzten Nachricht, ohne Inhalt und Absender; *Recipients* den Zeitpunkt der letzten vom Kern angenommenen Nachricht eingetragener Empfänger (24-Stunden-Fenster)."),
]
for a, b in [('Meta Verify (GET)', 'Read Verify Token'), ('Read Verify Token', 'Check Verify'), ('Check Verify', 'Respond Verify'), ('Meta Event (POST)', 'Read Raw'), ('Read Raw', 'Sign Raw'), ('Sign Raw', 'Read Settings'), ('Read Settings', 'Verify Event'),
             ('Verify Event', ['Failed Deliveries', 'Messages']), ('Failed Deliveries', 'Save Status'), ('Messages', 'Has Media?'), ('Check Request', 'Check Sender'), ('Check Sender', 'Check Result'), ('Check Result', 'Load Media?'), ('Media Request', 'Media Info'), ('Media Info', 'Check Media'), ('Check Media', 'Media OK?'),
             ('Download Media', 'Attach Media'), ('Attach Media', 'Prepare Call'), ('Prepare Call', ['Mark Running', 'Start Agent']), ('Start Agent', 'Plan Reply'), ('Plan Reply', ['Accepted?', 'Reply?']), ('Instance Start', ['Interrupted Request', 'Wait 10 Minutes']), ('Wait 10 Minutes', 'Interrupted Request'), ('Every 30 Minutes', 'Interrupted Request'), ('Interrupted Request', 'Close Interrupted'), ('Close Interrupted', 'Interrupted Replies'), ('Interrupted Replies', 'Reply Chunks'), ('Reply Chunks', 'Send Reply'), ('Send Reply', 'Reply Result'), ('Reply Result', 'Save Status')]: link(hc, a, b)
link(hc, 'Has Media?', 'Check Request', 'Prepare Call'); link(hc, 'Load Media?', 'Media Request', 'Prepare Call'); link(hc, 'Media OK?', 'Download Media', 'Prepare Call'); link(hc, 'Reply?', 'Reply Chunks', 'Save Status'); link(hc, 'Accepted?', 'Touch Window')
hook_wf = {'name': '💬 WhatsApp - Auslöser', 'description': 'Nimmt WhatsApp-Nachrichten von Meta an, startet den zugeordneten KI-Mitarbeiter und schickt die Antwort zurück (Plugin whatsapp).', 'nodes': hook, 'connections': hc, 'settings': {**QUIET, 'callerPolicy': 'none'}}

# ---------------- Werkzeug Whatsapp_Send ----------------
plan_send = SHARED + r"""
// Whatsapp_Send: nur an Empfänger, die ein Administrator diesem KI-Mitarbeiter eingetragen hat (Plugin-Tabelle Recipients); der Agent kennt nur Namen, nie Nummern.
const i = $('Start').first().json, x = i.xforce, out = error => [{ json: { ok: false, error } }];
if (!x || typeof x !== 'object' || x.version !== 1 || !Number.isSafeInteger(x.memberId)) return out('Kein gültiger Laufkontext.');
if (x.external === true) return out('In Läufen externer Absender gesperrt.');
const mine = $('Read Recipients').all().map(r => r.json).filter(r => r && Number(r.memberId) === x.memberId && r.name && /^\+[1-9][0-9]{6,14}$/.test(String(r.number)) && /^[0-9]{5,25}$/.test(String(r.phoneNumberId)));
if (!mine.length) return out('Mir ist kein WhatsApp-Empfänger zugeordnet.');
const names = mine.map(r => r.name).join(', '), wanted = String(i.recipient ?? '').trim().toLowerCase();
const hit = wanted ? mine.find(r => String(r.name).toLowerCase() === wanted) : mine.length === 1 ? mine[0] : null;
if (!hit) return out(wanted ? 'Diesen Empfänger gibt es nicht. Verfügbar: ' + names + '.' : 'recipient fehlt. Verfügbar: ' + names + '.');
const parts = chunks(toWhatsApp(i.text));
if (!parts.length) return out('text fehlt.');
// Meta nimmt Nachrichten außerhalb des Fensters an und verwirft sie erst später; deshalb hier vorher prüfen.
const last = Date.parse(hit.lastInboundAt || ''), open = Number.isFinite(last) && Date.now() - last < 24 * 36e5 - 6e4;
if (!open) return out(hit.name + ' hat dieser Nummer in den letzten 24 Stunden nicht geschrieben, oder die Nachricht wird gerade noch bearbeitet (dann geht die Antwort automatisch zu). WhatsApp erlaubt sonst keine freien Nachrichten. Nicht erneut versuchen; einen anderen Weg wählen oder warten, bis ' + hit.name + ' schreibt.');
return parts.map(body => ({ json: { ok: true, recipient: hit.name, url: '""" + GRAPH + r"""/' + hit.phoneNumberId + '/messages', body: { messaging_product: 'whatsapp', recipient_type: 'individual', to: hit.number.slice(1), type: 'text', text: { preview_url: false, body } } } }));
"""
format_send = SHARED + r"""
const res = $input.all().map(i => i.json), name = $('Plan Send').first().json.recipient, errs = res.map(graphError), bad = errs.findIndex(Boolean);
if (bad < 0) return [{ json: { ok: true, recipient: name, message: 'An WhatsApp übergeben.' } }];
if (!errs[bad].code) return [{ json: { ok: false, error: 'Zustellung unklar: Meta hat nicht rechtzeitig geantwortet, die Nachricht kann angekommen sein. Nicht erneut senden.' } }];
return [{ json: { ok: false, error: (bad ? 'Nur ' + bad + ' von ' + res.length + ' Teilen gesendet: ' : 'Nicht gesendet: ') + errs[bad].text + '.' } }];
"""
send, sc = [], {}
send += [
  {'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0], 'parameters': {'workflowInputs': {'values': [{'name': n} for n in ['recipient', 'text', 'mcpContextHeader']] + [{'name': 'xforce', 'type': 'object'}]}}},
  table('Read Recipients', '{{PLUGIN_TABLE:Recipients}}', [220, 0]), code('Plan Send', plan_send, [440, 0]), iff('Send?', '={{ $json.ok === true }}', [660, 0]),
  meta('Send Message', 'POST', [880, -100], one=True), code('Format Result', format_send, [1100, -100]), code('Refused', "return [{ json: { ok: false, error: $input.first().json.error } }];", [880, 120]),
  sticky("## 💬 WhatsApp - Senden\n**Funktion:** Ziel des Werkzeugs `Whatsapp_Send` (Plugin whatsapp), Aufruf nur über das Autonomy Gate, Wirkung intern.\n\n**Empfänger:** nur die dem aufrufenden KI-Mitarbeiter eingetragenen (Tabelle *plugin whatsapp · Recipients*: Name, Nummer, Absendernummer). Der Agent nennt nur den Namen und sieht keine Nummern.\n\n**24-Stunden-Fenster:** WhatsApp erlaubt freie Nachrichten nur binnen 24 Stunden nach der letzten Nachricht des Empfängers. Meta meldet einen Verstoß erst nachträglich, deshalb prüft der Workflow `lastInboundAt` vorher. Der Auslöser setzt den Zeitpunkt nur bei Nachrichten, die der Kern angenommen hat; wer nicht in der Whitelist steht, ist deshalb auch nicht erreichbar.\n\n**Daten:** Läufe werden nicht gespeichert.", 820, 320, -420),
]
for a, b in [('Start', 'Read Recipients'), ('Read Recipients', 'Plan Send'), ('Plan Send', 'Send?'), ('Send Message', 'Format Result')]: link(sc, a, b)
link(sc, 'Send?', 'Send Message', 'Refused')
send_wf = {'name': '💬 WhatsApp - Senden', 'description': 'Schickt WhatsApp-Nachrichten an eingetragene Empfänger eines KI-Mitarbeiters (Plugin whatsapp).', 'nodes': send, 'connections': sc,
           'settings': {**QUIET, 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- Plugin-Seite ----------------
plan_api = r"""
// Plugin-Seite: describe, connection-set, number-register, recipient-set, recipient-remove. Aufruf nur über die Portal-Fassade (Header-Auth); Läufe werden nicht gespeichert (Geheimnisse).
const b = $('Webhook').first().json.body ?? {}, rows = k => $(k).all().map(i => i.json).filter(r => r && r.id !== undefined);
const settings = rows('Read Settings').find(r => r.key === 'main'), people = rows('Read Personnel'), recipients = rows('Read Recipients');
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
if (!b || typeof b !== 'object' || !['describe', 'connection-set', 'recipient-set', 'recipient-remove', 'number-register'].includes(b.action)) return err(400, 'Ungültige Aktion.');
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const v = b.values && typeof b.values === 'object' ? b.values : {}, s = k => String(v[k] ?? '').trim();
if (b.action === 'connection-set') {
  // Token und App-Secret gehen nur in die n8n-Zugänge dieses Plugins (PATCH über die n8n-API); leere Felder lassen den gespeicherten Wert stehen.
  const wabaId = s('wabaId'), accessToken = s('accessToken'), appSecret = s('appSecret'), first = settings?.configured !== true;
  if (!/^[0-9]{5,25}$/.test(wabaId)) return err(400, 'ID des WhatsApp-Business-Kontos ungültig: nur Ziffern.');
  if (first && (!accessToken || !appSecret)) return err(400, 'Beim ersten Einrichten sind Zugangstoken und App-Geheimcode nötig.');
  if (accessToken && !/^[A-Za-z0-9_|-]{40,1000}$/.test(accessToken)) return err(400, 'Zugangstoken ungültig.');
  if (appSecret && !/^[0-9a-f]{32}$/i.test(appSecret)) return err(400, 'App-Geheimcode ungültig: 32 Zeichen aus Ziffern und a–f (Meta-App → App-Einstellungen → Allgemeines).');
  const token = String(settings?.verifyToken ?? '') || String($('New Verify Token').first().json.token ?? '');
  if (token.length < 16) return err(502, 'Verify-Token konnte nicht erzeugt werden. Bitte erneut speichern.');
  const api = '{{CONFIG:n8n API Base URL}}'.replace(/\/$/, '') + '/credentials/', base = { route: 'connection', wabaId, verifyToken: token };
  const ops = [{ json: { ...base, url: api + '{{PLUGIN_CREDENTIAL:Meta}}', body: { data: { businessAccountId: wabaId, ...(accessToken ? { accessToken } : {}) }, isPartialData: true } } }];
  if (appSecret) ops.push({ json: { ...base, url: api + '{{PLUGIN_CREDENTIAL:App Secret}}', body: { data: { hmacSecret: appSecret.toLowerCase() }, isPartialData: true } } });
  return ops;
}
if (b.action === 'recipient-remove') { const row = recipients.find(r => String(r.id) === String(b.rowId)); return row ? [{ json: { route: 'remove', rowId: row.id } }] : err(404, 'Empfänger nicht gefunden.'); }
if (settings?.configured !== true) return err(409, 'Zuerst die Verbindung zu Meta einrichten.');
if (b.action === 'number-register') {
  if (!/^[0-9]{5,25}$/.test(s('phoneNumberId'))) return err(400, 'Nummer ungültig.');
  if (!/^[0-9]{6}$/.test(s('pin'))) return err(400, 'PIN ungültig: genau 6 Ziffern.');
  return [{ json: { route: 'register', url: '""" + GRAPH + r"""/' + s('phoneNumberId') + '/register', body: { messaging_product: 'whatsapp', pin: s('pin') } } }];
}
const memberId = Number(v.memberId), name = s('name').replace(/\s+/g, ' '), phoneNumberId = s('phoneNumberId'), number = s('number').replace(/[\s()\/.-]/g, '').replace(/^00/, '+');
if (!people.some(p => Number(p.memberId) === memberId && String(p.workflowId ?? '').length)) return err(400, 'KI-Mitarbeiter unbekannt.');
if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u.test(name)) return err(400, 'Name ungültig: bis 40 Zeichen, z. B. „Robert“.');
if (!/^\+[1-9][0-9]{6,14}$/.test(number)) return err(400, 'Nummer ungültig: mit Landesvorwahl, z. B. +49 170 12345678.');
if (!/^[0-9]{5,25}$/.test(phoneNumberId)) return err(400, 'WhatsApp-Nummer des KI-Mitarbeiters ungültig.');
const own = recipients.filter(r => Number(r.memberId) === memberId), old = own.find(r => String(r.name).toLowerCase() === name.toLowerCase());
if (!old && own.length >= """ + str(MAX_LINKS) + r""") return err(409, 'Höchstens """ + str(MAX_LINKS) + r""" Empfänger je KI-Mitarbeiter.');
// Bekannter Zeitpunkt gilt je Absendernummer und Empfängernummer, auch wenn ein anderer Eintrag ihn schon kennt.
const known = recipients.filter(r => r.phoneNumberId === phoneNumberId && r.number === number).map(r => String(r.lastInboundAt ?? '')).sort().pop() ?? '';
return [{ json: { route: 'recipient', memberId, name: old?.name ?? name, phoneNumberId, number, lastInboundAt: known } }];
"""
check_saved = r"""
const res = $input.all().map(i => i.json), p = $('Plan Request').first().json;
if (res.length && res.every(r => r.statusCode === 200)) return [{ json: { saved: true, wabaId: p.wabaId, verifyToken: p.verifyToken } }];
const error = res.some(r => r.statusCode === 403) ? 'Dem n8n-API-Schlüssel fehlen Rechte (Scopes). In n8n unter Settings → n8n API einen Schlüssel mit allen Scopes anlegen und im Credential „n8n API“ eintragen.' : 'Speichern in n8n nicht bestätigt. Bitte Werte erneut eintragen und speichern.';
return [{ json: { saved: false, status: 502, body: { version: 1, error } } }];
"""
action_message = SHARED + r"""
const p = $('Plan Request').first().json;
let message = p.route === 'remove' ? 'Empfänger entfernt.' : 'Empfänger gespeichert.';
if (p.route === 'connection') { const e = graphError($('Subscribe App').first().json); message = e ? 'Gespeichert, aber Meta hat das Konto nicht mit der App verbunden: ' + e.text + '.' : 'Verbindung gespeichert und Konto mit der App verbunden.'; }
if (p.route === 'register') { const e = graphError($('Register Number').first().json); message = e ? 'Nicht registriert: ' + e.text + '.' : 'Nummer registriert.'; }
return [{ json: { message } }];
"""
describe = SHARED + r"""
// Seite: Verbindung, Webhook, Nummern, Empfänger. Token und App-Secret werden nie angezeigt.
const pick = (a, b) => ($(a).isExecuted ? $(a) : $(b)).all().map(i => i.json).filter(r => r && r.id !== undefined);
const settings = pick('Read Settings After', 'Read Settings').find(r => r.key === 'main'), recipients = pick('Read Recipients After', 'Read Recipients');
const people = $('Read Personnel').all().map(i => i.json).filter(p => p && p.id !== undefined), seen = $('Read Numbers').all().map(i => i.json).filter(r => r && r.phoneNumberId);
const agents = people.filter(p => { try { return JSON.parse(p.profile || '{}').employeeType !== 'Human'; } catch { return true; } }).filter(p => String(p.workflowId ?? '').length);
const agent = id => people.find(p => Number(p.memberId) === Number(id))?.name ?? 'Mitarbeiter ' + id;
const when = v => Number.isFinite(Date.parse(v || '')) ? new Date(v).toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'short', timeStyle: 'short' }) : '–';
const set = settings?.configured === true, res = $('List Numbers').isExecuted ? $('List Numbers').first().json : null, problem = set ? graphError(res) : null;
const numbers = set && !problem && Array.isArray(res.body?.data) ? res.body.data.filter(n => /^[0-9]{5,25}$/.test(String(n?.id ?? ''))).slice(0, 100) : [];
const label = n => String(n.display_phone_number || n.id) + (n.verified_name ? ' · ' + n.verified_name : ''), byId = id => numbers.find(n => String(n.id) === String(id));
const RESULT = { answered: ['Beantwortet', 'ok'], no_output: ['Ohne Antwort', 'warn'], failed: ['Lauf fehlgeschlagen', 'error'], interrupted: ['Durch Neustart abgebrochen', 'warn'], not_assigned: ['Kein KI-Mitarbeiter zugeordnet', 'error'], not_allowed: ['Absender nicht in der Whitelist', 'warn'],
  no_sender: ['Absender ohne Nummer', 'warn'], paused: ['Auslöser pausiert', 'warn'], empty: ['Leere Nachricht', 'neutral'], rate_limit: ['Mengenbremse', 'warn'], rate_limit_sender: ['Mengenbremse', 'warn'], duplicate: ['Doppelte Zustellung von Meta', 'neutral'] };
const result = r => { if (!r) return ['Noch keine Nachricht', 'neutral']; const m = String(r.lastResult ?? ''); if (m === 'running') return Date.now() - Date.parse(r.lastMessageAt || '') > 9e5 ? ['Keine Rückmeldung, bitte neu schreiben', 'warn'] : ['In Bearbeitung', 'neutral']; if (m === 'send_error:0') return ['Zustellung unklar', 'warn']; if (m.startsWith('send_error:')) return ['Antwort nicht zugestellt (' + m.slice(11) + ')', 'error']; return RESULT[m] ?? ['Ignoriert', 'neutral']; };
// Nummern, die Meta noch nicht für die Cloud API freigeschaltet hat (Registrierung geht nur über die API), und die zuletzt genutzte Nummer.
// Senden und empfangen kann nur eine Nummer mit Status CONNECTED; das gilt auch für Metas Testnummer, falls deren automatische Registrierung ausblieb.
const needsRegister = n => !!n.status && n.status !== 'CONNECTED';
const pending = numbers.filter(needsRegister);
const latest = seen.filter(r => byId(r.phoneNumberId)).sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)))[0];
const BASE = '{{CONFIG:Public n8n URL}}'.replace(/\/+$/, ''), hookUrl = /^https:\/\/[^\s/?#]+/.test(BASE) ? BASE + '/webhook/""" + HOOK_PATH + r"""' : '';
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/whatsapp/README.md';
const sections = [
  { type: 'status', id: 'connection', title: 'Verbindung zu Meta', text: !set ? 'Noch nicht eingerichtet. Du brauchst eine Meta-App mit WhatsApp (WhatsApp Cloud API); die Anleitung führt Schritt für Schritt durch.' : problem ? 'Meta lehnt den Abruf der Nummern ab: ' + problem.text + '.' : 'Verbunden. Die Nummern unten kommen direkt aus deinem WhatsApp-Business-Konto.',
    links: [{ label: 'Anleitung', url: DOC }, { label: 'Meta-Apps', url: 'https://developers.facebook.com/apps/' }],
    items: [{ label: 'Status', value: !set ? 'Nicht eingerichtet' : problem ? 'Prüfen' : 'Verbunden', tone: !set ? 'neutral' : problem ? 'error' : 'ok' }, ...(set ? [{ label: 'WhatsApp-Business-Konto', value: String(settings.wabaId) }, { label: 'Nummern', value: problem ? '–' : String(numbers.length) }] : [])] },
  { type: 'form', id: 'connect', title: set ? 'Verbindung ändern' : 'Schritt 1 · Verbindung eintragen',
    text: set ? 'Leere Felder lassen den gespeicherten Wert unverändert.' : '1. ID des WhatsApp-Business-Kontos: Meta-App → Anwendungsfälle → Auf WhatsApp verbinden → „Ausprobieren“ („ID des Messaging-Kontos“).\n2. Zugangstoken: am besten ein dauerhaftes Token eines Systemnutzers mit whatsapp_business_messaging und whatsapp_business_management; das Token von „Ausprobieren“ läuft nach kurzer Zeit ab.\n3. App-Geheimcode: Meta-App → App-Einstellungen → Allgemeines.',
    fields: [{ name: 'wabaId', label: 'ID des WhatsApp-Business-Kontos', type: 'text', required: true, placeholder: '123456789012345', ...(set ? { default: String(settings.wabaId) } : {}) },
             { name: 'accessToken', label: 'Zugangstoken', type: 'secret', required: !set, help: 'Dauerhaft nur im n8n-Zugang „plugin whatsapp · Meta“ gespeichert.' },
             { name: 'appSecret', label: 'App-Geheimcode', type: 'secret', required: !set, help: 'Prüft, dass Nachrichten wirklich von Meta kommen. Dauerhaft nur im n8n-Zugang „plugin whatsapp · App Secret“ gespeichert.' }],
    submit: { label: set ? 'Speichern' : 'Verbinden', action: 'connection-set' } },
];
if (set) sections.push(
  { type: 'status', id: 'webhook', title: 'Schritt 2 · Webhook bei Meta eintragen', text: 'Meta-App → Anwendungsfälle → Auf WhatsApp verbinden → „Produktionseinrichtung“: Adresse und Verifizierungstoken eintragen, „Bestätigen und speichern“, danach das Feld „messages“ abonnieren. Eine App hat nur eine Webhook-Adresse: Ein vorhandener Eintrag wird ersetzt. Echte Nachrichten kommen erst an, wenn die Meta-App veröffentlicht ist.',
    items: [{ label: 'Callback-URL', value: hookUrl || 'öffentliche n8n-Adresse (https) fehlt', ...(hookUrl ? { copy: true } : { tone: 'error' }) }, { label: 'Verifizierungstoken', value: String(settings.verifyToken), copy: true }] },
  { type: 'rows', id: 'numbers', title: 'Schritt 3 · Nummer einem KI-Mitarbeiter zuordnen', text: 'Personalakte des KI-Mitarbeiters → Fähigkeiten → Auslöser → „WhatsApp-Nachrichten“: die Telefonnummer-ID eintragen. Schreiben dürfen nur interne Absender: ihre Nummer unter System Setup → E-Mail → Whitelist eintragen (nur sichtbar ab E-Mail-Modus 2; z. B. +4917012345678, Art Intern, Verwendung Absender).',
    columns: [{ key: 'number', label: 'Nummer' }, { key: 'name', label: 'Name' }, { key: 'id', label: 'Telefonnummer-ID' }, { key: 'last', label: 'Letzte Nachricht' }],
    rows: numbers.map(n => { const r = seen.find(x => String(x.phoneNumberId) === String(n.id)), [status, tone] = needsRegister(n) ? ['Nicht registriert (' + String(n.status).slice(0, 30) + ')', 'error'] : result(r); return { id: String(n.id), cells: { number: String(n.display_phone_number || '–'), name: String(n.verified_name || '–'), id: String(n.id), last: when(r?.lastMessageAt) }, status, tone }; }), actions: [] },
  ...(pending.length ? [{ type: 'form', id: 'register', title: 'Nummer bei Meta registrieren', text: 'Eine Nummer kann erst senden und empfangen, wenn sie für die Cloud API registriert ist; vorher ist sie bei WhatsApp nicht zu finden. Dieses Formular erledigt das. Eigene Nummern vorher im WhatsApp Manager hinzufügen und per SMS oder Anruf bestätigen; die Testnummer von Meta braucht nur die PIN.',
    fields: [{ name: 'phoneNumberId', label: 'Nummer', type: 'select', required: true, options: pending.map(n => ({ value: String(n.id), label: label(n).slice(0, 120) })), ...(pending.length === 1 ? { default: String(pending[0].id) } : {}) },
             { name: 'pin', label: 'PIN (6 Ziffern)', type: 'secret', required: true, help: 'Hat die Nummer schon eine PIN für die Verifizierung in zwei Schritten, diese eintragen. Sonst wird die eingetragene PIN neu gesetzt: bitte sicher notieren, das Plugin speichert sie nicht.' }],
    submit: { label: 'Registrieren', action: 'number-register' } }] : []),
  { type: 'form', id: 'recipient', title: 'Optional · Benachrichtigungen von sich aus', text: 'Nur nötig, wenn ein KI-Mitarbeiter unaufgefordert schreiben soll; Antworten funktionieren ohne Eintrag. Für das Werkzeug „Whatsapp Send“: An wen darf ein KI-Mitarbeiter von sich aus schreiben? WhatsApp erlaubt das nur binnen 24 Stunden, nachdem der Empfänger dieser Nummer zuletzt geschrieben hat, und nur an interne Absender der Whitelist. Gleicher Name ersetzt den Eintrag.',
    fields: [{ name: 'memberId', label: 'KI-Mitarbeiter', type: 'select', required: true, options: agents.map(p => ({ value: String(p.memberId), label: p.name })), ...(agents.length === 1 ? { default: String(agents[0].memberId) } : {}) },
             { name: 'phoneNumberId', label: 'Schreibt mit der Nummer', type: 'select', required: true, options: numbers.map(n => ({ value: String(n.id), label: label(n).slice(0, 120) })), ...(numbers.length === 1 ? { default: String(numbers[0].id) } : {}) },
             { name: 'name', label: 'Name des Empfängers', type: 'text', required: true, placeholder: 'Robert' }, { name: 'number', label: 'WhatsApp-Nummer', type: 'text', required: true, placeholder: '+49 170 12345678' }],
    submit: { label: 'Eintragen', action: 'recipient-set' } },
  { type: 'rows', id: 'recipients', title: 'Optional · Empfänger der KI-Mitarbeiter', text: 'In der Personalakte unter Fähigkeiten „Whatsapp Send“ freigeben.',
    columns: [{ key: 'agent', label: 'KI-Mitarbeiter' }, { key: 'name', label: 'Empfänger' }, { key: 'number', label: 'Nummer' }, { key: 'from', label: 'Von' }],
    rows: recipients.sort((a, b) => agent(a.memberId).localeCompare(agent(b.memberId)) || String(a.name).localeCompare(String(b.name))).map(r => { const t = Date.parse(r.lastInboundAt || ''), open = Number.isFinite(t) && Date.now() - t < 864e5;
      return { id: String(r.id), cells: { agent: agent(r.memberId), name: String(r.name), number: String(r.number), from: byId(r.phoneNumberId) ? String(byId(r.phoneNumberId).display_phone_number) : String(r.phoneNumberId) }, tone: open ? 'ok' : 'neutral', status: open ? 'Erreichbar bis ' + when(new Date(t + 864e5).toISOString()) : 'Muss zuerst schreiben' }; }),
    actions: [{ label: 'Entfernen', action: 'recipient-remove', danger: true }] });
const status = !set ? { label: 'Einrichtung offen', tone: 'warn' } : problem ? { label: 'Verbindung prüfen', tone: 'error' } : pending.length && pending.length === numbers.length ? { label: 'Nummer registrieren', tone: 'warn' } : !latest ? { label: 'Wartet auf erste Nachricht', tone: 'warn' } : result(latest)[1] === 'error' ? { label: 'Letzte Nachricht prüfen', tone: 'warn' } : { label: 'Bereit', tone: 'ok' };
const msg = $('Action Message').isExecuted ? $('Action Message').first().json.message : undefined;
return [{ json: { status: 200, body: { version: 1, title: 'WhatsApp', status, sections, ...(msg ? { message: msg } : {}) } } }];
"""
page, pc = [], {}
page += [
  {'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL, 'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/whatsapp', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}},
  table('Read Settings', '{{PLUGIN_TABLE:Settings}}', [220, 0]), table('Read Recipients', '{{PLUGIN_TABLE:Recipients}}', [440, 0]), table('Read Personnel', '{{TABLE:Personnel}}', [660, 0]),
  {'name': 'New Verify Token', 'type': 'n8n-nodes-base.crypto', 'typeVersion': 2, 'position': [880, 0], 'executeOnce': True, 'parameters': {'action': 'generate', 'encodingType': 'hex', 'stringLength': 40, 'dataPropertyName': 'token'}},
  code('Plan Request', plan_api, [1100, 0]),
  {'name': 'Route', 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': [1320, 0], 'parameters': {'rules': {'values': [{'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
     'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in ['describe', 'connection', 'recipient', 'remove', 'register', 'respond']]}, 'options': {}}},
  http('Save Credentials', 'PATCH', [1540, -200], N8N, 'n8nApi'), code('Check Saved', check_saved, [1760, -200]), iff('Saved?', '={{ $json.saved === true }}', [1980, -200]),
  write('Save Settings', 'upsert', '{{PLUGIN_TABLE:Settings}}', {'key': 'main'}, {'key': 'main', 'wabaId': '={{ $json.wabaId }}', 'verifyToken': '={{ $json.verifyToken }}', 'configured': '={{ true }}'}, [2200, -280]),
  # Ohne dieses Abo stellt Meta keine Nachrichten des Kontos an die App zu.
  code('Subscribe Request', "return [{ json: { url: '" + GRAPH + "/' + $('Check Saved').first().json.wabaId + '/subscribed_apps', body: {} } }];", [2420, -280]), meta('Subscribe App', 'POST', [2640, -280]),
  write('Save Recipient', 'upsert', '{{PLUGIN_TABLE:Recipients}}', {'memberId': '={{ $json.memberId }}', 'name': '={{ $json.name }}'}, {c: '={{ $json.' + c + ' }}' for c in ['memberId', 'name', 'phoneNumberId', 'number', 'lastInboundAt']}, [1540, 80]),
  write('Remove Recipient', 'deleteRows', '{{PLUGIN_TABLE:Recipients}}', {'id': '={{ $json.rowId }}'}, None, [1540, 260], alwaysOutputData=True),
  meta('Register Number', 'POST', [1540, 440]),
  code('Action Message', action_message, [2860, 0]), table('Read Settings After', '{{PLUGIN_TABLE:Settings}}', [3080, 0]), table('Read Recipients After', '{{PLUGIN_TABLE:Recipients}}', [3300, 0]),
  table('Read Numbers', '{{PLUGIN_TABLE:Numbers}}', [3520, 0]),
  code('Numbers Request', "const s = ($('Read Settings After').isExecuted ? $('Read Settings After') : $('Read Settings')).all().map(i => i.json).find(r => r && r.key === 'main');\nreturn [{ json: { ready: s?.configured === true, url: '" + GRAPH + "/' + String(s?.wabaId ?? '') + '/phone_numbers?fields=id,display_phone_number,verified_name,status&limit=100' } }];", [3740, 0]),
  iff('Configured?', '={{ $json.ready === true }}', [3960, 0]), meta('List Numbers', 'GET', [4180, -80]), code('Describe', describe, [4400, 0]), respond('Respond', '={{ $json.body }}', [4620, 0]),
  sticky("## 💬 WhatsApp - Seite\n**Funktion:** Seite des Plugins whatsapp im Portal (`POST /webhook/ai-xforce/plugin/whatsapp`, Header-Auth des Portals): `describe`, `connection-set`, `number-register`, `recipient-set`, `recipient-remove`.\n\n**Verbindung:** `connection-set` schreibt Zugangstoken und Konto-ID in *plugin whatsapp · Meta* und den App-Geheimcode in *plugin whatsapp · App Secret* (PATCH über die n8n-API), erzeugt einmalig den Verify-Token und verbindet das WhatsApp-Business-Konto mit der App (`subscribed_apps`). Die Webhook-Adresse trägt ein Mensch bei Meta ein, weil das einen vorhandenen Eintrag ersetzt.\n\n**Nummern:** live aus dem Konto (`phone_numbers`). `number-register` schaltet eine Nummer mit PIN für die Cloud API frei (`/register`); die PIN wird nicht gespeichert. Welcher KI-Mitarbeiter zu welcher Nummer gehört, steht nur im Kern (*Agent Triggers*, Personalakte › Auslöser).\n\n**Geheimnisse:** nie in Tabellen oder Antworten. Läufe werden nicht aufbewahrt; n8n löscht ihre Daten aber erst verzögert (Standard: etwa eine Stunde).", 860, 380, -640),
]
for a, b in [('Webhook', 'Read Settings'), ('Read Settings', 'Read Recipients'), ('Read Recipients', 'Read Personnel'), ('Read Personnel', 'New Verify Token'), ('New Verify Token', 'Plan Request'), ('Plan Request', 'Route'), ('Save Credentials', 'Check Saved'), ('Check Saved', 'Saved?'),
             ('Save Settings', 'Subscribe Request'), ('Subscribe Request', 'Subscribe App'), ('Subscribe App', 'Action Message'), ('Save Recipient', 'Action Message'), ('Remove Recipient', 'Action Message'), ('Register Number', 'Action Message'), ('Action Message', 'Read Settings After'), ('Read Settings After', 'Read Recipients After'),
             ('Read Recipients After', 'Read Numbers'), ('Read Numbers', 'Numbers Request'), ('Numbers Request', 'Configured?'), ('List Numbers', 'Describe'), ('Describe', 'Respond')]: link(pc, a, b)
link(pc, 'Route', 'Read Numbers', 'Save Credentials', 'Save Recipient', 'Remove Recipient', 'Register Number', 'Respond'); link(pc, 'Saved?', 'Save Settings', 'Respond'); link(pc, 'Configured?', 'List Numbers', 'Describe')
page_wf = {'name': '💬 WhatsApp - Seite', 'description': 'Seite des Plugins whatsapp: Verbindung zu Meta, Webhook, Nummern und Empfänger (Plugin-API).', 'nodes': page, 'connections': pc, 'settings': {**QUIET, 'callerPolicy': 'none'}}

# ---------------- Paket ----------------
def cols(*names): return [{'name': n, 'type': {'memberId': 'number', 'configured': 'boolean'}.get(n, 'string')} for n in names]
bundle = {'format': 1, 'id': 'whatsapp', 'name': 'WhatsApp', 'version': VERSION, 'pluginApi': 6,
  'description': 'KI-Mitarbeiter per WhatsApp erreichen: Text, Sprachnachrichten, Bilder und PDF; die Antwort kommt automatisch zurück. Werkzeug Whatsapp Send für Benachrichtigungen an eingetragene Empfänger. Über die WhatsApp Cloud API mit eigener Meta-App.',
  'requires': ['WORKFLOW:Autonomy Gate', 'WORKFLOW:Plugin Ingress', 'TABLE:Personnel', 'CREDENTIAL:Portal Header Auth', 'CREDENTIAL:n8n API', 'CONFIG:n8n API Base URL', 'CONFIG:Public n8n URL'],
  'access': {'internet': ['graph.facebook.com', 'Mediendateien von Meta (fbsbx.com, facebook.com, fbcdn.net, whatsapp.net)'], 'public': [HOOK_PATH],
    'coreData': ['Startet KI-Mitarbeiter mit eingehenden Nachrichten (nur interne Absender der Whitelist)', 'Personalakten (Name, Workflow) für die Empfängerliste', 'Geprüfter Laufkontext vom Autonomy Gate (KI-Mitarbeiter, intern/extern)', 'Schreibt per n8n-API in die eigenen Zugänge des Plugins'],
    'notes': ['Nachrichten und Dateien laufen über Meta. Sprachnachrichten wandelt der Kern in Text um (Systemmodell Transkription).', 'Der Webhook ist öffentlich und nimmt nur Anfragen mit gültiger Meta-Signatur an.', 'Zugangstoken und App-Geheimcode liegen dauerhaft nur in n8n-Zugängen. Läufe werden nicht aufbewahrt; n8n löscht ihre Daten verzögert (Standard: etwa eine Stunde).']},
  'tables': [{'key': 'Settings', 'columns': cols('key', 'wabaId', 'verifyToken', 'configured')}, {'key': 'Numbers', 'columns': cols('phoneNumberId', 'lastMessageAt', 'lastResult')},
             {'key': 'Recipients', 'columns': cols('memberId', 'name', 'phoneNumberId', 'number', 'lastInboundAt')}],
  # Hüllen ohne Geheimnis; ein leeres App-Secret lehnt der Crypto-Knoten ab, es gibt also keinen bekannten Schlüssel, mit dem sich Nachrichten fälschen ließen.
  'credentials': [{'key': 'Meta', 'type': 'whatsAppApi', 'data': {'accessToken': 'not-configured', 'businessAccountId': 'not-configured'}}, {'key': 'App Secret', 'type': 'crypto', 'data': {'hmacSecret': ''}}],
  'workflows': [{'key': 'Trigger', 'workflow': hook_wf}, {'key': 'Send', 'workflow': send_wf}, {'key': 'Page', 'workflow': page_wf}],
  'triggers': [{'type': 'whatsapp', 'label': 'WhatsApp-Nachrichten', 'workflow': 'Trigger'}],
  'tools': [{'name': 'Whatsapp_Send', 'workflow': 'Send', 'effect': 'internal',
    'description': 'Schickt von sich aus eine WhatsApp-Nachricht an eine zugeordnete Person.\n\nNur für Benachrichtigungen, z. B. ein fertiges Ergebnis oder eine Rückfrage. In Läufen, die eine WhatsApp-Nachricht ausgelöst hat, nicht für die Antwort nutzen: Die Antwort wird automatisch zugestellt. recipient = Name der Person; leer oder unbekannt liefert die verfügbaren Namen (bei nur einer Person genügt leer). text = kurzer Klartext, höchstens einfache Hervorhebungen. WhatsApp erlaubt freie Nachrichten nur binnen 24 Stunden, nachdem die Person zuletzt geschrieben hat; meldet das Werkzeug das, nicht wiederholen. Erfolg nur melden, wenn ok wahr ist.',
    'params': [{'name': 'recipient', 'type': 'string', 'description': 'Name der Person; leer, wenn nur eine zugeordnet ist', 'default': ''}, {'name': 'text', 'type': 'string', 'description': 'Nachrichtentext', 'required': True}],
    'display': {'version': 1, 'action': 'eine WhatsApp-Nachricht senden', 'fields': [{'label': 'An', 'path': 'recipient'}, {'label': 'Nachricht', 'path': 'text'}]}}],
  'api': 'Page'}
json.dump(bundle, open(OUT, 'w'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(hook), len(send), len(page))
