// Zeile des Beitrags, mit Datei erst nach bestätigtem Upload.
const p = $('Plan').first().json;
if (p.route !== 'media') return [{ json: { ok: true, id: p.id, row: { ...p.row, media: '', mediaTitle: '', mediaUrn: '' } } }];
const r = $input.first().json, f = $('Check File').first().json;
if (![200, 201].includes(Number(r.statusCode))) return [{ json: { ok: false, error: 'Datei nicht hochgeladen: ' + reason(r) + '. Es wurde nichts angelegt.' } }];
return [{ json: { ok: true, id: p.id, row: { ...p.row, media: f.kind, mediaTitle: f.title, mediaUrn: $('Check Upload').first().json.urn } } }];
