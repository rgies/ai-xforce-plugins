// Gelesene E-Mails in die Form des Eingangs bringen, damit dort dieselben Regeln gelten, und den Lesestand fortschreiben.
const c = $('Configuration').first().json, plan = $('Plan History').all().map(x => x.json), { id, state } = plan[0], box = rows('Read Mailboxes Again').find(b => Number(b.id) === id), got = plan.map(() => ({ mails: [], error: '' }));
for (const item of $('List Mails').all()) {
  const at = Array.isArray(item.pairedItem) ? item.pairedItem[0] : item.pairedItem, g = got[typeof at === 'object' ? at?.item ?? 0 : at ?? 0]; if (!g) continue;
  if (item.json?.error) g.error = line(typeof item.json.error === 'string' ? item.json.error : item.json.error?.message ?? 'Unbekannter Fehler', 200); else if (Number(item.json?.uid)) g.mails.push(item.json);
}
const words = e => /unrecognized node type|n8n-nodes-imap\.imap/i.test(e) ? 'In n8n fehlt das freie Zusatzpaket „n8n-nodes-imap“' : e;
const people = l => (Array.isArray(l) ? l : []).filter(p => String(p?.address ?? '').includes('@')).map(p => '"' + line(p.name, 120).replace(/["<>]/g, ' ') + '" <' + line(p.address, 200) + '>').join(', ');
const head = v => { const x = Array.isArray(v) ? v[0] : v; return x === undefined || x === null ? '' : typeof x === 'string' ? x : JSON.stringify(x); };
const mails = [], uids = { ...state.job.uids }; let error = '';
plan.forEach((d, i) => {
  if (got[i].error) { error ||= '„' + d.folder + '“: ' + words(got[i].error); return; }
  // Mit „N:*“ kann der Server auch eine schon gelesene E-Mail liefern.
  const list = got[i].mails.filter(m => Number(m.uid) > d.uid).sort((a, b) => a.uid - b.uid); uids[d.folder] = list.length && got[i].mails.length >= c.batch ? Number(list.at(-1).uid) : -1;
  for (const m of list) { const e = m.envelope ?? {}, h = m.headers ?? {};
    mails.push({ history: true, floor: state.job.since + 'T00:00:00.000Z', mailboxId: id, from: people(e.from), to: people(e.to), cc: people(e.cc), subject: e.subject ?? '', date: e.date ?? '', textPlain: m.textContent ?? '', textHtml: m.htmlContent ?? '', attributes: { uid: d.folder + '-' + m.uid },
      metadata: { 'message-id': e.messageId ?? '', ...Object.fromEntries(['precedence', 'list-unsubscribe', 'auto-submitted', 'x-autoreply', 'x-autorespond', 'authentication-results'].map(k => [k, head(h[k])])), 'list-id': head(h['list-id'] ?? h.list) } }); }
});
const job = { ...state.job, uids, read: state.job.folders.every(f => uids[f] === -1) };
// Ein inzwischen entferntes Postfach bekommt nichts mehr.
return [{ json: { mails: box ? mails : [], id, row: { historyState: JSON.stringify({ ...state, job, at: new Date().toISOString(), tries: error ? state.tries + 1 : 0, error: error.slice(0, 200) }) } } }];
