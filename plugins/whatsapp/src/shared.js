// Gemeinsame Bausteine (Auslöser und Werkzeug): Markdown → WhatsApp-Format, Aufteilen langer Texte, verständliche Meta-Fehler.
const toWhatsApp = v => String(v ?? '').replace(/\r\n?/g, '\n').split(/(```[\s\S]*?```)/).map((part, i) => {
  if (i % 2) return part.replace(/^```[A-Za-z0-9_+-]*\n/, '```\n');
  return part.split('\n').filter(l => !/^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/.test(l)).map(l => {
    const table = /^\s*\|.*\|\s*$/.test(l) ? l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()).join(' | ') : l;
    const h = table.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*$/);
    const s = (h ? h[1].replace(/\*\*|__/g, '') : table)
      .replace(/!\[([^\]]*)\]\([^)\s]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (m, t, u) => t === u ? u : t + ' (' + u + ')')
      .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '*$1*').replace(/(^|[^\w])__(?=\S)(.+?)(?<=\S)__(?!\w)/g, '$1*$2*').replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '~$1~')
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
    : code === 131030 ? 'Empfänger steht nicht in der Empfängerliste der Meta-Testnummer'
    : [4, 80007, 130429, 131056].includes(code) ? 'zu viele Nachrichten, später erneut versuchen'
    : code === 10 || (code >= 200 && code < 300) || s === 403 ? 'dem Zugangstoken fehlen Rechte (whatsapp_business_messaging, whatsapp_business_management)'
    : !s ? 'Meta ist nicht erreichbar' : 'Meta meldet Fehler ' + code;
  return { code, text };
};
