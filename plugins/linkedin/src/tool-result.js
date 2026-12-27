// Antwort an den KI-Mitarbeiter: was wirklich passiert ist, nie mehr.
const p = $('Plan').first().json, last = $input.first().json;
if (p.route === 'respond') return [{ json: p.result }];
if (!$('Save Post').isExecuted) return [{ json: { ok: false, error: last.error ?? 'Beitrag nicht gespeichert.' } }];
const id = Number($('Save Post').first().json.id);
if (p.mode === 'draft') return [{ json: { ok: true, post: id, status: 'draft', message: (p.late ? 'Die Freigabe kam nach dem geplanten Termin. ' : 'LinkedIn verlangt, dass ein Mensch KI-Beiträge freigibt. ') + 'Der Beitrag liegt als Entwurf unter LinkedIn → Entwürfe und Termine und ist NICHT veröffentlicht. Nicht erneut aufrufen.' } }];
if (p.mode === 'scheduled') return [{ json: { ok: true, post: id, status: 'scheduled', message: 'Eingeplant für ' + german(p.row.scheduledAt) + ' auf ' + p.author.name + '.' } }];
const r = $('Publish Now').first().json;
return [{ json: r.ok ? { ok: true, post: id, status: 'published', url: r.url, message: 'Veröffentlicht auf ' + p.author.name + '. Kennzahlen kommen ab morgen.' } : { ok: false, post: id, status: r.status ?? 'failed', error: (r.error ?? 'Nicht veröffentlicht') + '. Der Beitrag liegt unter LinkedIn → Entwürfe und Termine. Nicht erneut aufrufen.' } }];
