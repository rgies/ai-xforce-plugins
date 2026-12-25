"""Erzeugt plugins/image/plugin.json (Code-Knoten sind hier lesbarer als im JSON). Danach: node tools/build.mjs"""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'plugin.json')
VERSION = '1.0.3'
SHARED = open(os.path.join(HERE, 'shared.js'), encoding='utf-8').read()
PORTAL = {'httpHeaderAuth': {'id': '{{CREDENTIAL:Portal Header Auth}}', 'name': 'AI-XForce Portal Auth account'}}
MAX_STYLES = 30

def code(name, js, p): return {'name': name, 'type': 'n8n-nodes-base.code', 'typeVersion': 2, 'position': p, 'parameters': {'mode': 'runOnceForAllItems', 'jsCode': js.strip()}}
def table(name, ref, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'alwaysOutputData': True, 'executeOnce': True,
                                  'parameters': {'operation': 'get', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'returnAll': True}}
def core(name, ref, p):
    # Kern-Workflows (Plugin-Vertrag 4 und 5): Fehler kommen als Ausgabe { error } zurück und werden im nächsten Code-Knoten ausgewertet.
    return {'name': name, 'type': 'n8n-nodes-base.executeWorkflow', 'typeVersion': 1.3, 'position': p, 'onError': 'continueRegularOutput',
            'parameters': {'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': ref}, 'mode': 'once', 'options': {'waitForSubWorkflow': True}}}
def iff(name, expr, p):
    return {'name': name, 'type': 'n8n-nodes-base.if', 'typeVersion': 2.2, 'position': p, 'parameters': {'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
            'conditions': [{'leftValue': expr, 'rightValue': True, 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}], 'combinator': 'and'}, 'options': {}}}
def switch(name, keys, p):
    return {'name': name, 'type': 'n8n-nodes-base.switch', 'typeVersion': 3.2, 'position': p, 'parameters': {'rules': {'values': [
        {'outputKey': k, 'renameOutput': True, 'conditions': {'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'strict', 'version': 2},
         'conditions': [{'leftValue': '={{ $json.route }}', 'rightValue': k, 'operator': {'type': 'string', 'operation': 'equals'}}], 'combinator': 'and'}} for k in keys]}, 'options': {}}}
def link(c, a, *outs): c[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}] if b else [] for b in outs]}
def cols(names, src):
    return {'mappingMode': 'defineBelow', 'value': {c: '={{ ' + src + '.' + c + ' }}' for c in names}, 'matchingColumns': [],
            'schema': [{'id': c, 'displayName': c, 'required': False, 'defaultMatch': False, 'display': True, 'type': 'string', 'canBeUsedToMatch': True} for c in names]}
SETTINGS = ['modelNew', 'modelReference', 'titleFont', 'brand', 'brandFont', 'rules', 'editStyle']
STYLES = ['name', 'format', 'branding', 'style', 'image', 'imageNote']
def insert(name, ref, names, src, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p, 'parameters': {'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'columns': cols(names, src), 'options': {}}}
def update(name, ref, names, src, idexpr, p): return {'name': name, 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': p,
    'parameters': {'operation': 'update', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': ref}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': idexpr}]}, 'columns': cols(names, src), 'options': {}}}

