// Was ist zu tun? Neue Personen suchen (Websuche), neue Likes und Kommentare einschätzen (ein Modellaufruf) Übernommenes lesen oder offene Texte neu schreiben (rewrite). Ohne Arbeit kein Aufruf.
const q = $('Start Or Schedule').first().json, s = settingsOf(rows('Read Settings')), people = rows('Read People'), c = searchOf(s), run = runOf(s), now = new Date().toISOString();
const stop = reason => [{ json: { write: false, reason, searches: [] } }];
if (busy(run) && !q.paste) return stop('busy');
const fresh = openOf(people).filter(p => p.status === 'new' && p.kind !== 'suggest').slice(0, 20), redo = q.rewrite ? openOf(people).filter(p => p.status === 'open').slice(0, 20) : [], auto = !q.manual && !q.live && !q.paste && !q.rewrite;
if (auto || q.live) { if (c.every === 'off') return stop('off'); if (auto && !(nextRun(s) !== null && nextRun(s) <= Date.now() + 3600000)) return stop('not due'); }
// Aufgefüllt wird nur bis zur eingestellten Zahl: Liegen noch alle offen, kostet der Lauf keine Suche.
const missing = q.live || q.paste || q.rewrite || !ready4search(c) ? 0 : Math.max(0, c.amount - openOf(people, 'suggest').length);
const split = v => v.split(/[,;\n]/).map(x => x.trim()).filter(Boolean), roles = split(c.roles), topics = split(c.topics), turn = Number(run.turn ?? 0), pick = (l, n) => l.length ? l[n % l.length] : '';
// Je Suche zwei Funktionen und ein Thema, reihum: So liefert jeder Lauf andere Menschen.
const searches = Array.from({ length: !missing ? 0 : missing >= 4 ? 2 : 1 }, (_, i) => {
  const n = turn + i, who = [...new Set([pick(roles, n * 2), pick(roles, n * 2 + 1)])].join(' oder '), topic = pick(topics, n), skip = people.filter(p => p.slug).slice(-25).map(p => p.slug).join(', ');
  return { query: cut('Finde LinkedIn-Profile (linkedin.com/in/...) von Personen: Funktion ' + who + '; Region ' + c.region + (c.branch ? '; Branche oder Unternehmen: ' + c.branch : '') + (topic ? '; Thema ' + topic : '') + '.' + (c.exclude ? ' Nicht: ' + c.exclude + '.' : '') + (c.active === 'recent' ? ' Bevorzugt Personen mit sichtbaren Beiträgen aus den letzten Monaten.' : '')
    + ' Suche mit verschiedenen kurzen Suchbegriffen. Je Person eine Zeile: Name | Funktion | Firma | Ort | woran erkennbar aktiv oder thematisch passend, mit Datum | Profil-URL. Nur Profile, deren URL in den Suchtreffern steht.' + (skip ? ' Schon bekannt, bitte andere nennen: ' + skip : ''), 1990), topic: 'general', max_results: 20, include_domains: 'linkedin.com' };
});
if (!searches.length && !fresh.length && !q.paste && !redo.length) return stop(q.manual && ready4search(c) ? 'full' : 'nothing');
return [{ json: { write: true, searches, missing, fresh: fresh.map(p => Number(p.id)), paste: q.paste || null, rewrite: redo.map(p => Number(p.id)), id: s.id, auto, row: { contactsRun: JSON.stringify({ ...run, startedAt: now, finishedAt: '', ...(auto || q.manual ? { autoAt: now } : {}), turn: turn + searches.length }) } } }];
