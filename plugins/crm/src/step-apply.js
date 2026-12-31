// Nächster Schritt, Teil 2: Antworten prüfen und eintragen. Jede Änderung steht mit dem alten Schritt im Verlauf.
const plan = $('Plan Steps').first().json, answers = plan.calls.length ? $('Choose Steps').all().map(x => x.json) : [], saves = [], used = usageOf(answers);
const digits = t => (String(t).match(/\d+/g) ?? []).map(n => n.replace(/^0+(?=\d)/, ''));
for (const call of plan.calls) {
  const a = answers.find(x => x.ref === call.request.ref)?.data; if (!a || typeof a !== 'object') continue;
  const known = new Set(digits(call.request.input)), one = (v, n) => { const t = line(String(v ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, ''), n); return digits(t).every(x => known.has(x)) ? t : ''; };
  const step = one(a.schritt, 300), why = one(a.grund, 300), date = day(a.datum), told = date && digits(date).slice(1).every(x => known.has(x)) && date >= today && date <= addDays(today, 730) ? date : '', ahead = call.dueDate > today ? call.dueDate : '';
  const same = !!call.nextStep && (a.passt === true || (!!step && norm(step) === norm(call.nextStep)));
  const set = (nextStep, dueDate) => ({ nextStep, dueDate, stepAt: nowIso(), mailedAt: '', draft: '', draftKey: '' }), note = (...l) => l.filter(Boolean).join('\n'), before = call.nextStep ? 'Vorher: ' + call.nextStep + (call.dueDate ? ' (' + german(call.dueDate) + ')' : '') : '';
  // Ohne Tag: Sind wir am Zug, heute; warten wir oder steht ein Termin ohne Datum an, in einer Woche.
  const dueFor = s => a.wann === 'warten' || waits(s) ? told || addDays(today, FOLLOW_UP_DAYS) : a.wann === 'termin' ? told || addDays(today, FOLLOW_UP_DAYS) : today;
  if (a.ruht === true) { const dueDate = ahead || addDays(today, REST_DAYS); saves.push({ id: call.id, was: call.stepAt, row: set(call.nextStep, dueDate), log: note('Ruht bis ' + german(dueDate), why && 'Grund: ' + why) }); }
  // Ein vereinbarter Termin bleibt stehen, auch wenn sich drumherum etwas tut.
  else if (same) saves.push({ id: call.id, was: call.stepAt, row: set(call.nextStep, ahead || (waits(call.nextStep) ? dueFor(call.nextStep) : call.dueDate || dueFor(call.nextStep))), log: '' });
  else if (step) { const dueDate = dueFor(step); saves.push({ id: call.id, was: call.stepAt, row: set(step, dueDate), log: note(step + (dueDate > today ? ' (' + german(dueDate) + ')' : ''), before, why && 'Grund: ' + why) }); }
  // Bei einer Rechnung läuft dann nur noch die Zahlungsfrist weiter.
  else if (!call.nextStep && call.input.vorgang.stufe === 'Abgerechnet') saves.push({ id: call.id, was: call.stepAt, row: set('', call.dueDate), log: '' });
  // Nichts abzuleiten: Dann entscheidet der Mensch, und gefragt wird erst nach der nächsten Änderung wieder.
  else saves.push({ id: call.id, was: call.stepAt, row: { nextStep: call.nextStep, dueDate: call.dueDate, stepAt: call.stepAt, mailedAt: call.mailedAt, draft: JSON.stringify({ art: 'schritt', hinweis: why }), draftKey: call.key }, log: '' });
}
return [{ json: { saves, usage: { calls: plan.calls.length, ...used } } }];
