// Original-E-Mail zu einem Eintrag: Das CRM kennt nur ihre Kennung (`mailId`) und holt sie auf Klick aus dem Postfach.
// Ohne echte Message-ID („uid-…“) lässt sie sich nicht wiederfinden; LinkedIn-Benachrichtigungen enthalten Anmelde-Links und bleiben im Postfach.
const mailRef = e => { const id = String(e?.mailId ?? '').trim().replace(/^<|>$/g, ''), from = String(e?.source ?? '').match(/\bvom (\d{2})\.(\d{2})\.(\d{4})/); return /^(?!uid-)[^\s<>]{3,300}$/.test(id) && !isLog(e) && e.kind !== 'LinkedIn' && !/^LinkedIn /.test(String(e.source ?? '')) ? { mailId: id, day: from ? from[3] + '-' + from[2] + '-' + from[1] : e.date } : null; };
/** Worauf es gerade zu antworten gilt: die jüngste E-Mail des Kunden, sonst die jüngste eigene. */
const originOf = (state, d) => { const all = state.entriesOf(d.id).filter(e => e.date && e.date <= today && mailRef(e)); return all.find(e => !/^(?:\d+ )?E-Mails? vom .{10,40}? an /.test(String(e.source ?? ''))) ?? all[0] ?? null; };
