// LinkedIn-Mails aus dem verbundenen Postfach: Nur wer auf eigene Beiträge reagiert oder neu folgt, wird vorgemerkt. Alles andere bleibt ungelesen und ungespeichert.
const people = rows('Read People'), box = rows('Read Mailbox')[0], first = v => Array.isArray(v) ? String(v[0] ?? '') : String(v ?? ''), OWN = '(?:your|ihr(?:en|em)?|dein(?:en|em)?) (?:post|beitrag|article|artikel)', MORE = '(?:,| und| and)? ?(?:\\d+ (?:weitere|andere|others?|more)[^.]*?)?';
const NOTICE = [['comment', new RegExp('^(.{2,120}?) (?:commented on ' + OWN + '|hat (?:zu )?' + OWN + ' kommentiert)\\b', 'i')], ['like', new RegExp('^(.{2,120}?)' + MORE + ' (?:reacted to|liked|likes?|loves?|haben auf|hat auf|gefällt) ' + OWN, 'i')], ['follow', /^(.{2,120}?)(?: und \d+ weitere[^.]*?| and \d+ others?)? (?:folgt (?:Ihnen|dir)|folgen (?:Ihnen|dir)|(?:is now|started|are now) following you)\b/i]];
const out = [];
for (const { json: m } of $('Start').all()) {
  const h = m.metadata ?? {}, from = first(m.from), sender = (/<([^<>\s]+)>\s*$/.exec(from) ?? /(\S+@\S+)/.exec(from) ?? [])[1] ?? ''; if (!box || !/@(?:[a-z0-9-]+\.)*linkedin\.com$/i.test(sender) || /\bdmarc=fail\b/i.test(first(h['authentication-results']))) continue;
  const title = line(first(m.subject).replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' '), 200), [kind, hit] = NOTICE.map(([k, r]) => [k, title.match(r)]).find(([, x]) => x) ?? []; if (!hit) continue;
  const sent = new Date(first(m.date)), at = Number.isFinite(sent.getTime()) ? Math.min(sent.getTime(), Date.now()) : Date.now(); if (at < Math.max(Date.parse(box.createdAt ?? '') - DAY_MS || 0, Date.now() - 29 * DAY_MS)) continue;
  // Adressen aus den Kennungen neu bilden: So landen keine Anmelde-Kennungen aus der E-Mail in der Tabelle.
  const name = line(hit[1].split(/,| und | and /)[0], 120), all = (first(m.textPlain) + '\n' + first(m.textHtml)).slice(0, 200000).replace(/%(3A|28|29|2C)/gi, (x, c) => String.fromCharCode(parseInt(c, 16)));
  const post = /urn:li:(activity|share|ugcPost):(\d{5,25})/.exec(all), comment = /urn:li:comment:\((?:urn:li:)?(activity|share|ugcPost):(\d{5,25}),(\d{5,25})\)/.exec(all), plain = first(m.textPlain);
  const link = comment ? 'https://www.linkedin.com/feed/update/urn:li:' + comment[1] + ':' + comment[2] + '?commentUrn=' + encodeURIComponent('urn:li:comment:(' + comment[1] + ':' + comment[2] + ',' + comment[3] + ')').replace(/\(/g, '%28').replace(/\)/g, '%29') : post ? 'https://www.linkedin.com/feed/update/' + post[0] + '/' : '';
  // Mehrere Kommentare derselben Person unter einem Beitrag zählen einzeln.
  const p = { kind, slug: '', name, post: comment && kind === 'comment' ? comment[3] : post?.[2] ?? '', eventAt: new Date(at).toISOString() }; if (knownIn([...people, ...out], p)) continue;
  out.push(personRow({ ...p, key: [kind, norm(name), p.post || p.eventAt.slice(0, 7)].join('|'), status: 'new', link, text: kind === 'comment' ? block((plain.match(/[„“"]([\s\S]{1,3000}?)[“”"][ \t]*(?:\n|$)/) ?? [])[1], 1500) : '' }));
}
return out.map(row => ({ json: { id: -1, row } }));
