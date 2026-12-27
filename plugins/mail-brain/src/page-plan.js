// Zwei Seiten: Einrichtung (nur Administratoren) und der Reiter im Profil (profile: true). Dort zählt nur die vom Portal geprüfte Person, jeder sieht und ändert allein seine eigenen Postfächer.
const b = $('Webhook').first().json.body ?? {}, no = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }], set = settingsOf(rows('Read State'));
if (typeof b.action !== 'string') return no(400, 'Ungültige Aktion.');
if (b.page !== undefined) return no(404, 'Diese Seite gibt es nicht.');
const profile = b.profile === true, person = profile ? String(b.viewer?.personId ?? '') : '';
if (profile ? !PERSON.test(person) : b.profile !== undefined || b.viewer !== undefined) return no(403, 'Keine Berechtigung.');
const all = active(rows('Read Mailboxes')), boxes = profile ? ownedBy(all, person) : shared(all);
if (b.action === 'describe') return [{ json: { route: 'describe', person, any: boxes.length > 0, count: { operation: 'search', workflowId: $workflow.id, scopes: boxes.map(scopeOf), limit: 0 } } }];
const mailbox = call => [{ json: { route: 'mailbox', call: { ...call, ...(profile ? { owner: person, ownerName: line(b.viewer?.name, 120) } : {}) } } }], edited = b.action.match(/^mailbox-edit-(\d{1,15})$/);
if (b.action === 'mailbox-remove') return mailbox({ action: 'remove', mailboxId: b.rowId });
if (profile && !set.personal) return no(403, 'Persönliche Postfächer sind nicht freigegeben.');
if (b.action === 'mailbox-save') return mailbox({ action: 'save', values: b.values ?? {} });
if (edited) return mailbox({ action: 'save', mailboxId: edited[1], values: b.values ?? {} });
if (b.action === 'mailbox-check') return mailbox({ action: 'check', mailboxId: b.rowId });
if (profile) return no(400, 'Ungültige Aktion.');
if (b.action === 'personal-remove') return mailbox({ action: 'remove', mailboxId: b.rowId, anyOwner: true });
if (b.action === 'settings') {
  const keepMonths = Number(b.values?.keepMonths), dailyQuestions = Number(b.values?.dailyQuestions), personal = b.values?.personal ?? (set.personal ? 'on' : 'off');
  if (!KEEP.includes(keepMonths) || !Number.isInteger(dailyQuestions) || dailyQuestions < 1 || dailyQuestions > 10000 || !['on', 'off'].includes(personal)) return no(400, 'Einstellung ungültig.');
  return [{ json: { route: 'settings', id: set.id, row: { kind: 'settings', keepMonths, dailyQuestions, personal } } }];
}
return no(400, 'Ungültige Aktion.');