# ---------------- Werkzeug-Workflow ----------------
plan_tool = SHARED + r"""
// Image_Generate: Aufrufer und Herkunft liefert das Autonomy Gate in xforce; Bilder entstehen nur über den Kern-Workflow Model Image.
const i = $('Start').first().json, x = i.xforce;
const out = error => [{ json: { route: 'error', error } }];
if (!x || typeof x !== 'object' || x.version !== 1) return out('Kein gültiger Laufkontext.');
const s = loadSettings($('Read Settings').all().map(r => r.json)), styles = loadStyles($('Read Styles').all().map(r => r.json), s.saved);
const prompt = typeof i.prompt === 'string' ? i.prompt : '';
if (!styles.length) return out('Es ist keine Stilvorlage eingerichtet (Plugin-Seite Bildgenerator).');
const wanted = typeof i.style === 'string' ? i.style.trim().toLowerCase() : '';
// Vor prompt geprüft: Der Aufruf ganz ohne Angaben liefert die Auswahl, wie es die Werkzeugbeschreibung verspricht.
// Keine stille Vorgabe: ohne (gültige) Stilvorlage bekommt der Agent die Auswahl, ohne dass ein Bild entsteht.
const v = wanted ? styles.find(t => t.name === wanted) : styles.length === 1 ? styles[0] : null;
if (!v) return [{ json: { route: 'error', error: (wanted ? 'Stilvorlage „' + wanted.slice(0, 40) + '“ unbekannt. ' : 'style fehlt. ') + 'Es wurde kein Bild generiert (keine Kosten). Die zum Verwendungszweck passende Stilvorlage aus styles wählen und erneut aufrufen.',
  styles: styles.map(t => ({ name: t.name, format: t.format, branding: t.branding, fixedImage: !!t.image, style: t.style.replace(/^Vollflächiges Bild \{Format\}\.[^\n]*\n*/, '').replace(/\s+/g, ' ').slice(0, 160) })) } }];
if (!prompt.trim()) return out('prompt fehlt: das Motiv beschreiben.');
if (prompt.length > 4000) return out('prompt ist zu lang (höchstens 4000 Zeichen).');
const fmt = typeof i.format === 'string' ? i.format.trim() : '';
if (v.format === 'agent' && fmt && !FORMATS.includes(fmt)) return out('format ungültig. Erlaubt: ' + FORMATS.join(', ') + '.');
const headline = typeof i.headline === 'string' ? i.headline.trim() : '';
if (headline.length > 120) return out('headline ist zu lang (höchstens 120 Zeichen).');
// Steht der Titel auch im Motiv, rendert das Bildmodell ihn doppelt (ab drei Wörtern geprüft, kürzere kommen im Motiv auch zufällig vor).
const flat = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
if (flat(headline).split(' ').length >= 3 && (' ' + flat(prompt) + ' ').includes(' ' + flat(headline) + ' ')) return out('Die headline steht auch im prompt und käme doppelt ins Bild. Es wurde kein Bild generiert (keine Kosten). prompt ohne den Titel formulieren und erneut aufrufen.');
const image = typeof i.image === 'string' ? i.image.trim().replace(/^asset:/i, '').toLowerCase() : '';
if (image && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(image)) return out('image muss eine Smart-File-Referenz asset:UUID aus diesem Auftrag sein.');
const fixed = !image && v.image ? imageUrl(v.image) : null;
if (!image && v.image && !fixed) return out('Das feste Ausgangsbild der Stilvorlage „' + v.name + '“ hat keine gültige https-Adresse (Plugin-Seite).');
const text = buildPrompt(s, v, { prompt, headline, format: fmt, branded: i.branding === true, fromAgent: !!image });
const source = image ? 'agent' : fixed ? 'fixed' : 'none';
return [{ json: { route: source, prompt: text, model: source === 'none' ? s.modelNew : s.modelReference, style: v.name, format: v.format === 'agent' ? (fmt || '16:9') : v.format,
  assetId: image, url: fixed?.url ?? '', mcpContextHeader: typeof i.mcpContextHeader === 'string' ? i.mcpContextHeader : '' } }];
"""
fetch_asset = r"""
// Ausgangsbild aus dem Auftrag über Plugin Files (der Kern prüft Owner und Scope am Kontext-Header).
const p = $('Plan').first().json;
return [{ json: { operation: 'fetch', mcpContextHeader: p.mcpContextHeader, assetId: p.assetId } }];
"""
prepare_model = r"""
// Auftrag an Model Image: Prompt unverändert, Modell aus den Einstellungen (system = Systemmodell Bild), Ausgangsbild als Binärdatei data.
const p = $('Plan').first().json, r = $input.first();
const fail = error => [{ json: { route: 'error', error } }];
if (p.route === 'none') return [{ json: { operation: 'generate', model: p.model, prompt: p.prompt } }];
const d = r.binary?.data, mime = String(d?.mimeType ?? '').split(';')[0].trim().toLowerCase();
if (p.route === 'agent' && (r.json.error || !d)) return fail('Das Ausgangsbild ist nicht verfügbar (' + String(r.json.error?.message ?? r.json.error ?? 'keine Datei').slice(0, 200) + ').');
if (p.route === 'fixed' && (r.json.statusCode !== 200 || !d)) return fail('Das feste Ausgangsbild der Stilvorlage „' + p.style + '“ ließ sich nicht laden (HTTP ' + (r.json.statusCode ?? '?') + ').');
if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) return fail('Das Ausgangsbild muss PNG, JPEG oder WebP sein.');
if (Number(d.bytes ?? 0) > 20 * 1048576) return fail('Das Ausgangsbild ist größer als 20 MiB.');
d.mimeType = mime;
return [{ json: { operation: 'generate', model: p.model, prompt: p.prompt }, binary: { data: d } }];
"""
prepare_store = r"""
// Ergebnis von Model Image als Smart File ablegen (Dateiname aus der Stilvorlage).
const p = $('Plan').first().json, r = $input.first();
if (r.json.error || !r.binary?.data) return [{ json: { route: 'error', error: 'Das Bildmodell hat kein Bild geliefert: ' + String(r.json.error?.message ?? r.json.error ?? 'ohne Angabe').slice(0, 300) } }];
const d = r.binary.data, ext = d.mimeType === 'image/jpeg' ? 'jpg' : 'png';
d.fileName = 'bild-' + p.style + '.' + ext;
return [{ json: { operation: 'store', mcpContextHeader: p.mcpContextHeader, model: r.json.model, provider: r.json.provider }, binary: { data: d } }];
"""
result_tool = r"""
// Antwort an den Agenten: Smart-File-Referenz oder verständlicher Fehler (nie der Prompt).
const j = $input.first().json, p = $('Plan').isExecuted ? $('Plan').first().json : {};
if (j.route === 'error') return [{ json: { ok: false, error: j.error, ...(Array.isArray(j.styles) ? { styles: j.styles } : {}) } }];
if (j.error || !j.reference) {
  const cause = String(j.error?.message ?? j.error ?? 'ohne Angabe').slice(0, 300);
  return [{ json: { ok: false, error: 'Das Bild ließ sich nicht als Smart File ablegen' + (/keine Smart Files/.test(cause) ? ' (in diesem Lauf gibt es keine Smart Files, z. B. bei zeitgesteuerten Aufträgen).' : ' (' + cause + ').') } }];
}
const m = $('Prepare Store').first().json;
return [{ json: { ok: true, image: { reference: j.reference, fileName: j.fileName, mimeType: j.mimeType, sizeBytes: j.sizeBytes, expiresAt: j.expiresAt }, style: p.style, format: p.format, model: m.model,
  message: 'Bild als Smart File erstellt (7 Tage). Referenz exakt weitergeben (im Chat wird das Bild angezeigt) und in der Antwort die Stilvorlage „' + p.style + '“ nennen.' } }];
"""
tn, tc = [], {}
tn.append({'name': 'Start', 'type': 'n8n-nodes-base.executeWorkflowTrigger', 'typeVersion': 1.1, 'position': [0, 0],
    'parameters': {'workflowInputs': {'values': [{'name': n} for n in ['prompt', 'style', 'headline', 'image', 'format', 'mcpContextHeader']] + [{'name': 'branding', 'type': 'boolean'}, {'name': 'xforce', 'type': 'object'}]}}})
