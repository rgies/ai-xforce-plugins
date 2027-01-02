// Die Ordnerliste ist zugleich die Anmeldeprobe. Neues Postfach mit falschen Zugangsdaten: nichts zurücklassen. Bestehendes: Störung anzeigen.
const p = $('Plan').first().json, all = $input.all().map(x => x.json), names = all.map(x => x?.path).filter(x => typeof x === 'string');
const raw = all.map(x => x?.error).find(Boolean), detail = line(typeof raw === 'string' ? raw : raw?.message ?? '', 160).replace(/[.\s]+$/, ''), missing = /unrecognized node type|n8n-nodes-imap\.imap/i.test(detail);
const found = [...new Set(names.filter(x => x.trim() === x && x && x.length <= 120 && !/^=|[,;\u0000-\u001f\u007f]/.test(x)).map(x => /^inbox$/i.test(x) ? 'INBOX' : x))].slice(0, 190), ok = names.length > 0;
const statusText = ok ? '' : missing ? 'In n8n fehlt das freie Zusatzpaket „n8n-nodes-imap“ (Einstellungen → Plugins → Mail Brain → Reparieren)' : 'Anmeldung fehlgeschlagen' + (detail ? ': ' + detail : '');
// Neu verbunden ohne Auswahl: Posteingang und, wenn am Namen erkennbar, Gesendetes; mit den Antworten kennt die Suche beide Seiten.
const sent = found.filter(x => /^(sent([ -]?(messages|items|mail|objects))?|gesendet|gesendete (objekte|elemente|nachrichten|e-?mails))$/i.test(x.split(/[\/.]/).at(-1))).slice(0, 3);
const b = p.box, folder = b.folder || ['INBOX', ...sent].join(', '), now = new Date().toISOString();
// Lesestand behalten, Fehler zurücksetzen: Nach dem Speichern wird sofort wieder gelesen.
const state = Object.fromEntries(Object.entries(parse(b.folderState, {})).filter(([f]) => foldersOf({ folder }).includes(f)).map(([f, s]) => [f, { ...s, ...(ok ? { error: '', tries: 0, at: '' } : {}) }]));
return [{ json: { ok, missing, write: ok || !p.created, undo: !ok && p.created, statusText, id: Number(b.id), row: { address: b.address, host: b.host, port: Number(b.port), login: b.login, folder, history: Number(b.history), bulk: b.bulk || 'skip', owner: b.owner || '', ownerName: b.ownerName || '', credentialId: $('Access').first().json.credentialId,
  status: ok ? 'ok' : 'failed', statusText, checkedAt: now, folderState: JSON.stringify(state), folders: found.length ? JSON.stringify(found) : b.folders || '' } } }];
