// Ein Beitrag wird höchstens einmal gesendet: erst die Zeile beanspruchen, dann senden. Text und Ziel kommen nur aus der Zeile.
const q = $('Start').first().json, p = rows('Read Post')[0], s = settingsOf(rows('Read Settings')), stop = (error, row) => [{ json: { write: false, ok: false, error, ...(row ? { fail: true, id: Number(p.id), row: { attemptAt: p.attemptAt ?? '', ...row } } : {}) } }];
if (!p) return stop('Den Beitrag gibt es nicht mehr');
if (!(q.due ? ['scheduled'] : ['draft', 'scheduled', 'failed']).includes(p.status)) return stop('Der Beitrag ist schon veröffentlicht oder in Arbeit');
if (q.due && !(Date.parse(p.scheduledAt) <= Date.now())) return stop('Der Termin ist noch nicht erreicht');
// Stand das System lange still, geht ein veralteter Beitrag nicht ungefragt online.
if (q.due && Date.now() - Date.parse(p.scheduledAt) > 12 * 3600000) return stop('Termin verpasst', { status: 'failed', error: 'Termin verpasst, weil das System nicht lief. Bitte neu einplanen.' });
// Nach neuen App-Daten fehlt die Anmeldung noch: gar nicht erst senden, sonst bliebe der Ausgang unklar.
if (!s.mode || s.status === 'open') return stop('LinkedIn ist nicht verbunden', { status: 'failed', error: 'LinkedIn ist nicht verbunden. Bitte die Einrichtung abschließen.' });
const own = authorOf(s, p.target);
if (!own || own.urn !== p.authorUrn) return stop('Das Konto wurde gewechselt', { status: 'failed', error: 'Der Beitrag gehört zu einem anderen LinkedIn-Konto (' + p.authorName + ').' });
const text = cleanText(p.text); if (!text || text.length > TEXT_MAX) return stop('Der Text ist leer oder zu lang');
const body = { author: p.authorUrn, commentary: little(text), visibility: 'PUBLIC', distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] }, lifecycleState: 'PUBLISHED', isReshareDisabledByAuthor: false,
  ...(p.mediaUrn ? { content: { media: { id: p.mediaUrn, ...(p.media === 'document' ? { title: p.mediaTitle || 'Dokument' } : p.mediaTitle ? { altText: p.mediaTitle } : {}) } } } : {}) };
return [{ json: { write: true, id: Number(p.id), from: p.status, due: q.due === true, login: meUrl(s), row: { status: 'publishing', attemptAt: new Date().toISOString(), error: '' }, body } }];
