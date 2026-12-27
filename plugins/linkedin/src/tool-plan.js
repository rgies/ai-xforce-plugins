// LinkedIn_Post_Publish: Aufrufer und Freigabe stehen nur in xforce (Autonomy Gate). Ohne Freigabe durch einen Menschen entsteht immer nur ein Entwurf.
const i = $('Start').first().json, x = i.xforce, s = settingsOf(rows('Read Settings')), posts = rows('Read Posts');
const out = result => [{ json: { route: 'respond', result } }], no = error => out({ ok: false, error });
if (!x || typeof x !== 'object' || x.version !== 1) return no('Kein gültiger Laufkontext.');
if (x.external) return no('Beiträge gibt es nur aus internen Aufträgen.');
const text = cleanText(i.text), channel = String(i.channel ?? '').trim().toLowerCase() || 'profil';
if (!text) return no('text fehlt.');
if (text.length > TEXT_MAX) return no('text hat ' + text.length + ' Zeichen, LinkedIn erlaubt ' + TEXT_MAX + '. Kürzen und erneut aufrufen.');
if (!['profil', 'unternehmensseite'].includes(channel)) return no('channel ungültig: profil oder unternehmensseite.');
const kind = channel === 'profil' ? 'person' : 'organization', author = authorOf(s, kind);
if (!author) return no(kind === 'person' ? 'LinkedIn ist noch nicht verbunden (Einstellungen → Plugins → LinkedIn).' : 'Es ist keine Unternehmensseite verbunden (Einstellungen → Plugins → LinkedIn).');
const asset = String(i.media ?? '').trim().replace(/^asset:/i, '').toLowerCase();
if (asset && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(asset)) return no('media muss eine Smart-File-Referenz asset:UUID aus diesem Auftrag sein.');
let scheduledAt = '', late = false;
if (String(i.publishAt ?? '').trim()) {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(String(i.publishAt).trim()), at = m && toIso(m[1], m[2]);
  if (!at) return no('publishAt ungültig: JJJJ-MM-TT HH:MM in Ortszeit.');
  if (Date.parse(at) > Date.now() + 180 * 86400000) return no('publishAt liegt mehr als 180 Tage voraus.');
  // Kam die Freigabe erst nach dem Termin, gilt sie noch eine Stunde; danach entscheidet ein Mensch neu.
  if (Date.parse(at) > Date.now()) scheduledAt = at; else late = Date.now() - Date.parse(at) > 3600000;
}
const approved = x.approved === true, twin = posts.find(p => p.authorUrn === author.urn && same(p.text, text) && ['draft', 'scheduled', 'publishing', 'published', 'unclear', 'failed'].includes(p.status));
if (twin && !(approved && twin.status === 'draft')) return out({ ok: false, post: Number(twin.id), status: stateOf(twin), ...(twin.urn ? { url: postUrl(twin) } : {}), error: 'Diesen Text gibt es für ' + author.name + ' schon (Beitrag ' + twin.id + '). Es wurde nichts angelegt.' });
const mode = !approved || late ? 'draft' : scheduledAt ? 'scheduled' : 'now';
return [{ json: { route: asset ? 'media' : 'save', mode, late, asset, mcpContextHeader: typeof i.mcpContextHeader === 'string' ? i.mcpContextHeader : '', author, kind, mediaTitle: line(i.mediaTitle, 100),
  id: twin ? Number(twin.id) : -1, row: { text, target: kind, authorUrn: author.urn, authorName: author.name, status: mode === 'scheduled' ? 'scheduled' : 'draft', scheduledAt, createdBy: line(x.agentName, 120) || 'KI-Mitarbeiter', approvedBy: approved && !late ? 'Freigabe in der Nachrichtenzentrale' : '', error: late ? 'Die Freigabe kam nach dem geplanten Termin.' : '' } } }];
