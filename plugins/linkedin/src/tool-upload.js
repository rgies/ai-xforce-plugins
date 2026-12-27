// Ziel des Uploads kommt von LinkedIn; der Zugang geht nur an LinkedIn selbst.
const f = $('Check File').first(), r = $input.first().json, v = r.body?.value ?? {}, urn = String(v[f.json.kind] ?? '');
if (Number(r.statusCode) !== 200 || !String(v.uploadUrl ?? '').startsWith('https://www.linkedin.com/') || !new RegExp('^urn:li:' + f.json.kind + ':[A-Za-z0-9_-]{5,80}$').test(urn)) return [{ json: { ok: false, error: 'Datei nicht hochgeladen: ' + reason(r) + '. Es wurde nichts angelegt.' } }];
return [{ json: { ok: true, uploadUrl: v.uploadUrl, urn }, binary: f.binary }];
