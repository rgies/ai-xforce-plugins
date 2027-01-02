// Zeile des Postfachs samt Ordnerliste zur Auswahl. Ohne das Zusatzpaket bleibt die bisherige Liste, neu gibt es dann keine.
const p = $('Plan').first().json, l = $('Login').first().json, b = p.box, now = new Date().toISOString(); let s; try { s = JSON.parse(b.folderState || '{}') ?? {}; } catch { s = {}; }
const found = [...new Set($input.all().map(x => x.json?.path).filter(x => typeof x === 'string' && x.trim() === x && x && x.length <= 120 && !/[,;\u0000-\u001f\u007f]/.test(x)).map(x => /^inbox$/i.test(x) ? 'INBOX' : x))].slice(0, 190);
// Neu verbunden ohne Auswahl: Posteingang und, wenn am Namen erkennbar, Gesendetes.
const sent = found.filter(x => /^(sent([ -]?(messages|items|mail|objects))?|gesendet|gesendete (objekte|elemente|nachrichten|e-?mails))$/i.test(x.split(/[\/.]/).at(-1))).slice(0, 3), folder = b.folder || ['INBOX', ...sent].join(', ');
// Je Ordner: seit wann er gelesen wird und wann zuletzt etwas kam.
const folderState = JSON.stringify(Object.fromEntries(folder.split(',').map(x => x.trim()).filter(Boolean).map(f => [f, s[f] ?? { since: now }])));
return [{ json: { id: Number(b.id), row: { address: b.address, host: b.host, port: Number(b.port), login: b.login, folder, unknown: b.unknown || 'check', history: Number(b.history ?? 0), credentialId: $('Access').first().json.credentialId, workflowId: b.workflowId || '', status: l.ok ? 'ok' : 'failed', statusText: l.statusText, checkedAt: now, folderState, folders: found.length ? JSON.stringify(found) : b.folders || '' } } }];
