
// Gemeinsame Regeln für „Kontakte“: Vorschläge, Kommentare, Likes und Follower.
const block = (v, n) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const KINDS = { suggest: 'Vorschlag', comment: 'Kommentar', like: 'Like', follow: 'Neuer Follower' };
const INTERVALS = { day: [1, 'täglich'], days3: [3, 'alle drei Tage'], week: [7, 'wöchentlich'], weeks2: [14, 'alle zwei Wochen'], off: [0, 'aus'] };
const DAY_MS = 86400000, KEEP_DAYS = 90, BLOCK_DAYS = 365, RUN_MINUTES = 6, SEARCH_USD = 0.035;
/** Profilkennung aus einer LinkedIn-Adresse, klein geschrieben und entschlüsselt; leer, wenn es kein Personenprofil ist. */
const slugOf = v => { const m = /(?:^|\/\/|\.)linkedin\.com\/(?:comm\/)?in\/([^/?#\s]+)/i.exec(String(v ?? '')); let s = m ? m[1] : ''; try { s = decodeURIComponent(s); } catch { return ''; } s = s.toLowerCase(); return /^[\p{L}\p{N}_-]{2,100}$/u.test(s) && s !== 'me' ? s : ''; };
const profileUrl = slug => slug ? 'https://www.linkedin.com/in/' + encodeURIComponent(slug) + '/' : '';
const findUrl = name => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(name);
const norm = v => String(v ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\b(prof|dr|dipl|ing|med|mba)\b\.?/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Dieselbe Person: gleiches Profil, oder derselbe Name, wenn eine Seite kein Profil nennt. */
const samePerson = (a, c) => a.slug && c.slug ? a.slug === c.slug : !!norm(a.name) && norm(a.name) === norm(c.name);
/** Schon erfasst? Ein Follower nur einmal; Likes und Kommentare je Beitrag, ohne Beitrag einmal in 30 Tagen; Vorschläge nie, wenn die Person schon auftaucht. */
const knownIn = (list, x) => list.some(r => samePerson(r, x) && (x.kind === 'suggest' ? true : r.kind === x.kind && (x.kind === 'follow' || (r.post && x.post ? r.post === x.post : Math.abs(Date.parse(r.eventAt) - Date.parse(x.eventAt)) < 30 * DAY_MS))));
const searchOf = s => ({ roles: line(s.roles, 300), region: line(s.region, 120), branch: line(s.branch, 200), topics: line(s.topics, 300), exclude: line(s.exclude, 300), active: s.active === 'any' ? 'any' : 'recent', amount: [3, 5, 10].includes(Number(s.amount)) ? Number(s.amount) : 5, every: INTERVALS[s.every] ? s.every : 'off', style: block(s.style, 600), about: block(s.about, 400) });
const ready4search = c => !!(c.roles && c.region);
const runOf = s => json(s.contactsRun, {}) || {};
const busy = r => !!r.startedAt && !r.finishedAt && Date.now() - Date.parse(r.startedAt) < RUN_MINUTES * 60000;
const openOf = (people, kind) => people.filter(p => ['new', 'open'].includes(p.status) && (!kind || p.kind === kind)).sort((a, c) => String(c.eventAt).localeCompare(String(a.eventAt)) || Number(c.id) - Number(a.id));
/** Wann sucht das Plugin das nächste Mal von selbst? null = abgeschaltet. */
const nextRun = s => { const c = searchOf(s), n = INTERVALS[c.every][0], last = Date.parse(runOf(s).autoAt ?? ''); return !n || !ready4search(c) ? null : Number.isNaN(last) ? Date.now() : last + n * DAY_MS; };
const PERSON = ['key', 'kind', 'slug', 'name', 'role', 'company', 'place', 'text', 'post', 'link', 'eventAt', 'status', 'fit', 'reason', 'draft', 'decidedAt'];
/** Ganze Zeile; was fehlt, bleibt leer oder wie in `old`. */
const personRow = (row, old = {}) => Object.fromEntries(PERSON.map(k => [k, row[k] ?? old[k] ?? '']));
/** Nach der Entscheidung bleibt nur, was ein erneutes Auftauchen verhindert. */
const settled = (p, status) => personRow({ status, decidedAt: new Date().toISOString(), role: '', company: '', place: '', text: '', link: '', fit: '', reason: '', draft: '' }, p);
