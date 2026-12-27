// Aus E-Mails werden Dokumente des Suchindex: Betreff, Beteiligte und der neue Text ohne Zitate. Aussortiertes wird nirgends gespeichert.
const c = $('Configuration').first().json, plan = $('Folders').all().map(x => x.json), boxes = new Map(active(rows('Read Mailboxes Again')).map(b => [Number(b.id), b]));
const entity = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€' };
const char = n => { try { return String.fromCodePoint(n); } catch { return ' '; } };
const fromHtml = h => String(h ?? '').slice(0, 300000).replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<\/?(b|strong|i|em|u|span|font|a)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (m, n) => char(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => char(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => entity[n] ?? ' ');
const tidy = t => t.slice(0, 200000).replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
/** Nur das Neue: Zitierte Vorgänger stehen in ihren eigenen E-Mails. Weiterleitungen bleiben ganz. */
const fresh = (text, subject) => {
  if (/^\s*(wg|fwd?|weitergeleitet)\s*:/i.test(subject)) return text;
  const marks = [/^[ \t]*(?:Am|On)\b[^\n]{5,200}(?:\n[^\n]{0,120})?\b(?:schrieb|wrote)\b[^\n]{0,80}:[ \t]*$/m, /^[ \t]*-{2,}[ \t]*(?:Ursprüngliche Nachricht|Originalnachricht|Original Message)/im, /^[ \t]*\*?(?:Von|From):\*?[^\n]+\n[ \t]*\*?(?:Gesendet|Sent|Datum|Date|An|To):/m, /^[ \t]*>/m];
  const at = Math.min(...marks.map(r => { const i = text.search(r); return i < 0 ? Infinity : i; })), head = Number.isFinite(at) ? text.slice(0, at).trim() : text;
  return head.length >= 3 ? head : text.slice(0, 1500);
};
// Gleicher Text = gleiche Kennung: So überschreibt keine fremde E-Mail mit nachgemachter Message-ID eine vorhandene.
const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const x = s.charCodeAt(i); a = Math.imul(a ^ x, 2654435761); b = Math.imul(b ^ x, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
const people = list => (Array.isArray(list) ? list : []).map(p => ({ name: line(p?.name, 120).replace(/[<>:"]/g, ' ').trim(), mail: line(p?.address, 200).toLowerCase() })).filter(p => p.mail.includes('@'));
const show = p => p.name && p.name.toLowerCase() !== p.mail ? p.name + ' <' + p.mail + '>' : p.mail;
const ids = v => (JSON.stringify(v ?? '').match(/[^\s<>"'\\,\[\]]+@[^\s<>"'\\,\[\]]+/g) ?? []).map(x => x.slice(0, 300));
const flat = v => typeof v === 'string' ? v : JSON.stringify(v ?? '');
const got = plan.map(() => ({ mails: [], error: '' }));
for (const item of $('List Mails').all()) {
  const at = Array.isArray(item.pairedItem) ? item.pairedItem[0] : item.pairedItem, g = got[typeof at === 'object' ? at?.item ?? 0 : at ?? 0]; if (!g) continue;
  if (item.json?.error) g.error = line(typeof item.json.error === 'string' ? item.json.error : item.json.error?.message ?? 'Unbekannter Fehler', 200); else if (Number(item.json?.uid)) g.mails.push(item.json);
}
const out = plan.map((d, i) => {
  const { mails, error } = got[i], box = boxes.get(d.box), result = { key: d.key, box: d.box, folder: d.folder, state: d.state, error, gone: !box, uid: d.state.uid, read: 0, more: false, newest: '', documents: [] };
  if (error || !box) return result;
  // Mit „N:*“ liefert der Server immer mindestens die letzte E-Mail, auch eine schon gelesene.
  const list = mails.filter(m => Number(m.uid) > d.state.uid).sort((a, b) => a.uid - b.uid), documents = new Map();
  result.read = list.length; result.more = list.length > 0 && mails.length >= c.batch; if (list.length) result.uid = Number(list.at(-1).uid);
  for (const m of list) {
    const e = m.envelope ?? {}, h = m.headers ?? {}, from = people(e.from)[0], subject = line(e.subject, 300), sent = Date.parse(e.date ?? ''), at = Math.min(Number.isFinite(sent) ? sent : Date.now(), Date.now());
    const bulk = h.list || h['list-id'] || h['list-unsubscribe'] || /^"?(bulk|list|junk)\b/i.test(flat(h.precedence));
    if (!from || at < Date.parse(d.state.since) - DAY || /auto-replied/i.test(flat(h['auto-submitted'])) || h['x-autoreply'] || /\bdmarc=fail\b/i.test(flat(h['authentication-results'])) || (bulk && box.bulk !== 'keep')) continue;
    const others = [...new Map([...people(e.to), ...people(e.cc)].filter(p => p.mail !== from.mail).map(p => [p.mail, p])).values()], files = (Array.isArray(m.attachmentsInfo) ? m.attachmentsInfo : []).map(f => line(f?.filename ?? f?.name, 120)).filter(Boolean).slice(0, 20);
    const plain = tidy(String(m.textContent ?? '')), body = block(fresh(plain || tidy(fromHtml(m.htmlContent)), subject), c.maxTextChars), text = [body, files.length ? 'Anhänge: ' + files.join(', ') : ''].filter(Boolean).join('\n\n');
    const own = ids(e.messageId)[0] ?? line(e.messageId, 300), messageId = own || 'ohne-' + from.mail + '-' + at, thread = ids(h.references)[0] ?? ids(h['in-reply-to'])[0] ?? messageId;
    const id = messageId + ' ' + hash(from.mail + '\n' + subject + '\n' + text.replace(/\s+/g, ' ')), date = new Date(at).toISOString();
    documents.set(id, { id, scopes: [scopeOf(box)], group: thread, title: subject || '(ohne Betreff)', text, date, labels: ['von:' + show(from), ...others.slice(0, 30).map(p => 'an:' + show(p))].map(x => x.slice(0, 300)), meta: { m: messageId } });
    if (date > result.newest) result.newest = date;
  }
  result.documents = [...documents.values()]; return result;
});
const puts = out.filter(r => r.documents.length).map(r => ({ write: true, request: { operation: 'put', workflowId: $workflow.id, ref: String(r.key), documents: r.documents } }));
return [{ json: { folders: out.map(({ documents, ...r }) => ({ ...r, documents: documents.length })), puts } }];
