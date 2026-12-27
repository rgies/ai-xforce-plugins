// Der Lesestand rückt erst weiter, wenn der Index gespeichert hat: Fällt etwas aus, kommt derselbe Stapel noch einmal.
const now = new Date().toISOString(), folders = $('Prepare Documents').first().json.folders, answers = $('Store Mails').isExecuted ? $('Store Mails').all().map(x => x.json) : [], stored = new Map(answers.filter(a => a?.ref !== undefined && a.usage).map(a => [String(a.ref), a]));
const trouble = answers.map(a => a?.error).filter(Boolean).map(e => line(typeof e === 'string' ? e : e.message ?? '', 160))[0] ?? '', boxes = new Map(active(rows('Read Mailboxes Again')).map(b => [Number(b.id), b])), changed = new Map();
const words = e => /unrecognized node type|n8n-nodes-imap\.imap/i.test(e) ? 'In n8n fehlt das freie Zusatzpaket „n8n-nodes-imap“' : e;
let created = 0, more = false;
for (const f of folders) {
  const box = boxes.get(f.box); if (!box) continue;
  if (!changed.has(f.box)) changed.set(f.box, { state: parse(box.folderState, {}), newest: String(box.lastMailAt || '') });
  const t = changed.get(f.box), put = stored.get(String(f.key)), error = f.error ? words(f.error) : f.documents && !put ? (/Obergrenze/.test(trouble) ? 'Das Gedächtnis ist voll. Kürzer aufbewahren oder ein Postfach entfernen' : 'Speichern fehlgeschlagen' + (trouble ? ': ' + trouble : '')) : '';
  t.state[f.folder] = error ? { ...f.state, at: now, tries: Number(f.state.tries ?? 0) + 1, error: error.slice(0, 160) } : { ...f.state, uid: f.uid, done: !f.more, at: now, tries: 0, error: '', count: Number(f.state.count ?? 0) + f.read };
  if (!error) { created += Number(put?.created ?? 0); more ||= f.more; if (f.newest > t.newest) t.newest = f.newest; }
}
const saves = [...changed].map(([id, t]) => { const own = foldersOf(boxes.get(id)), state = Object.fromEntries(Object.entries(t.state).filter(([f]) => own.includes(f))), bad = own.find(f => state[f]?.error);
  return { id, row: { folderState: JSON.stringify(state), status: bad ? 'failed' : 'ok', statusText: bad ? '„' + bad + '“: ' + state[bad].error : '', lastMailAt: t.newest, checkedAt: now } }; });
return [{ json: { saves, more, usage: { stored: created, ...spent([...stored.values()]) } } }];