tn.append(table('Read Settings', '{{PLUGIN_TABLE:Settings}}', [220, 0]))
tn.append(table('Read Styles', '{{PLUGIN_TABLE:Styles}}', [440, 0]))
tn.append(code('Plan', plan_tool, [660, 0]))
tn.append(switch('Route', ['error', 'agent', 'fixed', 'none'], [880, 0]))
tn.append(code('Fetch Request', fetch_asset, [1100, -200]))
tn.append(core('Fetch Asset', '{{WORKFLOW:Plugin Files}}', [1320, -200]))
tn.append({'name': 'Fetch Image', 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.4, 'position': [1320, 0], 'onError': 'continueRegularOutput',
    # Festes Ausgangsbild: nur die geprüfte HTTPS-Adresse, keine Weiterleitungen (sonst könnte sie auf interne Dienste umlenken).
    # Browser-Kennung: manche Webserver weisen Abrufe ohne sie ab.
    'parameters': {'method': 'GET', 'url': '={{ $json.url }}', 'sendHeaders': True, 'headerParameters': {'parameters': [{'name': 'User-Agent', 'value': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}]}, 'options': {'timeout': 30000, 'redirect': {'redirect': {'followRedirects': False}},
                   'response': {'response': {'fullResponse': True, 'neverError': True, 'responseFormat': 'file', 'outputPropertyName': 'data'}}}}})
tn.append(code('Prepare Model Call', prepare_model, [1540, 0]))
tn.append(iff('Model Call?', "={{ $json.route !== 'error' }}", [1760, 0]))
tn.append(core('Call Model Image', '{{WORKFLOW:Model Image}}', [1980, -100]))
tn.append(code('Prepare Store', prepare_store, [2200, -100]))
tn.append(iff('Store?', "={{ $json.route !== 'error' }}", [2420, -100]))
tn.append(core('Store Image', '{{WORKFLOW:Plugin Files}}', [2640, -200]))
tn.append(code('Result', result_tool, [2860, 0]))
for a, b in [('Start', 'Read Settings'), ('Read Settings', 'Read Styles'), ('Read Styles', 'Plan'), ('Plan', 'Route'), ('Fetch Request', 'Fetch Asset'), ('Fetch Asset', 'Prepare Model Call'),
             ('Fetch Image', 'Prepare Model Call'), ('Call Model Image', 'Prepare Store'), ('Store Image', 'Result')]: link(tc, a, b)
link(tc, 'Route', 'Result', 'Fetch Request', 'Fetch Image', 'Prepare Model Call')
link(tc, 'Model Call?', 'Call Model Image', 'Result')
link(tc, 'Prepare Model Call', 'Model Call?')
link(tc, 'Prepare Store', 'Store?')
link(tc, 'Store?', 'Store Image', 'Result')
tn.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -640], 'parameters': {'width': 900, 'height': 480, 'content':
  "## 🖼️ Image Generate\n**Funktion:** Ziel des Werkzeugs `Image_Generate` (Plugin image, Bildgenerator), Aufruf nur über das Autonomy Gate, Wirkung intern.\n\n"
  "**Stilvorlage:** ohne oder mit unbekanntem `style` kommt die Auswahl zurück, ohne Bild und ohne Kosten (bei nur einer Stilvorlage gilt diese). Steht die Headline auch im Motiv, wird abgelehnt, sonst käme sie doppelt ins Bild.\n\n"
  "**Prompt:** Motiv des Agenten, Stil der Stilvorlage (mit Formatzeile, `{Format}` = Seitenverhältnis), bei Headline oder Branding die Zeilen zum sichtbaren Bildtext mit den Schriften aus der CI, die Textregeln; bei festem Ausgangsbild der Stilvorlage deren Anweisung im Block `<photo_preservation>`. Leere Bausteine entfallen.\n\n"
  "**Bild:** über den Kern-Workflow *Model Image* (Bildmodelle der im System Setup eingerichteten Anbieter, kein eigener Zugang); mit Ausgangsbild das Modell „Mit Ausgangsbild“. Ausgangsbild: Smart File des Auftrags (über *Plugin Files*) oder festes Bild der Stilvorlage (nur HTTPS, keine Weiterleitungen).\n\n"
  "**Ergebnis:** Smart File über *Plugin Files*; ohne Smart Files im Lauf (z. B. zeitgesteuert) wird abgelehnt. Läufe werden nicht gespeichert (Prompts, Bilder)."}})
