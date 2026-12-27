// Ein Postfach verwalten: save (verbinden, mit mailboxId bearbeiten), check (neu lesen), remove. Passwörter liegen nur im n8n-Zugang.
const j = $('Start').first().json, base = $('Configuration').first().json.n8nApiBaseUrl.replace(/\/$/, ''), all = rows('Read Mailboxes');
const fail = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }];
// owner: Besitzer eines persönlichen Postfachs, von der Seite aus der geprüften Anmeldung gesetzt. Jeder verwaltet nur seine eigenen; Administratoren dürfen fremde nur entfernen (anyOwner).
const owner = String(j.owner ?? ''); if (owner && !PERSON.test(owner)) return fail(400, 'Ungültige Person.');
const boxes = j.action === 'remove' && j.anyOwner === true ? all : owner ? ownedBy(all, owner) : shared(all);
if (j.action === 'check' || j.action === 'remove') {
  const box = boxes.find(b => String(b.id) === String(j.mailboxId)); if (!box) return fail(404, 'Dieses Postfach gibt es nicht mehr.');
  if (j.action === 'check' && box.status === 'removing') return fail(409, 'Dieses Postfach wird gerade entfernt. Bitte „Entfernen“ noch einmal wählen.');
  return [{ json: { route: j.action, box, created: false, credentialUrl: base + '/credentials/' + (ID.test(box.credentialId) ? box.credentialId : 'none') } }];
}
if (j.action !== 'save') return fail(400, 'Ungültige Aktion.');
const edited = j.mailboxId === undefined ? null : boxes.find(b => String(b.id) === String(j.mailboxId)); if (edited === undefined) return fail(404, 'Dieses Postfach gibt es nicht mehr.');
const v = j.values && typeof j.values === 'object' ? j.values : {}, address = edited ? String(edited.address) : line(v.address, 200).toLowerCase(), host = line(v.host, 253).toLowerCase(), port = Number(line(v.port, 5) || 993), login = line(v.login, 254) || address, password = typeof v.password === 'string' ? v.password : '';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return fail(400, 'E-Mail-Adresse ungültig.');
if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) return fail(400, 'IMAP-Server ungültig: nur der Name, z. B. imap.example.org.');
if (!Number.isInteger(port) || port < 1 || port > 65535) return fail(400, 'Port ungültig (üblich: 993).');
// Ordner: angekreuzt (JSON-Liste) oder als Text mit Komma; ohne Angabe bleiben die bisherigen. INBOX heißt überall gleich, alle anderen Namen gibt der Anbieter vor.
const raw = v.folder === undefined ? null : String(v.folder), listed = raw?.startsWith('[') ? parse(raw, null) : null;
const folders = [...new Map((Array.isArray(listed) ? listed : (raw ?? '').split(/[,;\n]/)).map(x => line(x, 120)).filter(Boolean).map(x => /^inbox$/i.test(x) ? 'INBOX' : x).map(x => [x.toLowerCase(), x])).values()];
if (Array.isArray(listed) && !folders.length) return fail(400, 'Bitte mindestens einen Ordner ankreuzen.');
if (folders.length > 10) return fail(400, 'Höchstens 10 Ordner je Postfach.');
// n8n liest Werte mit führendem = als Ausdruck.
if (folders.some(f => f.startsWith('='))) return fail(400, 'Ordnernamen dürfen nicht mit „=“ beginnen.');
const old = edited ?? boxes.find(b => String(b.address).toLowerCase() === address && String(b.host) === host && String(b.login) === login);
if (old?.status === 'removing') return fail(409, 'Dieses Postfach wird gerade entfernt. Bitte „Entfernen“ noch einmal wählen.');
const folder = folders.length ? folders.join(', ') : old?.folder || '';
// Das gespeicherte Passwort geht nie an einen anderen Server oder Benutzer.
if (edited && !password && (String(edited.host) !== host || Number(edited.port) !== port || String(edited.login) !== login)) return fail(400, 'Für einen anderen Server oder Benutzernamen bitte auch das Passwort eingeben.');
if (!old && !password) return fail(400, 'Passwort fehlt.');
const most = owner ? 3 : 20; if (!old && boxes.length >= most) return fail(409, 'Höchstens ' + most + ' Postfächer.');
if (password.length > 1024) return fail(400, 'Passwort zu lang.');
const history = HISTORY.includes(Number(v.history)) && v.history !== undefined ? Number(v.history) : Number(old?.history ?? 12);
const row = { address, host, port, login, folder, history, bulk: v.bulk === 'keep' ? 'keep' : 'skip', owner, ownerName: owner ? line(j.ownerName, 120) : '' }, data = { host, port, user: login, ...(password ? { password } : {}), secure: port === 993, allowUnauthorizedCerts: false };
const reuse = old && ID.test(old.credentialId);
return [{ json: { route: 'save', edited: !!edited, box: { ...(old ?? { id: -1, credentialId: '', status: '', folderState: '', folders: '' }), ...row }, created: !reuse,
  method: reuse ? 'PATCH' : 'POST', url: base + '/credentials' + (reuse ? '/' + old.credentialId : ''), request: reuse ? { data, isPartialData: true } : { name: 'plugin mail-brain · ' + (owner ? 'Persönliches Postfach ' : 'Postfach ') + address, type: 'imap', data } } }];
