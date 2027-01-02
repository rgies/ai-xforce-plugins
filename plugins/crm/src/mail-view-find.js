// Gefunden? Dann genau diese E-Mail mit Text holen.
const tried = $('PLAN').all().map(x => x.json), got = $input.all(), at = got.findIndex(x => Number(x.json?.uid) > 0 && x.json.folder);
// Scheitert ein Aufruf, legt n8n seine Meldung auf einen anderen Ausgang, und sie fehlt hier: Gescheitert ist, was keine brauchbare Antwort gab.
if (at < 0) return [{ json: { write: false, tried: tried.length, failed: tried.length - got.filter(x => x.json && !x.json.error && x.json.failed === false).length } }];
// Aus demselben Grund gilt nicht die Reihenfolge, sondern die Nummer des Aufrufs.
const hit = got[at].json, paired = [got[at].pairedItem].flat()[0], box = tried[typeof paired === 'object' ? paired?.item ?? 0 : paired ?? 0];
const workflow = JSON.stringify({ nodes: [{ id: 'start', name: 'Start', type: 'n8n-nodes-base.executeWorkflowTrigger', typeVersion: 1.1, position: [0, 0], parameters: { inputSource: 'passthrough' } },
  { id: 'get', name: 'Get', type: 'n8n-nodes-imap.imap', typeVersion: 1, position: [220, 0], credentials: { imap: { id: box.credentialId, name: 'Postfach' } }, parameters: { authentication: 'coreImapAccount', resource: 'email', operation: 'getEmailsList', mailboxPath: { __rl: true, mode: 'path', value: hit.folder },
    emailDateRange: {}, emailFlags: {}, emailSearchFilters: { uid: String(hit.uid) }, limit: 1, includeParts: ['textContent', 'htmlContent', 'attachmentsInfo'] } }],
  connections: { Start: { main: [[{ node: 'Get', type: 'main', index: 0 }]] } }, settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' } });
return [{ json: { write: true, address: box.address, folder: hit.folder, workflow } }];
