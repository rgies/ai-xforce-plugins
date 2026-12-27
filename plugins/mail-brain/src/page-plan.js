// Aktionen der Einrichtungsseite; das Portal behält sie Administratoren vor.
const b = $('Webhook').first().json.body ?? {}, no = (status, error) => [{ json: { route: 'respond', status, body: { version: 1, error } } }], set = settingsOf(rows('Read State'));
if (typeof b.action !== 'string') return no(400, 'Ungültige Aktion.');
if (b.page !== undefined) return no(404, 'Diese Seite gibt es nicht.');
const boxes = active(rows('Read Mailboxes'));
if (b.action === 'describe') return [{ json: { route: 'describe', any: boxes.length > 0, count: { operation: 'search', workflowId: $workflow.id, scopes: boxes.map(scopeOf), limit: 0 } } }];
const mailbox = call => [{ json: { route: 'mailbox', call } }], edited = b.action.match(/^mailbox-edit-(\d{1,15})$/);
if (b.action === 'mailbox-save') return mailbox({ action: 'save', values: b.values ?? {} });
if (edited) return mailbox({ action: 'save', mailboxId: edited[1], values: b.values ?? {} });
if (b.action === 'mailbox-check') return mailbox({ action: 'check', mailboxId: b.rowId });
if (b.action === 'mailbox-remove') return mailbox({ action: 'remove', mailboxId: b.rowId });
if (b.action === 'settings') {
  const keepMonths = Number(b.values?.keepMonths), dailyQuestions = Number(b.values?.dailyQuestions);
  if (!KEEP.includes(keepMonths) || !Number.isInteger(dailyQuestions) || dailyQuestions < 1 || dailyQuestions > 10000) return no(400, 'Einstellung ungültig.');
  return [{ json: { route: 'settings', id: set.id, row: { kind: 'settings', keepMonths, dailyQuestions } } }];
}
return no(400, 'Ungültige Aktion.');
