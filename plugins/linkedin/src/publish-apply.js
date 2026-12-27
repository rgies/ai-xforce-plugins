// 201 mit Kennung = online. Ein eindeutiges Nein = fehlgeschlagen, wiederholbar. Alles andere ist unklar und wird nie automatisch wiederholt.
const p = $('Plan').first().json, r = $input.first().json, st = Number(r.statusCode ?? 0), h = r.headers ?? {}, urn = String(h['x-restli-id'] ?? h['x-linkedin-id'] ?? '');
if (st === 201 && isUrn(urn)) return [{ json: { id: p.id, row: { status: 'published', urn, publishedAt: new Date().toISOString(), scheduledAt: '', error: '' } } }];
const never = st >= 400 && st < 500;
return [{ json: { id: p.id, row: { status: never ? 'failed' : 'unclear', urn: '', publishedAt: '', scheduledAt: '', error: never ? reason(r) : 'Keine eindeutige Antwort von LinkedIn. Bitte dort nachsehen, ob der Beitrag online ist.' } } }];
