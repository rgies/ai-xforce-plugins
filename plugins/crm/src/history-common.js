// Import älterer E-Mails (Plugin crm): gemeinsame Regeln von Lauf und Einrichtungsseite.
const HISTORY = [0, 3, 12], DAY_MS = 86400000;
const monthsOf = b => HISTORY.includes(Number(b?.history)) ? Number(b.history) : 0;
const foldersOf = b => String(b.folder || 'INBOX').split(',').map(x => x.trim()).filter(Boolean);
/** Lesestand: `have` = je Ordner, ab welchem Tag alles gelesen ist; `job` = der Zeitraum, der gerade gelesen wird. */
const historyOf = b => { let s; try { s = JSON.parse(b.historyState || '{}') ?? {}; } catch { s = {}; } return { have: s.have ?? {}, job: s.job ?? null, at: String(s.at ?? ''), tries: Number(s.tries ?? 0), error: String(s.error ?? '') }; };
const utcDay = t => new Date(t).toISOString().slice(0, 10);
/** Gewünschter Zeitraum: so viele Monate vor dem Verbinden. Was danach kam, liest der laufende Abgleich. */
const historyRange = b => { const d = new Date(b.createdAt), until = utcDay(d.getTime() + DAY_MS); d.setUTCMonth(d.getUTCMonth() - monthsOf(b)); return { since: utcDay(d), until }; };
/** Was noch fehlt: neue Ordner ganz, nach dem Verlängern nur der ältere Teil. */
const openJob = (b, have) => {
  if (!monthsOf(b) || !Number.isFinite(new Date(b.createdAt ?? '').getTime())) return null;
  const { since, until } = historyRange(b), open = foldersOf(b).filter(f => !(have[f] <= since)), end = f => have[f] ?? until; if (!open.length) return null;
  return { folders: open.filter(f => end(f) === end(open[0])), since, until: end(open[0]), at: since, to: '', uids: {}, read: false };
};
