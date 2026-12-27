// Nächtliches Aufräumen, Teil 2: Vorschläge prüfen. Der jüngste Eintrag bekommt den gemeinsamen Text, die übrigen entfallen. Im Zweifel bleibt alles, wie es ist.
const plan = $('Plan Tidy').first().json, answers = plan.calls.length ? $('Tidy Entries').all().map(x => x.json) : [], AUTHOR = 'E-Mail-Abgleich', saves = [], removes = [], used = usageOf(answers);
const clean = (v, n) => block(String(v ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[Link]'), n), digits = t => String(t).match(/\d+/g) ?? [];
for (const call of plan.calls) {
  const d = answers.find(a => a.ref === call.ref)?.data; if (!d || typeof d !== 'object') continue;
  const taken = new Set();
  for (const g of Array.isArray(d.merged) ? d.merged : []) {
    const nums = [...new Set((Array.isArray(g?.entries) ? g.entries : []).map(Number))], list = nums.map(n => call.entries[n - 1]), text = clean(g?.text, 1200);
    if (nums.length < 2 || !text || list.some(e => !e || taken.has(e.id))) continue;
    // Eine Zahl, die in keinem der Einträge steht, ist erfunden oder verändert: nicht zusammenfassen.
    const known = new Set(['0', '00', ...list.flatMap(e => digits(e.text))]); if (digits(text).some(n => !known.has(n))) continue;
    list.sort((a, b) => Number(a.id) - Number(b.id)); list.forEach(e => taken.add(e.id));
    const last = list.at(-1), before = list.map(e => e.text.match(PREVIOUS)?.[0]).find(Boolean) ?? '';
    saves.push({ id: Number(last.id), row: { dealId: Number(last.dealId), kind: last.kind, text: text + before, date: last.date, author: AUTHOR, source: line(list.length + ' E-Mails vom ' + german(last.date) + ', zuletzt ' + String(last.source ?? '').replace(/^\d* ?E-Mails? vom [\d.]+,? ?(zuletzt )?/, ''), 200), answer: '', answeredBy: '', answeredAt: '' } });
    removes.push(...list.slice(0, -1).map(e => Number(e.id)));
  }
  for (const a of Array.isArray(d.answers) ? d.answers : []) { const q = call.questions[Number(a?.question) - 1], text = clean(a?.text, 1000); if (q && text && !saves.some(s => s.id === Number(q.id))) saves.push(answerRow(q, text, AUTHOR)); }
}
return [{ json: { saves, removes, stats: { ...used, calls: plan.calls.length } } }];
