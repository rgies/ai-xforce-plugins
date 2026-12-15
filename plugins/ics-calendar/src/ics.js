// ICS-Auswertung ohne Bibliotheken (n8n-Code-Knoten): Termine eines Zeitraums inklusive Serien (RRULE), Ausnahmen (EXDATE),
// geänderter Einzeltermine (RECURRENCE-ID) und Zeitzonen (TZID, auch gängige Windows-Namen). Wird in die Code-Knoten eingebettet.
const ICS_WIN = { 'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris',
  'Central European Standard Time': 'Europe/Warsaw', 'GMT Standard Time': 'Europe/London', 'E. Europe Standard Time': 'Europe/Bucharest', 'FLE Standard Time': 'Europe/Helsinki',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
  'UTC': 'UTC', 'Coordinated Universal Time': 'UTC' };
const icsTz = tz => { if (!tz) return null; const z = ICS_WIN[tz] ?? tz; try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return z; } catch { return null; } };
const icsOffset = (tz, ms) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms) / 60000;
};
const icsZoned = (y, mo, d, h, mi, s, tz) => {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s); let t = guess - icsOffset(tz, guess) * 60000;
  const off2 = icsOffset(tz, t); return guess - off2 * 60000;
};
const icsFormat = (ms, tz) => {
  const off = icsOffset(tz, ms), d = new Date(ms + off * 60000), pad = n => String(Math.abs(n)).padStart(2, '0');
  return d.toISOString().slice(0, 19) + (off >= 0 ? '+' : '-') + pad(Math.trunc(off / 60)) + ':' + pad(off % 60);
};
const icsUnescape = v => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
function icsParse(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = []; let cur = null, nested = 0, calTz = null;
  for (const raw of lines) {
    const up = raw.toUpperCase();
    if (up === 'BEGIN:VEVENT') { cur = { exdates: [] }; nested = 0; continue; }
    if (up === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (cur && up.startsWith('BEGIN:')) { nested++; continue; }
    if (cur && up.startsWith('END:')) { nested--; continue; }
    const i = raw.indexOf(':'); if (i < 0) continue;
    const [name, ...ps] = raw.slice(0, i).split(';'), value = raw.slice(i + 1), N = name.toUpperCase();
    if (!cur) { if (N === 'X-WR-TIMEZONE') calTz = value.trim(); continue; }
    if (nested > 0) continue; // VALARM u. Ä.
    const params = Object.fromEntries(ps.map(p => { const j = p.indexOf('='); return [p.slice(0, j).toUpperCase(), p.slice(j + 1).replace(/^"|"$/g, '')]; }));
    if (N === 'DTSTART' || N === 'DTEND' || N === 'RECURRENCE-ID') cur[N] = { value: value.trim(), params };
    else if (N === 'EXDATE') for (const v of value.split(',')) cur.exdates.push({ value: v.trim(), params });
    else if (['SUMMARY', 'LOCATION', 'TRANSP', 'STATUS', 'RRULE', 'UID', 'DURATION'].includes(N)) cur[N] = icsUnescape(value);
  }
  return { events, calTz };
}
// Zeitpunkt: { ms, allDay, tz, y, mo, d, h, mi, s } (Wandzeit für Serien, damit Sommerzeit stimmt)
function icsTime(prop, defTz) {
  if (!prop) return null;
  const v = prop.value; let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) { const [y, mo, d] = m.slice(1).map(Number); return { allDay: true, tz: defTz, y, mo, d, h: 0, mi: 0, s: 0, ms: icsZoned(y, mo, d, 0, 0, 0, defTz) }; }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/); if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  if (m[7]) return { allDay: false, tz: 'UTC', y, mo, d, h, mi, s, ms: Date.UTC(y, mo - 1, d, h, mi, s) };
  const tz = icsTz(prop.params.TZID) ?? defTz;
  return { allDay: false, tz, y, mo, d, h, mi, s, ms: icsZoned(y, mo, d, h, mi, s, tz) };
}
const icsDuration = v => { const m = String(v ?? '').match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/); return m ? ((+m[1] || 0) * 7 * 86400 + (+m[2] || 0) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60 + (+m[5] || 0)) * 1000 : null; };
const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
// Startzeitpunkte einer Serie im Fenster [from, to) (Wandzeit der Serie, höchstens 2000 Schritte).
function icsOccurrences(st, rrule, from, to, span) {
  const r = Object.fromEntries(rrule.split(';').map(p => p.split('=')).map(([k, v]) => [k.toUpperCase(), v]));
  // Seltene Regeln wertet das Plugin nicht aus: dann nur das erste Vorkommen statt falscher Termine.
  if (['BYSETPOS', 'BYWEEKNO', 'BYYEARDAY', 'BYHOUR', 'BYMINUTE', 'BYSECOND'].some(k => k in r)) return [st.ms].filter(ms => ms + span > from && ms < to);
  const freq = r.FREQ, iv = Math.max(1, +r.INTERVAL || 1), count = r.COUNT ? +r.COUNT : Infinity;
  const until = r.UNTIL ? icsTime({ value: r.UNTIL, params: {} }, st.tz)?.ms ?? Infinity : Infinity;
  const byday = (r.BYDAY ?? '').split(',').filter(Boolean).map(x => { const m = x.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? { n: m[1] ? +m[1] : 0, wd: ICS_DAYS.indexOf(m[2]) } : null; }).filter(x => x && x.wd >= 0);
  const bymd = (r.BYMONTHDAY ?? '').split(',').filter(Boolean).map(Number), bymo = (r.BYMONTH ?? '').split(',').filter(Boolean).map(Number);
  const at = (y, mo, d) => st.allDay ? icsZoned(y, mo, d, 0, 0, 0, st.tz) : icsZoned(y, mo, d, st.h, st.mi, st.s, st.tz);
  const day = ms => { const x = new Date(ms); return [x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()]; };
  const base = Date.UTC(st.y, st.mo - 1, st.d), out = []; let n = 0;
  const take = ms => { if (ms < st.ms) return true; if (ms > until || n >= count) return false; n++; if (ms + span > from && ms < to) out.push(ms); return ms < to; };
  // Ohne COUNT direkt kurz vor das Fenster springen (lange Serien), mit COUNT von Beginn an zählen.
  const months = (Date.UTC(new Date(from).getUTCFullYear(), new Date(from).getUTCMonth()) - Date.UTC(st.y, st.mo - 1)) / (30.44 * 864e5);
  const period = { DAILY: iv * 864e5, WEEKLY: iv * 7 * 864e5 }[freq];
  const k0 = count !== Infinity ? 0 : Math.max(0, period ? Math.floor((from - span - base) / period) - 1 : Math.floor(months / (freq === 'YEARLY' ? 12 * iv : iv)) - 1);
  for (let k = k0; k < k0 + 2000; k++) {
    let cands = [];
    if (freq === 'DAILY') cands = [base + k * iv * 864e5];
    else if (freq === 'WEEKLY') {
      const wk = base - ((new Date(base).getUTCDay() + 6) % 7) * 864e5 + k * iv * 7 * 864e5; // Montag der Woche
      const days = byday.length ? byday.map(b => b.wd) : [new Date(base).getUTCDay()];
      cands = days.map(wd => wk + ((wd + 6) % 7) * 864e5).sort((a, b) => a - b);
    } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
      const months = freq === 'MONTHLY' ? [st.mo - 1 + k * iv] : (bymo.length ? bymo : [st.mo]).map(m => k * iv * 12 + m - 1);
      for (const mm of months) {
        const y = st.y + Math.floor(mm / 12), mo = ((mm % 12) + 12) % 12 + 1, last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
        if (byday.length) for (const b of byday) {
          const all = []; for (let d = 1; d <= last; d++) if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() === b.wd) all.push(d);
          const pick = b.n > 0 ? [all[b.n - 1]] : b.n < 0 ? [all[all.length + b.n]] : all;
          for (const d of pick) if (d) cands.push(Date.UTC(y, mo - 1, d));
        } else for (const d0 of (bymd.length ? bymd : [st.d])) { const d = d0 < 0 ? last + d0 + 1 : d0; if (d >= 1 && d <= last) cands.push(Date.UTC(y, mo - 1, d)); }
      }
      cands.sort((a, b) => a - b);
    } else return [st.ms].filter(ms => ms + span > from && ms < to);
    for (const c of cands) { const [y, mo, d] = day(c); if (!take(at(y, mo, d))) return out; }
  }
  return out;
}
// Termine im Fenster: [{ start, end, title, location, allDay, free }], sortiert, höchstens `max`.
function icsEvents(text, fromIso, toIso, defaultTz, max = 250) {
  const { events, calTz } = icsParse(text);
  const tz = icsTz(calTz) ?? icsTz(defaultTz) ?? 'Europe/Berlin', from = Date.parse(fromIso), to = Date.parse(toIso);
  const overrides = new Map(), out = [];
  for (const e of events) if (e['RECURRENCE-ID'] && e.UID) { const r = icsTime(e['RECURRENCE-ID'], tz); if (r) overrides.set(e.UID + '|' + r.ms, e); }
  const push = (e, startMs, st, span) => {
    if (String(e.STATUS ?? '').toUpperCase() === 'CANCELLED') return;
    const end = startMs + span;
    if (!(startMs < to && end > from)) return;
    const fmt = ms => st.allDay ? new Date(ms + icsOffset(st.tz, ms) * 60000).toISOString().slice(0, 10) : icsFormat(ms, tz);
    out.push({ start: fmt(startMs), end: fmt(end), title: e.SUMMARY || '(ohne Titel)', location: e.LOCATION || '', allDay: st.allDay, free: String(e.TRANSP ?? '').toUpperCase() === 'TRANSPARENT', _ms: startMs });
  };
  for (const e of events) {
    if (e['RECURRENCE-ID']) continue;
    const st = icsTime(e.DTSTART, tz); if (!st) continue;
    const en = icsTime(e.DTEND, tz), dur = icsDuration(e.DURATION);
    const span = en ? Math.max(0, en.ms - st.ms) : dur ?? (st.allDay ? 864e5 : 0);
    if (!e.RRULE) { push(e, st.ms, st, span); continue; }
    const ex = new Set(e.exdates.map(x => icsTime(x, st.tz)?.ms).filter(Number.isFinite));
    for (const ms of icsOccurrences(st, e.RRULE, from, to, span)) {
      if (ex.has(ms)) continue;
      const o = e.UID && overrides.get(e.UID + '|' + ms);
      if (o) { const os = icsTime(o.DTSTART, tz), oe = icsTime(o.DTEND, tz); if (os) push(o, os.ms, os, oe ? Math.max(0, oe.ms - os.ms) : span); }
      else push(e, ms, st, span);
    }
  }
  // Verschobene Einzeltermine, deren Original außerhalb des Fensters liegt.
  for (const [key, o] of overrides) {
    const os = icsTime(o.DTSTART, tz), oe = icsTime(o.DTEND, tz); if (!os) continue;
    if (out.some(x => x._ms === os.ms && x.title === (o.SUMMARY || '(ohne Titel)'))) continue;
    const orig = Number(key.split('|')[1]); if (orig < to && orig >= from) continue;
    push(o, os.ms, os, oe ? Math.max(0, oe.ms - os.ms) : 0);
  }
  out.sort((a, b) => a._ms - b._ms);
  return { tz, events: out.slice(0, max).map(({ _ms, ...x }) => x), truncated: out.length > max, count: events.length };
}
