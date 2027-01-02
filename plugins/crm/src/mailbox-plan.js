// Ein Postfach verwalten: save (anlegen, mit mailboxId bearbeiten), check (Anmeldung prüfen, Lese-Workflow sicherstellen), remove. Passwörter liegen nur im n8n-Zugang.
const j = $('Start').first().json, base = $('Configuration').first().json.n8nApiBaseUrl.replace(/\/$/, ''), boxes = $('Read Mailboxes').all().map(x => x.json).filter(r => r && r.id !== undefined), ID = /^[A-Za-z0-9]{1,64}$/;
const fail = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }], text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
if (j.action === 'check' || j.action === 'remove') {
  const box = boxes.find(b => String(b.id) === String(j.mailboxId)); if (!box) return fail(404, 'Dieses Postfach gibt es nicht mehr.');
  const urls = { credentialUrl: base + '/credentials/' + (ID.test(box.credentialId) ? box.credentialId : 'none'), workflowUrl: base + '/workflows/' + (ID.test(box.workflowId) ? box.workflowId : 'none') };
  return [{ json: { route: j.action, box, created: false, ...urls } }];
}
if (j.action !== 'save') return fail(400, 'Ungültige Aktion.');
const edited = j.mailboxId === undefined ? null : boxes.find(b => String(b.id) === String(j.mailboxId)); if (edited === undefined) return fail(404, 'Dieses Postfach gibt es nicht mehr.');
const v = j.values && typeof j.values === 'object' ? j.values : {}, address = edited ? String(edited.address) : text(v.address, 200).toLowerCase(), host = text(v.host, 253).toLowerCase(), port = Number(text(v.port, 5) || 993), login = text(v.login, 254) || address, password = typeof v.password === 'string' ? v.password : '';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return fail(400, 'E-Mail-Adresse ungültig.');
if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) return fail(400, 'IMAP-Server ungültig: nur der Name, z. B. imap.example.org.');
if (!Number.isInteger(port) || port < 1 || port > 65535) return fail(400, 'Port ungültig (üblich: 993).');
// Ordner: angekreuzt (JSON-Liste) oder als Text mit Komma; ohne Angabe bleiben die bisherigen. INBOX heißt überall gleich, alle anderen Namen gibt der Anbieter vor.
const raw = v.folder === undefined ? null : String(v.folder), listed = raw?.startsWith('[') ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : null;
const folders = [...new Map((Array.isArray(listed) ? listed : (raw ?? '').split(/[,;\n]/)).map(x => text(x, 120)).filter(Boolean).map(x => /^inbox$/i.test(x) ? 'INBOX' : x).map(x => [x.toLowerCase(), x])).values()];
if (Array.isArray(listed) && !folders.length) return fail(400, 'Bitte mindestens einen Ordner ankreuzen.');
if (folders.length > 10) return fail(400, 'Höchstens 10 Ordner je Postfach.');
const twins = boxes.filter(b => String(b.address).toLowerCase() === address && String(b.host) === host && String(b.login) === login), old = edited ?? twins.find(b => b.folder === folders.join(', ')) ?? twins[0], folder = folders.length ? folders.join(', ') : raw === null ? old?.folder || '' : 'INBOX';
// Das gespeicherte Passwort geht nie an einen anderen Server oder Benutzer.
if (edited && !password && (String(edited.host) !== host || Number(edited.port) !== port || String(edited.login) !== login)) return fail(400, 'Für einen anderen Server oder Benutzernamen bitte auch das Passwort eingeben.');
if (!old && !password) return fail(400, 'Passwort fehlt.');
if (!old && boxes.length >= 20) return fail(409, 'Höchstens 20 Postfächer.');
if (password.length > 1024) return fail(400, 'Passwort zu lang.');
const row = { address, host, port, login, folder, unknown: v.unknown === 'ignore' ? 'ignore' : 'check', history: [0, 3, 12].includes(Number(v.history ?? NaN)) ? Number(v.history) : Number(old?.history ?? 0) }, data = { host, port, user: login, ...(password ? { password } : {}), secure: port === 993, allowUnauthorizedCerts: false };
const reuse = old && ID.test(old.credentialId);
return [{ json: { route: 'save', edited: !!edited, box: { ...(old ?? { id: -1, credentialId: '', workflowId: '', status: '', lastMailAt: '', folderState: '', folders: '' }), ...row }, created: !reuse, workflowUrl: base + '/workflows/' + (old && ID.test(old.workflowId) ? old.workflowId : 'none'),
  method: reuse ? 'PATCH' : 'POST', url: base + '/credentials' + (reuse ? '/' + old.credentialId : ''), request: reuse ? { data, isPartialData: true } : { name: 'plugin crm · Postfach ' + address, type: 'imap', data } } }];
