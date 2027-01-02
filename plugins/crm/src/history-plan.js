// Was ist beim Import älterer E-Mails als Nächstes zu tun? Gelesen wird Monat für Monat über alle Ordner, älteste zuerst; erst wenn ein Monat ausgewertet ist, kommt der nächste.
// So bleibt die Reihenfolge der Ereignisse erhalten, und es liegt nie mehr als ein Monat zwischengespeichert.
const c = $('Configuration').first().json, now = Date.now(), chained = $('Start').isExecuted && $('Start').first().json.continue === true, staged = new Set(rows('Read Staged').map(m => Number(m.mailboxId)));
// Nur lesend, nichts wird als gelesen markiert. Eingebettet statt als Knoten: Ohne das Zusatzpaket schlägt nur dieser Aufruf fehl.
const inner = (box, folder, job) => JSON.stringify({ nodes: [{ id: 'start', name: 'Start', type: 'n8n-nodes-base.executeWorkflowTrigger', typeVersion: 1.1, position: [0, 0], parameters: { inputSource: 'passthrough' } },
  { id: 'list', name: 'List', type: 'n8n-nodes-imap.imap', typeVersion: 1, position: [220, 0], credentials: { imap: { id: box.credentialId, name: 'Postfach' } }, parameters: { authentication: 'coreImapAccount', resource: 'email', operation: 'getEmailsList', mailboxPath: { __rl: true, mode: 'path', value: folder },
    emailDateRange: { since: job.at + 'T00:00:00.000Z', before: job.to + 'T00:00:00.000Z' }, emailFlags: {}, emailSearchFilters: { uid: (Number(job.uids[folder] ?? 0) + 1) + ':*' }, limit: c.batch, includeParts: ['textContent', 'htmlContent', 'headers'], includeAllHeaders: false, headersToInclude: 'precedence,list-id,list-unsubscribe,auto-submitted,x-autoreply,x-autorespond,authentication-results' } }],
  connections: { Start: { main: [[{ node: 'List', type: 'main', index: 0 }]] } }, settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' } });
const boxes = rows('Read Mailboxes').filter(b => monthsOf(b) && /^[A-Za-z0-9]{1,64}$/.test(b.credentialId ?? '') && Number.isFinite(new Date(b.createdAt ?? '').getTime())).map(b => ({ b, s: historyOf(b) })).sort((x, y) => x.s.at.localeCompare(y.s.at));
for (const { b, s } of boxes) {
  // Nach Fehlern immer länger warten (höchstens 6 Stunden). Ohne Fehler arbeitet noch eine Kette, solange ihr letzter Schritt nicht lange her ist.
  const wait = s.tries ? Math.min(s.tries * c.retryMinutes, 360) - 1 : chained ? 0 : c.lockMinutes, id = Number(b.id); if (now - (Date.parse(s.at) || 0) < wait * 60000) continue;
  const own = foldersOf(b), range = historyRange(b), have = { ...s.have }; let job = s.job && { ...s.job, folders: s.job.folders.filter(f => own.includes(f)) }; if (!job?.folders.length) job = null;
  // Zeitraum während des Lesens verkürzt: Was davor liegt, entfällt.
  if (job && job.at < range.since) job = { ...job, since: range.since, at: range.since, to: '', uids: {}, read: false };
  if (job?.read) {
    if (staged.has(id)) return [{ json: { route: 'evaluate', import: true } }];
    if (job.to < job.until) job = { ...job, at: job.to, to: '', uids: {}, read: false }; else { for (const f of job.folders) have[f] = job.since; job = null; }
  }
  job ??= openJob(b, have); const state = { have, job, at: new Date(now).toISOString(), tries: s.tries, error: s.error };
  if (!job) { if (s.job) return [{ json: { route: 'save', id, row: { historyState: JSON.stringify({ ...state, tries: 0, error: '' }) } } }]; continue; }
  const end = addDays(job.at, c.windowDays); job.to = end < job.until ? end : job.until;
  return job.folders.filter(f => job.uids[f] !== -1).slice(0, c.maxFolders).map(folder => ({ json: { route: 'read', id, folder, uid: Number(job.uids[folder] ?? 0), state, workflow: inner(b, folder, job) } }));
}
return [];
