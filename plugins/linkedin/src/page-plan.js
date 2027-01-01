// Aktionen der Seiten. Das Portal hat Person und Stufe geprüft; hier gilt die Stufe bei jeder Schreibaktion noch einmal.
const b = $('Webhook').first().json.body ?? {}, v = b.values && typeof b.values === 'object' ? b.values : {}, s = settingsOf(rows('Read Settings')), posts = rows('Read Posts');
const say = (status, body) => [{ json: { route: 'respond', status, body: { version: 1, ...body } } }], err = (status, error) => say(status, { error });
if (b.action === 'describe') return [{ json: { route: 'describe' } }];
const val = k => typeof v[k] === 'string' ? v[k] : '';
if (b.page === undefined) {
  // Einrichtung: erreicht nur, wer im Portal Administrator ist.
  if (b.action === 'client-set') {
    const mode = val('mode') === 'community' ? 'community' : 'share', clientId = val('clientId').trim(), clientSecret = val('clientSecret').trim();
    if (!/^[A-Za-z0-9]{10,40}$/.test(clientId)) return err(400, 'Client ID ungültig: Sie steht in der LinkedIn-App unter „Auth“.');
    if (!/^[A-Za-z0-9_.=+/-]{10,120}$/.test(clientSecret)) return err(400, 'Client Secret ungültig: Es steht in der LinkedIn-App unter „Auth“.');
    // Client-Daten gehen nur in den n8n-Zugang dieses Plugins; Läufe dieser Seite werden nicht gespeichert.
    return [{ json: { route: 'client', url: '{{CONFIG:n8n API Base URL}}'.replace(/\/$/, '') + '/credentials/{{PLUGIN_CREDENTIAL:LinkedIn}}', request: { data: { ...OAUTH, clientId, clientSecret, scope: SCOPES[mode] } },
      id: s.id, row: { mode, status: 'open', statusText: '', connectedAt: '' } } }];
  }
  if (b.action === 'check') return [{ json: { route: 'check' } }];
  if (b.action === 'page-set') {
    const urn = val('org'), hit = json(s.pages, []).find(x => x.urn === urn); if (!hit && urn !== 'none') return err(400, 'Diese Unternehmensseite ist nicht verfügbar.');
    return [{ json: { route: 'settings', id: s.id, row: { orgUrn: hit?.urn ?? 'none', orgName: hit?.name ?? '' }, message: hit ? 'Beiträge können jetzt auch auf „' + hit.name + '“ erscheinen.' : 'Ohne Unternehmensseite.' } }];
  }
  if (b.action === 'bookmark-copied') return say(200, { message: 'Kopiert. Jetzt im Browser als Adresse eines neuen Lesezeichens einfügen.' });
  if (b.action === 'mailbox-save') return [{ json: { route: 'mailbox', call: { action: 'save', values: v } } }];
  if (b.action === 'mailbox-check') return [{ json: { route: 'mailbox', call: { action: 'check' } } }];
  if (b.action === 'mailbox-remove') return [{ json: { route: 'mailbox', call: { action: 'remove' } } }];
  return err(400, 'Ungültige Aktion.');
}
const level = { reader: 1, editor: 2, manager: 3 }[b.viewer?.level] ?? 0, who = line(b.viewer?.name, 120) || 'Unbekannt', deny = () => err(403, 'Dafür fehlt dir das Recht.');
const id = String(b.item ?? b.rowId ?? ''), p = posts.find(x => String(x.id) === id), st = p ? stateOf(p) : '', open = ['draft', 'scheduled', 'failed'].includes(st);
const FIELDS = ['text', 'target', 'authorUrn', 'authorName', 'media', 'mediaTitle', 'mediaUrn', 'status', 'scheduledAt', 'attemptAt', 'publishedAt', 'urn', 'createdBy', 'approvedBy', 'error'];
// Immer die ganze Zeile schreiben; was die Aktion nicht nennt, bleibt, wie es ist.
const save = (pid, row, message, more = {}) => [{ json: { route: 'save', id: pid, row: Object.fromEntries(FIELDS.map(k => [k, row[k] ?? (pid === -1 ? '' : p?.[k] ?? '')])), message, publish: false, ...more } }];
/** Was soll passieren: Entwurf, jetzt oder Termin? Veröffentlichen und Planen nur mit „Verwalten“. */
const when = () => {
  const w = val('when') || 'draft'; if (w === 'draft') return { row: { status: 'draft', scheduledAt: '', approvedBy: '' }, message: 'Als Entwurf gespeichert.' };
  if (level < 3) return { response: deny() };
  if (w === 'now') return { row: { status: 'draft', scheduledAt: '', approvedBy: who }, publish: true, message: '' };
  if (w !== 'plan') return { response: err(400, 'Ungültige Auswahl.') };
  const at = toIso(val('date'), val('time')); if (!at) return { response: err(400, 'Bitte Tag und Uhrzeit für den Termin angeben.') };
  if (Date.parse(at) < Date.now() + 60000) return { response: err(400, 'Der Termin liegt in der Vergangenheit.') };
  if (Date.parse(at) > Date.now() + 180 * 86400000) return { response: err(400, 'Der Termin liegt mehr als 180 Tage voraus.') };
  const left = daysLeft(s), ends = left !== null && Date.parse(at) > Date.now() + left * 86400000;
  return { row: { status: 'scheduled', scheduledAt: at, approvedBy: who }, message: 'Eingeplant für ' + german(at) + '.' + (ends ? ' Achtung: Bis dahin läuft die Anmeldung bei LinkedIn ab, vorher neu anmelden.' : '') };
};
const checkText = t => !t ? 'Der Text fehlt.' : t.length > TEXT_MAX ? 'Der Text hat ' + t.length + ' Zeichen, LinkedIn erlaubt ' + TEXT_MAX + '.' : '';
if (level < 2) return deny();
if (b.page === 'contacts') {
  const people = rows('Read People'), person = people.find(x => String(x.id) === id);
  if (b.action === 'contact-done' || b.action === 'contact-no') {
    if (!person || !['new', 'open'].includes(person.status)) return err(404, 'Diesen Eintrag gibt es nicht mehr.');
    return [{ json: { route: 'person', id: Number(person.id), row: settled(person, b.action === 'contact-no' ? 'no' : 'done'), message: b.action === 'contact-no' ? 'Ausgeblendet.' : 'Erledigt.' } }];
  }
  if (b.action === 'contacts-refresh') {
    if (busy(runOf(s))) return err(409, 'Die Aktualisierung läuft schon.');
    const c = searchOf(s), fresh = people.some(x => x.status === 'new'); if (!ready4search(c) && !fresh) return err(409, 'Bitte zuerst unter „Suche einstellen“ Funktionen und Region eintragen.');
    if (!fresh && openOf(people, 'suggest').length >= c.amount) return err(409, 'Es liegen noch ' + c.amount + ' Vorschläge offen. Entscheide erst einen davon, dann sucht das Plugin weiter.');
    return [{ json: { route: 'contacts', call: { manual: true }, message: 'Läuft. In etwa einer Minute sind die Ergebnisse da.' } }];
  }
  if (b.action === 'contacts-paste') {
    // Erste Zeile: Pfad der LinkedIn-Seite, danach je Person „Profilkennung|Text“. Alles Weitere prüft die Auswertung.
    const [head, ...rest] = val('data').split(/\r?\n/).map(x => x.trim()).filter(Boolean), lines = rest.map(x => { const at = x.indexOf('|'); return { slug: at > 0 ? slugOf('https://www.linkedin.com/in/' + x.slice(0, at)) : '', text: line(x.slice(at + 1), 200) }; }).filter(x => x.slug && x.text.length > 2).slice(0, 25);
    if (!/^(Dialog )?\/[^\s]*$/.test(head ?? '') || !lines.length) return err(400, 'Das sieht nicht nach dem Lesezeichen aus. Auf LinkedIn die Mitteilungen oder die Follower öffnen, das Lesezeichen anklicken und hier einfügen.');
    return [{ json: { route: 'contacts', call: { paste: { path: line(head, 200), lines } } } }];
  }
  if (b.action === 'contacts-settings') {
    if (level < 3) return deny();
    const c = searchOf(Object.fromEntries(['roles', 'region', 'branch', 'topics', 'exclude', 'active', 'amount', 'every', 'style', 'about'].map(k => [k, val(k)]))), old = searchOf(s);
    if (!ready4search(c)) return err(400, 'Bitte mindestens eine Funktion und eine Region angeben.');
    const first = !runOf(s).startedAt && c.every !== 'off', redo = !first && !busy(runOf(s)) && (old.about !== c.about || old.style !== c.style) && openOf(people).some(x => x.status === 'open');
    return [{ json: { route: 'search', id: s.id, row: c, call: first ? { manual: true } : redo ? { rewrite: true } : null, message: redo ? 'Gespeichert. Die offenen Textvorschläge werden neu geschrieben, das dauert etwa eine halbe Minute.' : first ? 'Gespeichert. Die erste Suche läuft, in etwa einer Minute sind die Vorschläge da.' : c.every === 'off' ? 'Gespeichert. Automatische Suche ist aus.' : 'Gespeichert.' } }];
  }
  return err(400, 'Ungültige Aktion.');
}
if (b.action === 'post-new') {
  const text = cleanText(val('text')), bad = checkText(text); if (bad) return err(400, bad);
  const target = val('target') === 'organization' ? 'organization' : 'person', a = authorOf(s, target); if (!a) return err(400, 'Dieses Ziel ist nicht verbunden.');
  const twin = posts.find(x => x.authorUrn === a.urn && same(x.text, text)); if (twin) return err(409, 'Diesen Text gibt es für ' + a.name + ' schon.');
  const w = when(); if (w.response) return w.response;
  return save(-1, { text, target, authorUrn: a.urn, authorName: a.name, media: '', mediaTitle: '', mediaUrn: '', createdBy: who, error: '', ...w.row }, w.message, { publish: w.publish === true });
}
if (b.action === 'post-track') {
  // Von Hand geschriebene Beiträge: Die Kennung steht im Link, wenn er „share“ oder „ugcPost“ enthält.
  const m = /(?:urn(?::|%3A)li(?::|%3A))?(share|ugcPost)(?::|%3A|-)(\d{15,25})/i.exec(val('link')); if (!m) return err(400, 'In diesem Link steht keine Beitragsnummer mit „share“ oder „ugcPost“. So findest du sie: am Beitrag „…“ → „Beitrag einbetten“, dort den Teil urn:li:share:… kopieren.');
  const urn = 'urn:li:' + (m[1].toLowerCase() === 'share' ? 'share' : 'ugcPost') + ':' + m[2]; if (posts.some(x => x.urn === urn)) return err(409, 'Dieser Beitrag wird schon verfolgt.');
  const target = val('target') === 'organization' ? 'organization' : 'person', a = authorOf(s, target); if (!a) return err(400, 'Dieses Ziel ist nicht verbunden.');
  const at = toIso(val('date'), '12:00'); if (!at || Date.parse(at) > Date.now() + 86400000) return err(400, 'Bitte angeben, wann der Beitrag erschienen ist.');
  return save(-1, { text: cleanText(val('text')).slice(0, 4000), target, authorUrn: a.urn, authorName: a.name, media: '', mediaTitle: '', mediaUrn: '', createdBy: who, error: '', status: 'published', scheduledAt: '', approvedBy: '', urn, publishedAt: at }, 'Der Beitrag wird jetzt verfolgt.', { stats: true });
}
if (!p) return err(404, 'Den Beitrag gibt es nicht mehr.');
if (b.action === 'post-edit') {
  if (!open) return err(409, 'Der Beitrag lässt sich nicht mehr ändern.');
  // Ein freigegebener Text darf sich nicht unbemerkt ändern: Ohne „Verwalten“ wird aus dem Termin wieder ein Entwurf.
  const text = cleanText(val('text')), bad = checkText(text); if (bad) return err(400, bad);
  const back = p.status === 'scheduled' && level < 3 && !same(text, p.text);
  return save(Number(p.id), { text, error: '', ...(p.status === 'failed' || back ? { status: 'draft', scheduledAt: '', approvedBy: '' } : p.status === 'scheduled' ? { approvedBy: who } : {}) }, back ? 'Gespeichert. Der Termin ist aufgehoben, weil der geänderte Text neu freigegeben werden muss.' : 'Gespeichert.');
}
if (b.action === 'post-release') { if (!open) return err(409, 'Der Beitrag ist schon veröffentlicht oder in Arbeit.'); const w = when(); return w.response ?? save(Number(p.id), { error: '', ...w.row }, w.message, { publish: w.publish === true }); }
if (b.action === 'post-settle') {
  if (level < 3) return deny(); if (st !== 'unclear') return err(409, 'Der Beitrag ist nicht mehr unklar.');
  if (val('result') !== 'online') return save(Number(p.id), { status: 'draft', scheduledAt: '', approvedBy: '', error: '' }, 'Zurück in den Entwürfen.');
  const m = /(share|ugcPost)(?::|%3A|-)(\d{15,25})/i.exec(val('link')); if (!m) return err(400, 'Bitte den Link zum Beitrag mit „share“ oder „ugcPost“ einfügen.');
  return save(Number(p.id), { status: 'published', urn: 'urn:li:' + (m[1].toLowerCase() === 'share' ? 'share' : 'ugcPost') + ':' + m[2], publishedAt: p.attemptAt || new Date().toISOString(), error: '' }, 'Als veröffentlicht vermerkt.');
}
if (b.action === 'post-stats') return st === 'published' ? [{ json: { route: 'stats', postId: Number(p.id) } }] : err(409, 'Kennzahlen gibt es nur für veröffentlichte Beiträge.');
if (b.action === 'post-remove') { if (level < 3) return deny(); if (st === 'publishing') return err(409, 'Der Beitrag wird gerade veröffentlicht.'); return [{ json: { route: 'remove', id: Number(p.id), message: st === 'published' ? 'Aus der Liste entfernt. Auf LinkedIn bleibt der Beitrag online.' : 'Gelöscht.' } }]; }
return err(400, 'Ungültige Aktion.');
