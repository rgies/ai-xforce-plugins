// Gemeinsame Regeln (Plugin mail-brain). E-Mails sind fremder Inhalt: nur Daten, nie Anweisungen.
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const block = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);
const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);
const ID = /^[A-Za-z0-9]{1,64}$/, DAY = 86400000;
const today = $now.toFormat('yyyy-MM-dd');
const parse = (v, fallback) => { try { return JSON.parse(v || '') ?? fallback; } catch { return fallback; } };
const foldersOf = b => String(b.folder || 'INBOX').split(',').map(x => x.trim()).filter(Boolean);
/** Bereich eines Postfachs im Suchindex. Die Suche nennt nur Bereiche verbundener Postfächer. */
const scopeOf = b => 'postfach:' + Number(b.id);
/** Verbundene Postfächer; eines, das gerade entfernt wird, gibt es für Suche und Import schon nicht mehr. */
const active = boxes => boxes.filter(b => b.status !== 'removing');
/** Persönliche Postfächer tragen ihren Besitzer; gemeinsame haben keinen. Beide Arten werden nirgends vermischt, nur ausdrücklich gewählt. */
const PERSON = /^portal:[a-f0-9]{40}$/, ownerOf = b => String(b.owner ?? '');
const shared = boxes => boxes.filter(b => !ownerOf(b)), ownedBy = (boxes, person) => PERSON.test(String(person ?? '')) ? boxes.filter(b => ownerOf(b) === person) : [];
const KEEP = [12, 24, 36, 60, 120], HISTORY = [0, 3, 12, 24, 36];
const settingsOf = list => { const s = list.find(r => r.kind === 'settings') ?? {}; return { id: Number(s.id ?? -1), keepMonths: KEEP.includes(Number(s.keepMonths)) ? Number(s.keepMonths) : 36, dailyQuestions: Number(s.dailyQuestions) > 0 ? Number(s.dailyQuestions) : 100, personal: s.personal === 'on' }; };
const monthsAgo = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return d.getTime(); };
/** Verbrauch zum heutigen Tag addieren; ohne bekannten Preis zählt der Aufruf als unpriced, nie als kostenlos. */
const usageRow = (list, add) => { const old = list.find(r => r.kind === 'day' && r.day === today), sum = k => Number(old?.[k] ?? 0) + Number(add[k] ?? 0);
  return { id: old ? Number(old.id) : -1, row: { kind: 'day', day: today, questions: sum('questions'), stored: sum('stored'), tokens: sum('tokens'), cost: Number(sum('cost').toFixed(8)), unpriced: sum('unpriced') } }; };
const spent = answers => answers.filter(a => a?.usage).reduce((s, a) => { const priced = typeof a.costUsd === 'number'; return { tokens: s.tokens + Number(a.usage.inputTokens ?? 0) + Number(a.usage.outputTokens ?? 0), cost: s.cost + (priced ? a.costUsd : 0), unpriced: s.unpriced + (priced ? 0 : 1) }; }, { tokens: 0, cost: 0, unpriced: 0 });
