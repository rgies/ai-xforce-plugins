// Eingang eines Postfachs: aussortieren, was nie Kundensache ist, und den Rest bis zum Abgleich vormerken. Ohne Sprachmodell. Ältere E-Mails (history) laufen durch dieselben Regeln.
const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);
const boxes = rows('Read Mailboxes'), contacts = rows('Read Contacts'), known = new Set(rows('Read Mails').map(m => m.messageId)), isOwn = ownership(boxes, rows('Read Personnel'));
const people = new Set(contacts.map(c => String(c.email ?? '').toLowerCase()).filter(Boolean));
const entity = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€' };
const code = n => { try { return String.fromCodePoint(n); } catch { return ' '; } };
const fromHtml = h => String(h ?? '').slice(0, 200000).replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (m, n) => code(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => code(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => entity[n] ?? ' ');
const tidy = t => t.slice(0, 200000).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
/** Nur das Neue: Zitierte Vorgänger stehen schon in ihren eigenen E-Mails. Weiterleitungen bleiben ganz. */
const fresh = (text, subject) => {
  if (/^\s*(wg|fwd?|weitergeleitet)\s*:/i.test(subject)) return text;
  const marks = [/^[ \t]*(?:Am|On)\b[^\n]{5,200}(?:\n[^\n]{0,120})?\b(?:schrieb|wrote)\b[^\n]{0,80}:[ \t]*$/m, /^[ \t]*-{2,}[ \t]*(?:Ursprüngliche Nachricht|Originalnachricht|Original Message)/im, /^[ \t]*\*?(?:Von|From):\*?[^\n]+\n[ \t]*\*?(?:Gesendet|Sent|Datum|Date|An|To):/m, /^[ \t]*>/m];
  const at = Math.min(...marks.map(r => { const i = text.search(r); return i < 0 ? Infinity : i; }));
  const head = Number.isFinite(at) ? text.slice(0, at).trim() : text;
  return head.length >= 3 ? head : text.slice(0, 1500);
};
const first = v => Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
// Verschobene ältere E-Mails meldet der Server als neu: Es zählt nur, was ab dem Tag der Verbindung geschrieben wurde. Vermerke bleiben 30 Tage, danach schützt das Alter vor Dubletten.
const DAY = 86400000, oldest = b => new Date(Math.max((Date.parse(b.createdAt ?? '') || 0) - DAY, Date.now() - 29 * DAY)).toISOString();
const out = [];
for (const { json: m } of $('Start').all()) {
  const box = boxes.find(b => Number(b.id) === Number(m.mailboxId)); if (!box) continue;
  const head = m.metadata ?? {}, h = k => first(head[k]).trim(), subject = line(first(m.subject), 200);
  const from = addresses(first(m.from))[0], all = [from, ...addresses(first(m.to)), ...addresses(first(m.cc))].filter(Boolean), sent = new Date(first(m.date)), now = Date.now();
  const at = new Date(Number.isFinite(sent.getTime()) ? Math.min(sent.getTime(), now) : now).toISOString();
  const messageId = line(h('message-id').replace(/[<>]/g, ''), 300) || 'uid-' + box.id + '-' + (m.attributes?.uid ?? at);
  if (known.has(messageId)) continue; known.add(messageId);
  const outside = [...new Map(all.filter(a => !isOwn(a.email)).map(a => [a.email, a])).values()].slice(0, 20), emails = outside.map(a => a.email);
  const bulk = /^(bulk|list|junk)$/i.test(h('precedence')) || h('list-unsubscribe') || h('list-id') || /^(no-?reply|do-?not-?reply|noreply.*|newsletter|mailer-daemon|postmaster|bounces?|notifications?)([+._-]|@)/i.test(from?.email ?? '');
  // Aus LinkedIn zählt nur, was Personen aus dem CRM betrifft; andere Namen werden nicht gespeichert.
  const plain = first(m.textPlain).trim() ? first(m.textPlain) : fromHtml(first(m.textHtml)), notice = linkedinNotice(from?.email, subject, tidy(plain), first(m.textPlain) + '\n' + first(m.textHtml)), hits = notice ? noticeContacts(contacts, notice) : [];
  const reason = !from ? 'ohne Absender'
    : !notice && ((h('auto-submitted') && !/^no\b/i.test(h('auto-submitted'))) || h('x-autoreply') || h('x-autorespond')) ? 'automatische Antwort'
    : /\bdmarc=fail\b/i.test(h('authentication-results')) ? 'Absender nicht vertrauenswürdig'
    : !outside.length ? 'intern'
    : m.history ? (at < m.floor || at > new Date(box.createdAt).toISOString() ? 'außerhalb des Zeitraums' : notice || /@linkedin\.com$/i.test(from.email) ? 'LinkedIn' : bulk && !people.has(from.email) ? 'Newsletter' : box.unknown === 'ignore' && !contactsFor(contacts, emails).length ? 'unbekannter Kontakt' : '')
    : at < oldest(box) ? 'alte E-Mail'
    : notice ? (hits.length ? '' : 'LinkedIn: niemand aus dem CRM')
    : bulk && !people.has(from.email) ? 'Newsletter oder automatische Nachricht'
    : box.unknown === 'ignore' && !contactsFor(contacts, emails).length ? 'unbekannter Kontakt' : '';
  const base = { mailboxId: Number(box.id), messageId, receivedAt: at, attempts: 0 };
  // Aus älteren E-Mails bleibt von Aussortiertem gar nichts: Der Lesestand verhindert, dass sie wiederkommen.
  if (reason && m.history) continue;
  // Aussortiertes nur zählen: weder Absender noch Betreff noch Text speichern.
  if (reason) { out.push({ json: { ...base, sender: '', senderName: '', participants: '[]', direction: '', subject: '', text: '', status: 'ignored', result: reason } }); continue; }
  if (notice) { out.push({ json: { ...base, sender: 'linkedin', senderName: notice.name, participants: JSON.stringify([{ url: notice.url, profile: notice.profile }]), direction: 'in', subject: notice.type, text: notice.text, status: 'pending', result: '' } }); continue; }
  const text = block(fresh(tidy(plain), subject), m.history ? 1500 : 3000);
  out.push({ json: { ...base, sender: from.email, senderName: from.name, participants: JSON.stringify(outside), direction: isOwn(from.email) ? 'out' : 'in', subject, text, status: m.history ? 'history' : 'pending', result: '' } });
}
return out.map(({ json }) => ({ json: { id: -1, row: json } }));
