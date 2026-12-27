// Probe vor dem Senden: Schlägt schon sie fehl, wurde sicher nichts veröffentlicht. Ein Termin bleibt bestehen und wird stündlich erneut versucht.
const p = $('Plan').first().json, r = $input.first().json; if (Number(r.statusCode) === 200) return [{ json: { write: true, id: p.id, from: p.from, row: p.row } }];
const why = reason(r); return [{ json: { write: false, id: p.id, reason: why, row: { status: p.due ? 'scheduled' : 'failed', attemptAt: new Date().toISOString(), error: 'Nicht veröffentlicht: ' + why + '.' + (p.due ? ' Neuer Versuch jede Stunde.' : '') } } }];
