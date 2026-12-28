// Merkt sich, was AI-XForce angelegt hat: nur das darf ein KI-Mitarbeiter später ändern oder absagen.
const r = $input.first().json, p = $('Check Meeting').first().json;
if (!good(r) || (p.action === 'create' && !/^\d{9,12}$/.test(String(r.body?.id ?? '')))) return [{ json: { write: false } }];
return [{ json: { write: true, id: p.id, row: { ...p.row, ...(p.action === 'create' ? { meetingId: String(r.body.id) } : {}), changedAt: new Date().toISOString() } } }];
