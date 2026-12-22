// Gemeinsame Bausteine (Auslöser und Werkzeug): Markdown → WhatsApp-Format, Aufteilen langer Texte, verständliche Meta-Fehler.
// Muster bewusst linear bzw. begrenzt: Agententexte dürfen den Task Runner von n8n nie blockieren (vier Nachrichten fassen höchstens 16.000 Zeichen).
const toWhatsApp = v => String(v ?? '').slice(0, 20000).replace(/\r\n?/g, '\n').split(/(```[\s\S]*?```)/).map((part, i) => {
  if (i % 2) return part.replace(/^```[A-Za-z0-9_+-]*\n/, '```\n');
  return part.split('\n').filter(l => !(/^[\s:|-]+$/.test(l) && l.includes('---'))).map(l => {
    const table = l.length > 2 && l.trim().startsWith('|') && l.trim().endsWith('|') ? l.trim().slice(1, -1).split('|').map(c => c.trim()).join(' | ') : l;
    const h = table.trim().match(/^#{1,6}\s+(\S.*)$/);
    const s = (h ? h[1].replace(/ #{1,6}$/, '').replace(/\*\*|__/g, '') : table)
      .replace(/!\[([^\]]{0,300})\]\([^)\s]{1,2000}\)/g, '$1')
      .replace(/\[([^\]]{1,300})\]\((https?:\/\/[^)\s]{1,2000})\)/g, (m, t, u) => t === u ? u : t + ' (' + u + ')')
      .replace(/\*\*(?=\S)(.{1,1000}?)(?<=\S)\*\*/g, '*$1*').replace(/(^|[^\w])__(?=\S)(.{1,1000}?)(?<=\S)__(?!\w)/g, '$1*$2*').replace(/~~(?=\S)(.{1,1000}?)(?<=\S)~~/g, '~$1~')
      .replace(/^(\s*)[*+]\s+/, '$1- ');
    return h ? '*' + s + '*' : s;
  }).join('\n');
}).join('').replace(/\n{3,}/g, '\n\n').trim();
// WhatsApp erlaubt 4096 Zeichen je Nachricht: an Absätzen, Zeilen oder Wörtern teilen, höchstens vier Nachrichten.
const chunks = (v, size = 4000, max = 4) => {
  const out = []; let rest = String(v ?? '').trim();
  while (rest && out.length < max) {
    if (rest.length <= size) { out.push(rest); rest = ''; break; }
    const cut = rest.slice(0, size), at = [cut.lastIndexOf('\n\n'), cut.lastIndexOf('\n'), cut.lastIndexOf(' ')].find(n => n > size / 2) ?? size;
    out.push(rest.slice(0, at).trim()); rest = rest.slice(at).trim();
  }
  if (rest) out[out.length - 1] = out[out.length - 1].slice(0, size - 20).trim() + '\n… (gekürzt)';
  return out;
};
// Antwort der Graph API (fullResponse, neverError) → null bei Erfolg, sonst { code, text }.
const graphError = r => {
  const s = Number(r?.statusCode), e = r?.body?.error;
  if (s >= 200 && s < 300 && !e) return null;
  const code = Number(e?.code) || s || 0;
  const text = code === 190 || s === 401 ? 'Zugangstoken ungültig oder abgelaufen'
    : code === 131047 ? 'letzte Nachricht des Empfängers ist länger als 24 Stunden her'
    : code === 133005 ? 'PIN falsch (die Nummer hat bereits eine PIN für die Verifizierung in zwei Schritten)'
    : code === 133016 ? 'zu viele Registrierungen dieser Nummer, frühestens in 72 Stunden erneut versuchen'
    : code === 133010 ? 'die Nummer ist bei Meta noch nicht registriert'
    : code === 131030 ? 'Empfänger steht nicht in der Empfängerliste der Meta-Testnummer'
    : [4, 80007, 130429, 131056].includes(code) ? 'zu viele Nachrichten, später erneut versuchen'
    : code === 10 || (code >= 200 && code < 300) || s === 403 ? 'dem Zugangstoken fehlen Rechte (whatsapp_business_messaging, whatsapp_business_management)'
    : !s ? 'Meta ist nicht erreichbar' : 'Meta meldet Fehler ' + code;
  return { code, text };
};
