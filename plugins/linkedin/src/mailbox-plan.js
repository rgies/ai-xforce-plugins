// Das Postfach für LinkedIn-Mails: save (anlegen oder ändern), check (Anmeldung prüfen, Lese-Workflow sicherstellen), remove. Das Passwort liegt nur im n8n-Zugang.
const j = $('Start').first().json, api = $('Configuration').first().json.n8nApiBaseUrl.replace(/\/$/, ''), box = rows('Read Mailbox')[0], ID = /^[A-Za-z0-9]{1,64}$/;
const fail = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }], url = (kind, id) => api + '/' + kind + '/' + (ID.test(id ?? '') ? id : 'none');
if (j.action === 'check' || j.action === 'remove') return box ? [{ json: { route: j.action, box, created: false, credentialUrl: url('credentials', box.credentialId), workflowUrl: url('workflows', box.workflowId) } }] : fail(404, 'Es ist kein Postfach verbunden.');
if (j.action !== 'save') return fail(400, 'Ungültige Aktion.');
const v = j.values && typeof j.values === 'object' ? j.values : {}, address = line(v.address, 200).toLowerCase(), host = line(v.host, 253).toLowerCase(), port = Number(line(v.port, 5) || 993), login = line(v.login, 254) || address, password = typeof v.password === 'string' ? v.password : '';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return fail(400, 'E-Mail-Adresse ungültig.');
if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) return fail(400, 'IMAP-Server ungültig: nur der Name, z. B. imap.example.org.');
if (!Number.isInteger(port) || port < 1 || port > 65535) return fail(400, 'Port ungültig (üblich: 993).');
if (password.length > 1024) return fail(400, 'Passwort zu lang.');
// Das gespeicherte Passwort geht nie an einen anderen Server oder Benutzer.
if (!password && (!box || String(box.host) !== host || Number(box.port) !== port || String(box.login) !== login)) return fail(400, box ? 'Für einen anderen Server oder Benutzernamen bitte auch das Passwort eingeben.' : 'Passwort fehlt.');
const reuse = ID.test(box?.credentialId ?? ''), data = { host, port, user: login, ...(password ? { password } : {}), secure: port === 993, allowUnauthorizedCerts: false };
return [{ json: { route: 'save', created: !reuse, box: { ...(box ?? { id: -1, credentialId: '', workflowId: '', status: '' }), address, host, port, login }, workflowUrl: url('workflows', box?.workflowId),
  method: reuse ? 'PATCH' : 'POST', url: api + '/credentials' + (reuse ? '/' + box.credentialId : ''), request: reuse ? { data, isPartialData: true } : { name: 'plugin linkedin · Postfach', type: 'imap', data } } }];
