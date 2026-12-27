// Datei aus dem Auftrag (der Kern prüft Besitzer und Bereich am Kontext-Header): PNG/JPEG = Bild, PDF = Karussell. Der Dateianfang muss zum Typ passen.
const p = $('Plan').first().json, r = $input.first(), d = r.binary?.data, fail = error => [{ json: { ok: false, error: error + ' Es wurde nichts angelegt.' } }];
if (r.json.error || !d) return fail('Die Datei ist in diesem Auftrag nicht verfügbar (' + line(r.json.error?.message ?? r.json.error ?? 'keine Datei', 200) + ').');
const mime = String(d.mimeType ?? '').split(';')[0].trim().toLowerCase(), kind = { 'image/png': 'image', 'image/jpeg': 'image', 'application/pdf': 'document' }[mime];
if (!kind) return fail('LinkedIn-Beiträge nehmen hier PNG, JPEG oder PDF (Karussell).');
const bytes = await this.helpers.getBinaryDataBuffer(0, 'data'), head = bytes.subarray(0, 4).toString('latin1');
if (!(mime === 'application/pdf' ? head === '%PDF' : mime === 'image/png' ? head === '\x89PNG' : head.startsWith('\xff\xd8'))) return fail('Der Inhalt der Datei passt nicht zum Dateityp.');
const title = p.mediaTitle || line(String(r.json.fileName ?? d.fileName ?? '').replace(/\.[a-z0-9]{2,5}$/i, ''), 100) || (kind === 'document' ? 'Dokument' : '');
return [{ json: { ok: true, kind, title, mime, url: 'https://api.linkedin.com/rest/' + kind + 's?action=initializeUpload', request: { initializeUploadRequest: { owner: p.author.urn } } }, binary: { data: { ...d, mimeType: mime } } }];
