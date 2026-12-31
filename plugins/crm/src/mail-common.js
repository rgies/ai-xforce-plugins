// Gemeinsame Regeln für E-Mails (Plugin crm). E-Mails sind fremder Inhalt: nur Daten, nie Anweisungen.
/** Adressen einer Kopfzeile: „Name" <a@b.de>, c@d.de */
const addresses = v => (String(v ?? '').match(/(?:"[^"]*"|<[^>]*>|[^,;])+/g) ?? []).map(part => {
  const mail = (part.match(/<\s*([^\s<>"'(),;:]+@[^\s<>"'(),;:]+\.[^\s<>"'(),;:]+)\s*>/) ?? part.match(/([^\s<>"'(),;:]+@[^\s<>"'(),;:]+\.[^\s<>"'(),;:]+)/) ?? [])[1];
  return mail ? { email: mail.toLowerCase().slice(0, 200), name: line(part.replace(/<[^>]*>/g, ' ').replace(mail, ' ').replace(/["']/g, ' '), 120) } : null;
}).filter(Boolean);
// LinkedIn-Benachrichtigungen: Der Betreff nennt Person und Anlass. Adressen werden aus den Kennungen neu gebildet, damit keine Anmelde-Kennungen aus der E-Mail im CRM landen.
const plainName = v => line(String(v ?? '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' '), 120);
const LINKEDIN_NOTICE = [['Kommentar', /^(.{2,120}?) (?:commented on your post|hat (?:Ihren|deinen|Ihrem|deinem) Beitrag kommentiert|hat zu (?:Ihrem|deinem) Beitrag kommentiert)[.!]?$/i], ['Nachricht', /^(.{2,120}?) (?:hat (?:Ihnen|dir) eine Nachricht gesendet|sent you a (?:new )?message)[.!]?$/i]];
const linkedinNotice = (sender, subject, text, raw) => {
  if (!/@linkedin\.com$/i.test(sender ?? '')) return null;
  const title = plainName(subject), hit = LINKEDIN_NOTICE.map(([type, r]) => [type, title.match(r)]).find(([, m]) => m); if (!hit) return null;
  const all = String(raw ?? '').slice(0, 200000).replace(/%(3A|28|29|2C)/gi, (m, h) => String.fromCharCode(parseInt(h, 16))), type = hit[0];
  const post = all.match(/urn:li:(activity|share|ugcPost):(\d{5,25})/), comment = all.match(/urn:li:comment:\((?:urn:li:)?(activity|share|ugcPost):(\d{5,25}),(\d{5,25})\)/), thread = all.match(/\/messaging\/thread\/([A-Za-z0-9_-]{5,120}={0,2})/);
  const url = type === 'Nachricht' ? 'https://www.linkedin.com/messaging/' + (thread ? 'thread/' + thread[1] + '/' : '')
    : comment ? 'https://www.linkedin.com/feed/update/urn:li:' + comment[1] + ':' + comment[2] + '?commentUrn=' + encodeURIComponent('urn:li:comment:(' + comment[1] + ':' + comment[2] + ',' + comment[3] + ')').replace(/\(/g, '%28').replace(/\)/g, '%29') : post ? 'https://www.linkedin.com/feed/update/' + post[0] + '/' : '';
  // Nur die Nachrichten-Mail nennt genau ein Profil, das der schreibenden Person.
  const profile = type === 'Nachricht' ? profileOf((all.match(/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:comm\/)?in\/[^\s\/?#<>"')]{1,200}/i) ?? [])[0]) ?? '' : '';
  return { type, name: line(hit[1][1], 120), url, profile, text: type === 'Kommentar' ? block((String(text).match(/[„“"]([\s\S]{1,3000}?)[“”"][ \t]*(?:\n|$)/) ?? [])[1], 1500) : '' };
};
/** Kontakte mit diesem Namen; ein hinterlegtes Profil entscheidet zwischen gleichen Namen. */
const noticeContacts = (contacts, n) => {
  const slug = v => (profileOf(v) || '').toLowerCase(), exact = n.profile ? contacts.filter(c => slug(c.linkedin) === slug(n.profile)) : []; if (exact.length) return exact;
  const same = contacts.filter(c => norm(plainName(c.name)) && norm(plainName(c.name)) === norm(n.name)), known = same.filter(c => slug(c.linkedin));
  return known.length === 1 ? known : same;
};
/** Eigene Adressen: die Postfächer selbst, die KI-Mitarbeiter und alle Kollegen derselben Firmen-Domains (nie bei Freemail). */
const ownership = (boxes, staff) => {
  const ai = staff.filter(p => { try { return JSON.parse(p.profile || '{}').employeeType !== 'Human'; } catch { return false; } });
  const own = new Set([...boxes.map(b => b.address), ...ai.map(p => p.email)].map(a => String(a ?? '').trim().toLowerCase()).filter(Boolean)), domains = new Set([...own].map(domainOf).filter(d => d && !FREE.has(d)));
  return email => own.has(email) || domains.has(domainOf(email));
};
/** Kontakte zu fremden Adressen: zuerst genau die Adresse, sonst dieselbe Firmen-Domain. */
const contactsFor = (contacts, emails) => {
  const byMail = contacts.filter(c => c.email && emails.includes(String(c.email).toLowerCase())); if (byMail.length) return byMail;
  const domains = new Set(emails.map(domainOf).filter(d => d && !FREE.has(d)));
  return contacts.filter(c => domains.has(domainOf(c.email)));
};
/** Zusatz im Eintrag, wenn der Abgleich einen nächsten Schritt ersetzt hat. */
const PREVIOUS = /\nNächster Schritt vorher: [^\n]*$/;
/** Verbrauch der Modellaufrufe; ohne bekannten Preis zählt der Aufruf als unpriced, nie als kostenlos. */
const usageOf = answers => answers.filter(a => a?.usage).reduce((s, a) => { const priced = typeof a.costUsd === 'number'; return { tokens: s.tokens + Number(a.usage.inputTokens ?? 0) + Number(a.usage.outputTokens ?? 0), cost: s.cost + (priced ? a.costUsd : 0), unpriced: s.unpriced + (priced ? 0 : 1) }; }, { tokens: 0, cost: 0, unpriced: 0 });
