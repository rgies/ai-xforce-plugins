// Lage je Unternehmen (Plugin crm): was das Modell sieht und woran Seite und nächtlicher Lauf erkennen, ob sich etwas geändert hat.
const BRIEF_VERSION = 2; // Mit einer neuen Anweisung hochzählen: Dann entstehen alle Lagen neu.
/** Unternehmen und Personen ohne Firma, jeweils mit ihren Vorgängen. Die Zeile mit der kleinsten Nummer trägt die Lage. */
const unitsOf = state => [...companiesOf(state), ...state.contacts.filter(c => !norm(c.company)).map(c => ({ id: Number(c.id), name: c.name, head: null, contacts: [c], people: [c] }))].map(g => {
  const ids = new Set(g.contacts.map(c => Number(c.id))), deals = state.deals.filter(d => ids.has(Number(d.contactId))).sort(dealOrder);
  return { ...g, deals, live: deals.filter(d => !isClosed(d) && !isWish(d)) };
});
/** Adressen und Telefonnummern im Fließtext unkenntlich machen: Für die Lage zählen sie nicht. */
const hide = (v, n) => line(String(v ?? '').replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, '[E-Mail-Adresse]').replace(/(?:\+\d{2}|\b0\d{2,4})[\d\s\/()-]{5,}\d/g, '[Telefonnummer]'), n);
/** Eingabe ohne E-Mail-Adressen, Telefonnummern und Quellen. Ohne laufenden Vorgang erst ab zwei Einträgen: Aus einem einzelnen Kauf wird keine Lage. */
const briefInput = (state, g) => {
  const title = new Map(g.deals.map(d => [Number(d.id), d.title])), all = g.deals.flatMap(d => state.entriesOf(d.id)).filter(e => e.kind !== STAGE_CHANGE).sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(b.id) - Number(a.id)), told = all.filter(e => !isOpenQuestion(e));
  // Wunschkontakte sind noch kein Geschäft: Ihr Stand steht in „Heute dran“.
  if ((!g.live.length && told.length < 2) || (g.deals.length && g.deals.every(isWish))) return null;
  return { kunde: g.name, personen: g.people.slice(0, 20).map(c => [c.name, c.role].filter(Boolean).join(', ')).filter(Boolean), ...(g.head?.note ? { notiz: hide(g.head.note, 400) } : {}),
    vorgaenge: g.deals.slice(0, 8).map(d => ({ titel: d.title, mit: state.contactById.get(Number(d.contactId))?.name || '', stufe: d.stage, laeuft: !isClosed(d), naechsterSchritt: hide(d.nextStep, 300), termin: german(d.dueDate), zustaendig: d.owner || '' })),
    verlauf: told.slice(0, 12).map(e => ({ datum: german(e.date), vorgang: title.get(Number(e.dealId)), art: e.kind, text: hide(e.text, 400), ...(e.answer ? { antwort: hide(e.answer, 300) } : {}) })),
    offeneFragen: all.filter(isOpenQuestion).slice(0, 5).map(e => hide(e.text, 300)) };
};
/** Kennung des Stands: Nur wenn sie sich ändert, wird das Modell gefragt. */
const hashOf = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return a.toString(36) + '-' + b.toString(36); };
const briefKey = input => hashOf(BRIEF_VERSION + JSON.stringify(input));
/** An, wenn eingeschaltet; ohne Einstellung nur dort, wo mit einem verbundenen Postfach ohnehin schon ein Modell mitliest. */
const briefOn = (set, boxes) => set?.brief ? set.brief === 'on' : boxes.length > 0;