tool_wf = {'name': '🖼️ Image Generate', 'description': 'Generiert ein Bild nach Stilvorlage und CI über den Kern-Workflow Model Image und legt es als Smart File ab (Plugin image).', 'nodes': tn, 'connections': tc,
           'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'saveManualExecutions': False, 'callerPolicy': 'workflowsFromAList', 'callerIds': '{{WORKFLOW:Autonomy Gate}}'}}

# ---------------- Plugin-Seite ----------------
plan_api = SHARED + r"""
// Plugin-Seite: describe, models-save, ci-save, style-save, style-edit, style-remove. Aufruf nur über die Portal-Fassade (Header-Auth); Läufe werden nicht gespeichert.
const b = $('Webhook').first().json.body ?? {};
const s = loadSettings($('Read Settings').all().map(r => r.json)), styles = loadStyles($('Read Styles').all().map(r => r.json), true);
const err = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
const ACTIONS = ['describe', 'models-save', 'ci-save', 'style-save', 'style-edit', 'style-remove'];
if (!b || typeof b !== 'object' || !ACTIONS.includes(b.action)) return err(400, 'Ungültige Aktion.');
// Erster Aufruf: Einstellungen und Standard-Stilvorlagen anlegen (danach nur noch, was hier gepflegt wird).
if (!s.saved) return [{ json: { route: 'init', settings: { modelNew: 'system', modelReference: 'system', ...DEFAULT_CI }, styles: DEFAULT_STYLES, then: b.action === 'describe' ? null : 'Bitte erneut speichern: Die Einrichtung wurde eben angelegt.' } }];
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const v = b.values && typeof b.values === 'object' ? b.values : {};
const val = (k, max) => typeof v[k] === 'string' ? v[k].replace(/\r\n/g, '\n').slice(0, max) : '';
const list = $('List Models').first().json, models = Array.isArray(list.models) ? list.models : [];
const settingsRow = { modelNew: s.modelNew, modelReference: s.modelReference, titleFont: s.titleFont, brand: s.brand, brandFont: s.brandFont, rules: s.rules, editStyle: s.editStyle };
// Das Portal lädt die Seite nach jeder Aktion neu über describe; die zum Ändern gewählte Stilvorlage steht deshalb in den Einstellungen (editStyle) und wird nach Speichern oder Entfernen geleert.
const clear = { id: s.id, row: { ...settingsRow, editStyle: '' } };
if (b.action === 'models-save') {
  const n = val('modelNew', 128), r = val('modelReference', 128);
  const ok = (m, ref) => m === 'system' || models.some(x => x.modelId === m && (!ref || x.reference)) || m === (ref ? s.modelReference : s.modelNew);
  if (!ok(n, false) || !ok(r, true)) return err(400, 'Bildmodell nicht verfügbar.');
  return [{ json: { route: 'settings', id: s.id, row: { ...settingsRow, modelNew: n, modelReference: r }, message: 'Bildmodelle gespeichert.' } }];
}
if (b.action === 'ci-save') {
  const row = { ...settingsRow, titleFont: val('titleFont', 1000).trim(), brand: val('brand', 200).trim(), brandFont: val('brandFont', 1000).trim(), rules: val('rules', 4000).trim() };
  return [{ json: { route: 'settings', id: s.id, row, message: 'CI gespeichert.' } }];
}
if (b.action === 'style-save') {
  const name = val('name', 60).trim().toLowerCase(), format = val('format', 10), branding = val('branding', 10), style = val('style', 4000).trim(), image = val('image', 2000).trim(), imageNote = val('imageNote', 4000).trim();
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) return err(400, 'Name ungültig: Kleinbuchstaben, Ziffern und Bindestrich, bis 40 Zeichen.');
  if (!(FORMATS.includes(format) || format === 'agent') || !['yes', 'no', 'agent'].includes(branding)) return err(400, 'Format oder Branding ungültig.');
  if (!style) return err(400, 'Stil fehlt.');
  if (image && !imageUrl(image)) return err(400, 'Festes Ausgangsbild: nur eine https-Adresse mit öffentlichem Hostnamen.');
  const existing = styles.find(t => t.name === name);
  if (!existing && styles.length >= """ + str(MAX_STYLES) + r""") return err(409, 'Höchstens """ + str(MAX_STYLES) + r""" Stilvorlagen.');
  return [{ json: { route: 'style', id: existing?.id ?? null, row: { name, format, branding, style, image, imageNote }, clear, message: 'Stilvorlage „' + name + '“ gespeichert.' } }];
}
const row = styles.find(t => String(t.id) === String(b.rowId));
if (!row) return err(404, 'Stilvorlage nicht gefunden.');
if (b.action === 'style-edit') return [{ json: { route: 'settings', id: s.id, row: { ...settingsRow, editStyle: row.name }, message: 'Stilvorlage „' + row.name + '“ zum Ändern geladen.' } }];
return [{ json: { route: 'remove', id: row.id, clear, message: 'Stilvorlage „' + row.name + '“ entfernt.' } }];
"""
init_styles = r"""
// Standard-Stilvorlagen beim ersten Öffnen (je Zeile ein Eintrag).
return $('Plan Request').first().json.styles.map(s => ({ json: s }));
"""
describe = SHARED + r"""
// Seite aus Status, Formularen, Liste und Prompt-Vorschau; Inhalte aus den Plugin-Tabellen, Bildmodelle aus Model Image.
const s = loadSettings($('Read Settings After').all().map(r => r.json)), styles = loadStyles($('Read Styles After').all().map(r => r.json), true);
const plan = $('Plan Request').first().json, list = $('List Models').first().json;
const models = Array.isArray(list.models) ? list.models : [], providers = Array.isArray(list.providers) ? list.providers : [];
const PROVIDER = { openai: 'OpenAI', gemini: 'Google Gemini' };
const sys = list.systemModel?.modelId ? 'Systemmodell Bild (' + list.systemModel.modelId + (PROVIDER[list.systemModel.provider] ? ' · ' + PROVIDER[list.systemModel.provider] : '') + ')' : 'Systemmodell Bild';
const label = id => id === 'system' ? sys : id + (models.find(m => m.modelId === id) ? ' · ' + (PROVIDER[models.find(m => m.modelId === id).provider] ?? '') : ' (nicht verfügbar)');
const options = (ref, current) => {
  const ids = ['system', ...models.filter(m => !ref || m.reference).map(m => m.modelId)];
  if (!ids.includes(current)) ids.push(current);
  return ids.map(id => ({ value: id, label: label(id).slice(0, 120) }));
};
const unavailable = [s.modelNew, s.modelReference].filter(m => m !== 'system' && !models.some(x => x.modelId === m));
const anyModel = models.length > 0;
const DOC = 'https://github.com/rgies/ai-xforce-plugins/blob/main/plugins/image/README.md';
const BR = { yes: 'Ja', no: 'Nein', agent: 'Agent' };
const host = u => imageUrl(u)?.host ?? '';
const edit = s.editStyle ? styles.find(t => t.name === s.editStyle) ?? null : null;
const pv = edit ?? styles[0];
const sections = [
  { type: 'status', id: 'overview', title: 'Bildgenerator',
    text: 'Generiert Bilder nach euren Stilvorlagen und eurer CI, auf Wunsch auf Basis eines Ausgangsbilds. Genutzt werden die Bildmodelle der Anbieter aus System Setup › KI-Anbieter; das Plugin hat keinen eigenen Zugang. Ergebnisse sind Smart Files des Auftrags.',
    links: [{ label: 'Anleitung', url: DOC }],
    items: [
      { label: 'Werkzeug', value: 'Image Generate (in der Personalakte freigeben)' },
      { label: 'Neu generieren', value: label(s.modelNew), ...(unavailable.includes(s.modelNew) ? { tone: 'warn' } : {}) },
      { label: 'Mit Ausgangsbild', value: label(s.modelReference), ...(unavailable.includes(s.modelReference) ? { tone: 'warn' } : {}) },
      { label: 'Stilvorlagen', value: String(styles.length) },
      ...providers.map(p => ({ label: PROVIDER[p.provider] ?? p.provider, value: p.status === 'ok' ? 'eingerichtet' : p.status === 'not-configured' ? 'nicht eingerichtet' : 'nicht erreichbar', tone: p.status === 'ok' ? 'ok' : 'neutral' })),
      ...(list.error ? [{ label: 'Model Image', value: 'nicht erreichbar – Kern aktualisieren', tone: 'error' }] : [])] },
  { type: 'form', id: 'models', title: 'Bildmodelle',
    text: 'Generieren mit Ausgangsbild kostet je Bild meist mehr und ist deshalb getrennt wählbar; dort stehen nur Modelle, die ein Ausgangsbild annehmen. Mit „Systemmodell Bild“ folgt das Plugin einem Wechsel unter System Setup › KI-Modelle.',
    fields: [{ name: 'modelNew', label: 'Neu generieren', type: 'select', required: true, options: options(false, s.modelNew), default: s.modelNew },
             { name: 'modelReference', label: 'Mit Ausgangsbild generieren', type: 'select', required: true, options: options(true, s.modelReference), default: s.modelReference }],
    submit: { label: 'Speichern', action: 'models-save' } },
  { type: 'form', id: 'ci', title: 'CI',
    text: 'Gilt für alle Stilvorlagen. Gibt der Agent eine Headline mit oder hat die Stilvorlage Branding, folgen nach dem Stil die Zeile „Sichtbarer Bildtext und Typografie:“, Headline, Branding und die Textregeln. Ein leeres Feld lässt seine Zeile weg.',
    fields: [{ name: 'titleFont', label: 'Schrift Headline', type: 'text', default: s.titleFont },
             { name: 'brand', label: 'Branding', type: 'text', placeholder: 'z. B. beispiel.de', default: s.brand, help: 'Text im Bild bei Stilvorlagen mit Branding; leer = kein Branding.' },
             { name: 'brandFont', label: 'Schrift Branding', type: 'text', default: s.brandFont },
             { name: 'rules', label: 'Textregeln', type: 'textarea', default: s.rules }],
    submit: { label: 'Speichern', action: 'ci-save' } },
  { type: 'rows', id: 'styles', title: 'Stilvorlagen',
    text: 'Der Agent wählt die Stilvorlage nach Name und Stil passend zum Verwendungszweck (ohne Angabe bekommt er die Auswahl, ohne Kosten) und gibt das Motiv mit, optional Headline und ein Ausgangsbild aus dem Auftrag. „Agent“: Format bzw. Branding gibt der Agent beim Aufruf an. Ein Ausgangsbild des Agenten ersetzt das feste.',
    columns: [{ key: 'name', label: 'Name' }, { key: 'format', label: 'Format' }, { key: 'branding', label: 'Branding' }, { key: 'image', label: 'Ausgangsbild' }, { key: 'style', label: 'Stil (ohne Formatzeile)' }],
    rows: styles.filter(t => t.id !== undefined).map(t => ({ id: String(t.id), cells: { name: t.name, format: t.format === 'agent' ? 'Agent' : t.format, branding: BR[t.branding], image: t.image ? host(t.image) + ' · fest' : '–',
      style: t.style.replace(/^Vollflächiges Bild \{Format\}\.[^\n]*\n*/, '').replace(/\s+/g, ' ').slice(0, 140) } })),
    actions: [{ label: 'Bearbeiten', action: 'style-edit' }, { label: 'Entfernen', action: 'style-remove', danger: true }] },
  { type: 'form', id: 'style', title: edit ? 'Stilvorlage „' + edit.name + '“ ändern' : 'Stilvorlage anlegen oder ändern',
    text: (edit ? 'Ein anderer Name legt eine neue Stilvorlage an. ' : 'Gleicher Name ersetzt die Stilvorlage. ') + '{Format} im Stil wird durch das Format ersetzt.',
    fields: [{ name: 'name', label: 'Name', type: 'text', required: true, placeholder: 'z. B. produkt', ...(edit ? { default: edit.name } : {}) },
             { name: 'format', label: 'Format', type: 'select', required: true, default: edit?.format ?? '16:9', options: [...FORMATS.map(f => ({ value: f, label: f })), { value: 'agent', label: 'Agent wählt' }] },
             { name: 'branding', label: 'Branding', type: 'select', required: true, default: edit?.branding ?? 'yes', options: [{ value: 'yes', label: 'Ja' }, { value: 'no', label: 'Nein' }, { value: 'agent', label: 'Agent wählt' }] },
             { name: 'style', label: 'Stil', type: 'textarea', required: true, default: edit?.style ?? FORMAT_LINE + '\n\n', help: 'Steht im Prompt direkt nach dem Motiv.' },
             { name: 'image', label: 'Festes Ausgangsbild (optional)', type: 'text', placeholder: 'https://…/bild.jpg', ...(edit?.image ? { default: edit.image } : {}), help: 'https-Adresse eines Bilds (PNG, JPEG, WebP). Ohne Ausgangsbild vom Agenten wird damit generiert.' },
             { name: 'imageNote', label: 'Anweisung zum festen Ausgangsbild (optional)', type: 'textarea', ...(edit?.imageNote ? { default: edit.imageNote } : {}), help: 'Nur zusammen mit dem festen Ausgangsbild; steht am Ende im Block <photo_preservation>.' }],
    submit: { label: 'Speichern', action: 'style-save' } },
  ...(pv ? [{ type: 'text', id: 'preview', title: 'Prompt-Vorschau', monospace: true,
    text: 'Stilvorlage „' + pv.name + '“ mit Beispielmotiv und Headline, genau so, wie das Bildmodell den Prompt erhält' + (pv.format === 'agent' ? ' (Format 16:9)' : '') + '.',
    body: buildPrompt(s, pv, { prompt: 'Ein Team plant gemeinsam die Arbeit von morgen in einem hellen Projektraum.', headline: 'Die Zukunft der Arbeit', format: '16:9', branded: true }).slice(0, 8000) }] : []),
];
const status = list.error || !anyModel ? { label: 'Kein Bildmodell', tone: 'warn' } : unavailable.length ? { label: 'Modell prüfen', tone: 'warn' } : !styles.length ? { label: 'Einrichtung offen', tone: 'warn' } : { label: 'Bereit', tone: 'ok' };
const msg = plan.message ?? plan.then ?? undefined;
return [{ json: { status: 200, body: { version: 1, title: 'Bildgenerator', status, sections, ...(msg ? { message: msg } : {}) } } }];
"""
an, ac = [], {}
an.append({'name': 'Webhook', 'type': 'n8n-nodes-base.webhook', 'typeVersion': 2.1, 'position': [0, 0], 'credentials': PORTAL,
    'parameters': {'httpMethod': 'POST', 'path': 'ai-xforce/plugin/image', 'authentication': 'headerAuth', 'responseMode': 'responseNode', 'options': {}}})
an.append(table('Read Settings', '{{PLUGIN_TABLE:Settings}}', [220, 0]))
an.append(table('Read Styles', '{{PLUGIN_TABLE:Styles}}', [440, 0]))
an.append(code('List Request', "return [{ json: { operation: 'list' } }];", [660, 0]))
an.append(core('List Models', '{{WORKFLOW:Model Image}}', [880, 0]))
an.append(code('Plan Request', plan_api, [1100, 0]))
an.append(switch('Route', ['describe', 'init', 'settings', 'style', 'remove', 'respond'], [1320, 0]))
an.append(insert('Insert Settings', '{{PLUGIN_TABLE:Settings}}', SETTINGS, "$('Plan Request').first().json.settings", [1540, -300]))
an.append(code('Default Styles', init_styles, [1760, -300]))
an.append(insert('Insert Default Styles', '{{PLUGIN_TABLE:Styles}}', STYLES, '$json', [1980, -300]))
an.append(iff('Settings Saved?', "={{ $json.id !== undefined && $json.id !== null }}", [1540, -100]))
an.append(update('Update Settings', '{{PLUGIN_TABLE:Settings}}', SETTINGS, "$('Plan Request').first().json.row", "={{ $('Plan Request').first().json.id }}", [1760, -140]))
an.append(insert('Insert Settings Row', '{{PLUGIN_TABLE:Settings}}', SETTINGS, "$('Plan Request').first().json.row", [1760, -40]))
an.append(iff('Style Exists?', "={{ $json.id !== null }}", [1540, 100]))
an.append(update('Update Style', '{{PLUGIN_TABLE:Styles}}', STYLES, "$('Plan Request').first().json.row", "={{ $('Plan Request').first().json.id }}", [1760, 60]))
an.append(insert('Insert Style', '{{PLUGIN_TABLE:Styles}}', STYLES, "$('Plan Request').first().json.row", [1760, 160]))
an.append({'name': 'Remove Style', 'type': 'n8n-nodes-base.dataTable', 'typeVersion': 1.1, 'position': [1540, 300], 'alwaysOutputData': True,
    'parameters': {'operation': 'deleteRows', 'dataTableId': {'__rl': True, 'mode': 'id', 'value': '{{PLUGIN_TABLE:Styles}}'}, 'filters': {'conditions': [{'keyName': 'id', 'condition': 'eq', 'keyValue': "={{ $('Plan Request').first().json.id }}"}]}}})
an.append({**update('Clear Edit Style', '{{PLUGIN_TABLE:Settings}}', SETTINGS, "$('Plan Request').first().json.clear.row", "={{ $('Plan Request').first().json.clear.id }}", [1980, 100]), 'executeOnce': True, 'alwaysOutputData': True})
an.append(code('Saved', 'return [{ json: {} }];', [2200, 0]))
read_after = table('Read Settings After', '{{PLUGIN_TABLE:Settings}}', [2420, 0])
an.append(read_after)
an.append(table('Read Styles After', '{{PLUGIN_TABLE:Styles}}', [2640, 0]))
an.append(code('Describe', describe, [2860, 0]))
an.append({'name': 'Respond', 'type': 'n8n-nodes-base.respondToWebhook', 'typeVersion': 1.5, 'position': [3080, 0],
    'parameters': {'respondWith': 'json', 'responseBody': '={{ $json.body }}', 'options': {'responseCode': '={{ $json.status }}', 'responseHeaders': {'entries': [{'name': 'Cache-Control', 'value': 'no-store'}]}}}})
for a, b in [('Webhook', 'Read Settings'), ('Read Settings', 'Read Styles'), ('Read Styles', 'List Request'), ('List Request', 'List Models'), ('List Models', 'Plan Request'), ('Plan Request', 'Route'),
             ('Insert Settings', 'Default Styles'), ('Default Styles', 'Insert Default Styles'), ('Insert Default Styles', 'Saved'),
             ('Update Settings', 'Saved'), ('Insert Settings Row', 'Saved'), ('Update Style', 'Clear Edit Style'), ('Insert Style', 'Clear Edit Style'), ('Remove Style', 'Clear Edit Style'), ('Clear Edit Style', 'Saved'),
             ('Saved', 'Read Settings After'), ('Read Settings After', 'Read Styles After'), ('Read Styles After', 'Describe'), ('Describe', 'Respond')]: link(ac, a, b)
link(ac, 'Route', 'Saved', 'Insert Settings', 'Settings Saved?', 'Style Exists?', 'Remove Style', 'Respond')
link(ac, 'Settings Saved?', 'Update Settings', 'Insert Settings Row')
link(ac, 'Style Exists?', 'Update Style', 'Insert Style')
an.append({'name': 'Documentation', 'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [0, -620], 'parameters': {'width': 900, 'height': 360, 'content':
  "## 🖼️ Image Generate - Seite\n**Funktion:** Seite des Plugins image (Bildgenerator) im Portal (`POST /webhook/ai-xforce/plugin/image`, Header-Auth des Portals): `describe`, `models-save`, `ci-save`, `style-save`, `style-edit`, `style-remove`.\n\n"
  "**Daten:** *plugin image · Settings* (eine Zeile: Bildmodelle, CI, `editStyle` = zum Ändern gewählte Stilvorlage, weil das Portal die Seite nach jeder Aktion neu lädt) und *plugin image · Styles* (Stilvorlagen). Beim ersten Öffnen legt die Seite die Einstellungen und die Standard-Stilvorlagen an.\n\n"
  "**Bildmodelle:** Liste aus dem Kern-Workflow *Model Image* (Anbieter aus System Setup); `system` = Systemmodell Bild.\n\n"
  "**Ohne Portal:** Zeilen der beiden Tabellen bearbeiten. Läufe werden nicht gespeichert."}})
