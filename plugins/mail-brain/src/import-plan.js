// Welche Ordner sind dran? Jeder Ordner merkt sich die zuletzt gelesene E-Mail (uid). Ältere E-Mails kommen in Stapeln, danach wird regelmäßig nachgesehen.
const c = $('Configuration').first().json, now = Date.now(), start = $('Start').isExecuted ? $('Start').first().json : {}, state = rows('Read State'), set = settingsOf(state);
const lock = state.find(r => r.kind === 'import'), age = now - (Date.parse(lock?.at ?? '') || 0), none = [{ json: { write: false } }];
// Ein Lauf zur Zeit; nach lockMinutes gilt er als abgebrochen.
if (start.continue !== true && age >= 0 && age < c.lockMinutes * 60000) return none;
const iso = t => new Date(t).toISOString(), due = [];
// Schaltet der Administrator persönliche Postfächer ab, ruht ihr Import.
for (const box of active(rows('Read Mailboxes')).filter(b => !ownerOf(b) || set.personal)) {
  if (!ID.test(box.credentialId)) continue;
  const saved = parse(box.folderState, {}), months = Math.min(Number(box.history ?? 12), set.keepMonths), connected = Date.parse(box.createdAt ?? '') || now;
  // „Nur neue“ heißt: ab dem Tag der Verbindung.
  const floor = months ? monthsAgo(months) - Math.max(0, now - connected) : connected - DAY, oldest = Math.max(floor, monthsAgo(set.keepMonths));
  for (const folder of foldersOf(box)) {
    const s = saved[folder], known = s && s.months === months && (box.bulk !== 'keep' || s.bulk === 'keep');
    // Weiter zurück oder jetzt mit Newslettern: von vorn lesen, Bekanntes kostet nichts.
    let t = known ? { ...s, bulk: box.bulk } : { months, bulk: box.bulk, uid: 0, since: iso(oldest), done: false, scan: today, at: '', tries: 0, error: '', count: 0 };
    // Einmal am Tag die letzten Tage noch einmal lesen: fängt hineinverschobene E-Mails und Server, die neu nummerieren. Bekanntes kostet nichts.
    if (t.done && !t.error && t.scan !== today && Number($now.toFormat('H')) >= c.rescanHour) t = { ...t, uid: 0, since: iso(Math.max(oldest, now - c.rescanDays * DAY)), done: false, scan: today };
    // Nach Fehlern immer länger warten (höchstens 6 Stunden), damit kein Anbieter das Konto sperrt.
    const wait = t.tries ? Math.min(t.tries * c.pollMinutes, 360) : c.pollMinutes, last = Date.parse(t.at ?? '') || 0;
    if ((!t.done && !t.error) || now - last >= wait * 60000 - 60000) due.push({ box: Number(box.id), credentialId: box.credentialId, folder, last, state: t });
  }
}
due.sort((a, b) => a.last - b.last);
const list = [...due.filter(d => d.state.done).slice(0, c.maxPolls), ...due.filter(d => !d.state.done).slice(0, c.maxImports)];
if (!list.length) return none;
// Eingebettet statt als Knoten: Ohne das Zusatzpaket schlägt nur dieser Aufruf fehl. Nur lesend, nichts wird als gelesen markiert.
const inner = d => JSON.stringify({ nodes: [{ id: 'start', name: 'Start', type: 'n8n-nodes-base.executeWorkflowTrigger', typeVersion: 1.1, position: [0, 0], parameters: { inputSource: 'passthrough' } },
  { id: 'list', name: 'List', type: 'n8n-nodes-imap.imap', typeVersion: 1, position: [220, 0], credentials: { imap: { id: d.credentialId, name: 'Postfach' } }, parameters: { authentication: 'coreImapAccount', resource: 'email', operation: 'getEmailsList', mailboxPath: { __rl: true, mode: 'path', value: d.folder },
    emailDateRange: { since: d.state.since }, emailFlags: {}, emailSearchFilters: { uid: (d.state.uid + 1) + ':*' }, limit: c.batch, includeParts: ['textContent', 'htmlContent', 'attachmentsInfo', 'headers'], includeAllHeaders: false, headersToInclude: 'references,in-reply-to,precedence,list-id,list-unsubscribe,auto-submitted,x-autoreply,authentication-results' } }],
  connections: { Start: { main: [[{ node: 'List', type: 'main', index: 0 }]] } }, settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' } });
return list.map((d, i) => ({ json: { write: true, key: i, ...d, lockId: Number(lock?.id ?? -1), workflow: inner(d) } }));
