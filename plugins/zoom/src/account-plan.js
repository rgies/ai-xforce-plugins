// Was wird geprüft: Konto und Lizenz, Teilnehmergrenze, und ob die App Meetings lesen darf. Vor der Einrichtung nichts.
const s = settingsOf(rows('Read Settings')), get = (kind, path) => ({ json: { write: true, kind, url: API + path } });
return s.status ? [get('user', '/users/me'), get('settings', '/users/me/settings'), get('meetings', '/users/me/meetings?type=upcoming&page_size=1')] : [{ json: { write: false } }];