api_wf = {'name': '🖼️ Image Generate - Seite', 'description': 'Seite des Plugins image (Bildgenerator): Bildmodelle, CI und Stilvorlagen pflegen, Prompt-Vorschau (Plugin-API).', 'nodes': an, 'connections': ac,
          'settings': {'executionOrder': 'v1', 'saveManualExecutions': False, 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'none', 'callerPolicy': 'none'}}

# ---------------- Werkzeug (deklarativ) ----------------
def param(name, desc, t='string', default=''): return {'name': name, 'type': t, 'description': desc, 'default': default}
tool = {'name': 'Image_Generate', 'workflow': 'Generate', 'effect': 'internal',
  'description': 'Generiert ein Bild nach Stilvorlage und CI, auf Wunsch mit Ausgangsbild – zusätzliche LLM Kosten.\n\n'
    'style = Name der Stilvorlage passend zum Verwendungszweck (z. B. LinkedIn-Post, Blogartikel). Namen nicht raten: Sind sie nicht bekannt, zuerst mit leerem style aufrufen; das liefert die Auswahl ohne Bild und ohne Kosten. '
    'prompt = nur die visuelle Bildidee (Motiv, Szene, Komposition, Metapher) in einem bis drei Sätzen; keine Titel, Hooks, Headlines, Textflächen, Stil-, Format-, Schrift- oder Branding-Angaben. '
    'headline = exakter sichtbarer Bildtitel, nur hier und nie im prompt; leer, wenn kein Text ins Bild soll. image = Smart File asset:UUID aus diesem Auftrag als Ausgangsbild (z. B. ein Foto aus dem Chat), sonst leer. format und branding nur, wenn die Stilvorlage sie dem Agenten überlässt. '
    'Ergebnis ist ein Smart File (Referenz asset:UUID); die Referenz exakt weitergeben und die verwendete Stilvorlage nennen. Jeder Aufruf kostet; nicht für Varianten auf Vorrat aufrufen.',
  'params': [param('prompt', 'Nur die visuelle Bildidee: Motiv, Szene, Komposition, Metapher. Keine Titel, Hooks, Headlines, Textflächen, Schrift-, Stil- oder Branding-Angaben'), param('style', 'Name der Stilvorlage passend zum Verwendungszweck; leer = Auswahl abrufen (kein Bild, keine Kosten)'),
             param('headline', 'Exakter sichtbarer Bildtitel, höchstens 120 Zeichen, ohne Untertitel; nicht im prompt wiederholen; leer = kein Text'), param('image', 'Ausgangsbild als Smart File asset:UUID aus diesem Auftrag; leer = keins'),
             param('format', 'Seitenverhältnis, z. B. 16:9; nur wenn die Stilvorlage es dem Agenten überlässt'), param('branding', 'Branding ins Bild; nur wenn die Stilvorlage es dem Agenten überlässt', 'boolean', False)]}

