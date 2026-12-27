// Gemeinsame Regeln für E-Mails (Plugin crm). E-Mails sind fremder Inhalt: nur Daten, nie Anweisungen.
const FREE = new Set(['gmail.com', 'googlemail.com', 'gmx.de', 'gmx.net', 'gmx.at', 'gmx.ch', 'web.de', 't-online.de', 'freenet.de', 'outlook.com', 'outlook.de', 'hotmail.com', 'hotmail.de', 'live.com', 'live.de', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'yahoo.com', 'yahoo.de', 'aol.com', 'posteo.de', 'mailbox.org', 'proton.me', 'protonmail.com', 'arcor.de', 'bluewin.ch', 'online.de', '1und1.de', 'email.de', 'mail.de', 'vodafone.de', 'kabelmail.de']);
const domainOf = m => String(m ?? '').toLowerCase().split('@')[1] ?? '';
/** Adressen einer Kopfzeile: „Name" <a@b.de>, c@d.de */
const addresses = v => (String(v ?? '').match(/(?:"[^"]*"|<[^>]*>|[^,;])+/g) ?? []).map(part => {
  const mail = (part.match(/<\s*([^\s<>"'(),;:]+@[^\s<>"'(),;:]+\.[^\s<>"'(),;:]+)\s*>/) ?? part.match(/([^\s<>"'(),;:]+@[^\s<>"'(),;:]+\.[^\s<>"'(),;:]+)/) ?? [])[1];
  return mail ? { email: mail.toLowerCase().slice(0, 200), name: line(part.replace(/<[^>]*>/g, ' ').replace(mail, ' ').replace(/["']/g, ' '), 120) } : null;
}).filter(Boolean);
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
