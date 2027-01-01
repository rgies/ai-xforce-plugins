// Löschfrist: Reaktionen nach 90 Tagen, entschiedene Vorschläge nach einem Jahr (bis dahin nur Name und Profil, damit niemand doppelt vorgeschlagen wird), offene Vorschläge nach 90 Tagen.
const age = p => (Date.now() - Date.parse(p.decidedAt || p.eventAt)) / DAY_MS;
return rows('Read Old').filter(p => !(age(p) < (p.kind === 'suggest' && ['done', 'no'].includes(p.status) ? BLOCK_DAYS : KEEP_DAYS))).map(p => ({ json: { id: Number(p.id) } }));
