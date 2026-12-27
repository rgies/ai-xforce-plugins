// Volltexte zu den Fundstellen, zu den besten vier samt Verlauf: Die Antwort steht oft in der nächsten E-Mail.
const p = $('Plan Search').first().json, found = $('Search Mails').all().map(x => x.json), by = r => found.find(f => f.ref === r), hits = [...(by('match')?.hits ?? []), ...(by('newest')?.hits ?? []), ...(by('mention')?.hits ?? [])];
if (!by('match')) throw Error('Mail Brain: Suche nicht verfügbar.');
const ids = [...new Set(hits.map(h => h.id))].slice(0, 30), threads = [...new Set((by('match').hits.length ? by('match').hits : hits).map(h => h.group))].slice(0, 4), base = { operation: 'read', workflowId: $workflow.id, scopes: p.scopes, maxChars: 4000 };
return ids.length ? [{ ...base, ids }, ...threads.map(group => ({ ...base, group, limit: 12 }))].map(r => ({ json: { write: true, ...r } })) : [{ json: { write: false } }];
