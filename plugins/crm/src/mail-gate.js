// Darf dieser Lauf jetzt? Takt, Tageslimit und Sperre. Ohne Postfach oder ohne Arbeit endet er hier, ohne Modellaufruf und ohne Protokollzeile.
const rows = n => $(n).all().map(x => x.json).filter(r => r && r.id !== undefined), cfg = $('Configuration').first().json, set = rows('Read Settings')[0] ?? {}, today = $now.toFormat('yyyy-MM-dd');
const mode = ['now', 'hour'].includes(set.mode) ? set.mode : 'night', daily = Number(set.dailyCalls) > 0 ? Number(set.dailyCalls) : cfg.dailyCalls, used = rows('Read Usage').filter(u => u.day === today).reduce((n, u) => n + Number(u.calls ?? 0), 0), left = Math.max(0, daily - used);
// night und manual prüfen auch die Postfächer; live = neue E-Mail, hour = stündlich (bei „sofort“ als Netz für Liegengebliebenes), more = Fortsetzung, import = ältere E-Mails.
const start = $('Start').isExecuted ? $('Start').first().json : {}, kind = $('Every Night').isExecuted ? 'night' : $('Every Hour').isExecuted ? 'hour' : start.import === true ? 'import' : start.live === true ? 'live' : start.more === true ? 'more' : 'manual', check = kind === 'night' || kind === 'manual';
const boxes = rows('Read Mailboxes').map(b => Number(b.id)), since = Date.now() - cfg.maxRunMinutes * 60000;
if (!boxes.length || rows('Read MailRuns').some(r => !r.finishedAt && Date.parse(r.startedAt) > since)) return [];
// Import älterer E-Mails: eigenes Kontingent statt Tageslimit, und Pause, solange nachts der Abgleich und die Auswertungen laufen.
if (kind === 'import') {
  const clock = Number($now.toFormat('HHmm')), done = rows('Read MailRuns').filter(r => r.kind === 'importday' && r.day === today).reduce((n, r) => n + Number(r.calls ?? 0), 0), room = cfg.importDailyCalls - done;
  return room > 0 && !(clock >= 130 && clock < 300) ? [{ json: { kind, mode, left: room, normal: left, check: false, boxes } }] : [];
}
if ((kind === 'hour' && mode === 'night') || (kind === 'live' && mode !== 'now') || (!check && (!left || !rows('Read Waiting').length))) return [];
return [{ json: { kind, mode, left, check, boxes } }];