bundle = {'format': 1, 'id': 'image', 'name': 'Bildgenerator', 'version': VERSION, 'pluginApi': 5,
  'description': 'Bilder nach euren Stilvorlagen und eurer CI generieren, auf Wunsch auf Basis eines Ausgangsbilds. Nutzt die Bildmodelle der Anbieter aus dem System Setup (kein eigener Zugang); Ergebnis als Smart File. Werkzeug Image Generate.',
  'requires': ['WORKFLOW:Autonomy Gate', 'CREDENTIAL:Portal Header Auth', 'WORKFLOW:Plugin Files', 'WORKFLOW:Model Image'],
  'access': {'internet': ['feste Ausgangsbilder von den in Stilvorlagen eingetragenen https-Adressen'],
             'coreData': ['Bildmodelle der im System Setup eingerichteten Anbieter (über Model Image, ohne eigenen Zugang)', 'Smart Files des Auftrags (Ausgangsbild holen, Ergebnis ablegen, über Plugin Files)', 'Geprüfter Laufkontext vom Autonomy Gate'],
             'notes': ['Jedes Bild verursacht Kosten beim Anbieter des gewählten Bildmodells.', 'Prompts und Bilder werden nicht in Läufen gespeichert.']},
  'tables': [{'key': 'Settings', 'columns': [{'name': c, 'type': 'string'} for c in SETTINGS]}, {'key': 'Styles', 'columns': [{'name': c, 'type': 'string'} for c in STYLES]}],
  'workflows': [{'key': 'Generate', 'workflow': tool_wf}, {'key': 'Page', 'workflow': api_wf}],
  'tools': [tool], 'api': 'Page'}
json.dump(bundle, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
open(OUT, 'a').write('\n')
print('ok', len(tn), len(an))
