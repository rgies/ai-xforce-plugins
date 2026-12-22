// Gemeinsam für Werkzeug und Plugin-Seite (in beide Code-Knoten eingefügt): Standardwerte, Lesen der Tabellen, Promptbau.
// Der Promptbau entspricht Baustein für Baustein dem bewährten Aufbau (Motiv, Stil mit Formatzeile, Bildtext, Textregeln,
// bei festem Ausgangsbild die Anweisung im Block <photo_preservation>); Bausteine ohne Inhalt entfallen.
const FORMATS = ['1:1', '4:5', '3:4', '2:3', '9:16', '16:9', '3:2', '4:3', '5:4', '3:1', '20:9', '21:9'];
const FORMAT_LINE = 'Vollflächiges Bild {Format}. Kein Rand, kein Rahmen, keine Balken.';
const DEFAULT_CI = {
  titleFont: 'Inter Bold, ca. 40pt; direkt und transparent in das Foto integriert; deutliche visuelle Priorität; dezenter Schlagschatten',
  brand: '',
  brandFont: 'Arial Regular, ca. 8pt; unten zentriert; direkt und transparent in das Foto integriert; schlicht und neutral',
  rules: 'Rendere ausschließlich die Textinhalte in Anführungszeichen nach „Headline:“ bzw. „Branding:“ als lesbaren Text. Alles nach „Schrift:“ ist ausschließlich Gestaltung und kein Textinhalt. Keine weiteren lesbaren Wörter oder Beschriftungen im Bild. Passe die Schriftfarbe jedes sichtbaren Textelements automatisch an den lokalen Bildausschnitt an: hell oder dunkel für hohen Kontrast und gute Lesbarkeit. Der Text steht direkt auf dem Foto. Keine Box, kein Banner und keine transparente oder deckende Fläche hinter dem Text; falls nötig nur ein dezenter Schlagschatten.',
};
const DEFAULT_STYLES = [
  { name: 'social', format: '4:5', branding: 'yes', style: FORMAT_LINE + '\n\nCineastische Inszenierung mit starker Lichtführung, Tiefe, Kontrast und klarer visueller Spannung. Hochwertig und glaubwürdig.' },
  { name: 'blog', format: '16:9', branding: 'yes', style: FORMAT_LINE + '\n\nAnspruchsvoller Editorial-Look wie in einem hochwertigen Wirtschaftsmagazin. Klar komponiert, reduziert und glaubwürdig. Keine Stockfoto-Ästhetik.' },
  { name: 'newsletter', format: '3:1', branding: 'no', style: FORMAT_LINE + '\n\nReduzierter Premium-Look mit ruhiger Komposition, klarer Lichtführung und wenigen starken Elementen. Modern und professionell.' },
  { name: 'fotorealistisch', format: 'agent', branding: 'agent', style: FORMAT_LINE + '\n\nFotorealistische hochwertige Fotografie mit natürlicher Anatomie, realistischer Beleuchtung und professioneller Kamerawirkung. Keine Illustration.' },
  { name: 'illustration', format: 'agent', branding: 'agent', style: FORMAT_LINE + '\n\nHochwertige moderne Editorial-Illustration mit klaren Formen und professioneller Komposition. Keine Comic- oder Clipart-Optik.' },
].map(s => ({ image: '', imageNote: '', ...s }));
const str = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
// Einstellungen und Stilvorlagen aus den Plugin-Tabellen; ohne Einstellungszeile (Seite nie geöffnet) gelten die Standardwerte.
function loadSettings(rows) {
  const r = rows.find(x => x && x.id !== undefined);
  if (!r) return { saved: false, modelNew: 'system', modelReference: 'system', ...DEFAULT_CI };
  return { saved: true, id: r.id, modelNew: str(r.modelNew, 128) || 'system', modelReference: str(r.modelReference, 128) || 'system',
    titleFont: str(r.titleFont, 1000), brand: str(r.brand, 200), brandFont: str(r.brandFont, 1000), rules: str(r.rules, 4000), editStyle: str(r.editStyle, 60) };
}
function loadStyles(rows, saved) {
  const list = rows.filter(x => x && x.id !== undefined && /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(x.name ?? '')))
    .map(x => ({ id: x.id, name: x.name, format: FORMATS.includes(x.format) || x.format === 'agent' ? x.format : '16:9', branding: ['yes', 'no', 'agent'].includes(x.branding) ? x.branding : 'no',
      style: str(x.style, 4000), image: str(x.image, 2000), imageNote: str(x.imageNote, 4000) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return list.length || saved ? list : DEFAULT_STYLES;
}
// Feste Ausgangsbilder: nur HTTPS mit öffentlichem Hostnamen (keine internen Dienste, keine Zugangsdaten in der Adresse).
const imageUrl = v => {
  const m = String(v ?? '').trim().match(/^https:\/\/([A-Za-z0-9.-]+)(?::(443))?(\/[^\s]*)?$/);
  if (!m || String(v).length > 2000) return null;
  const host = m[1].toLowerCase();
  if (!host.includes('.') || /^[\d.]+$/.test(host) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa)$/.test(host)) return null;
  return { url: 'https://' + host + (m[3] ?? '/'), host };
};
// call: prompt (Motiv), headline, format (bei Format „agent“), branded (bei Branding „agent“), fromAgent (Ausgangsbild vom Agenten).
function buildPrompt(ci, v, call) {
  const fmt = v.format === 'agent' ? (call.format || '16:9') : v.format;
  const branded = v.branding === 'agent' ? call.branded === true : v.branding === 'yes';
  const head = String(call.headline || '').trim(), brand = branded ? String(ci.brand || '').trim() : '';
  const p = [String(call.prompt || '').trim(), String(v.style || '').replaceAll('{Format}', fmt).trim(),
    head || brand ? 'Sichtbarer Bildtext und Typografie:' : '',
    head ? 'Headline: "' + head + '" — Schrift: ' + String(ci.titleFont || '').trim() : '',
    brand ? 'Branding: "' + brand + '" — Schrift: ' + String(ci.brandFont || '').trim() : '',
    String(ci.rules || '').trim()].filter(Boolean).join('\n\n');
  const note = String(v.imageNote || '').trim();
  return !call.fromAgent && v.image && note ? p + '\n<photo_preservation>\n' + note + '\n</photo_preservation>' : p;
}
