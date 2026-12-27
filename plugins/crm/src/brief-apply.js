// Lage, Teil 2: Antworten prüfen. Eine Zahl, die nicht in der Eingabe steht, ist erfunden: Dann bleibt die Lage leer, bis sich etwas ändert.
const plan = $('Plan Briefs').first().json, answers = plan.calls.length ? $('Write Briefs').all().map(x => x.json) : [], saves = [], used = usageOf(answers);
const clean = (v, n) => { const t = line(String(v ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, ''), 2000); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + ' …' : t; }, digits = t => (String(t).match(/\d+/g) ?? []).map(n => n.replace(/^0+(?=\d)/, ''));
for (const call of plan.calls) {
  const d = answers.find(a => a.ref === call.ref || a.ref === call.request.ref)?.data; if (!d || typeof d !== 'object' || typeof d.lage !== 'string') continue;
  const known = new Set([...digits(call.request.input), String(call.input.vorgaenge.length), String(call.input.vorgaenge.filter(x => x.laeuft).length), String(call.input.personen.length), String(call.input.offeneFragen.length)]), ok = t => digits(t).every(n => known.has(n));
  const text = clean(d.lage, 700), needed = call.input.vorgaenge.some(x => x.laeuft && !x.naechsterSchritt), tip = needed ? clean(d.vorschlag, 250) : '';
  saves.push({ id: call.id, row: { brief: text && ok(text) ? text + (tip && ok(tip) ? '\nVorschlag: ' + tip : '') : '', briefKey: call.key, briefAt: today } });
}
return [{ json: { saves, usage: { kind: 'day', day: today, calls: plan.calls.length, ...used } } }];
