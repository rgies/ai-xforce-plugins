// Werkzeug Mail_Brain_Ask: prüft Aufruf und Limit und plant die Suche. Durchsucht werden nur verbundene Postfächer.
// Das persönliche Postfach nur auf ausdrücklichen Wunsch (oder wenn es kein gemeinsames gibt), nur für den Besitzer und nur in seinem eigenen Einzelchat; beides bestätigt der Kern in xforce, nie das Modell.
const i = $('Start').first().json, x = i.xforce, no = error => [{ json: { route: 'respond', result: { ok: false, error } } }];
if (!x || typeof x !== 'object' || x.version !== 1) return no('Kein gültiger Laufkontext.');
// Läufe, die jemand von außen angestoßen hat (z. B. eine fremde E-Mail), sehen keine internen E-Mails.
if (x.external !== false) return no('Mail Brain ist in Läufen von außen nicht verfügbar.');
const all = active(rows('Read Mailboxes')), boxes = shared(all), state = rows('Read State'), set = settingsOf(state), question = block(i.question, 1000), keywords = line(i.keywords, 500);
if (!question) return no('question fehlt: Frage als ganzer Satz.');
const mine = set.personal && x.personalChat === true && x.userContext?.type === 'human' ? ownedBy(all, x.userContext.personId) : [];
if (!boxes.length && !mine.length) return no('Noch kein Postfach verbunden. Ein Administrator richtet Mail Brain unter Einstellungen → Plugins ein.');
if (state.filter(r => r.kind === 'day' && r.day === today).reduce((n, r) => n + Number(r.questions ?? 0), 0) >= set.dailyQuestions) return no('Tageslimit erreicht (' + set.dailyQuestions + (set.dailyQuestions === 1 ? ' Frage' : ' Fragen') + ' am Tag). Ein Administrator kann es auf der Seite des Plugins ändern, sonst geht es nach Mitternacht weiter.');
const wanted = line(i.mailbox, 200).toLowerCase(), own = /^(pers(ö|oe)nlich|privat|eigen|mein)(e[sr]?|en)?( (postfach|e-?mails?))?$/.test(wanted);
if (own && x.personalChat !== true) return no('Das persönliche Postfach gibt es nur im eigenen Einzelchat im Portal, nicht in Aufgaben, Delegationen oder gemeinsamen Gesprächen.');
if (own && !mine.length) return no(set.personal ? 'Kein persönliches Postfach verbunden. Die Person verbindet es selbst im Portal unter Profil → Mein Postfach.' : 'Persönliche Postfächer sind nicht freigegeben. Ein Administrator kann sie auf der Seite des Plugins erlauben.');
const chosen = own ? mine : wanted ? [...boxes, ...mine].filter(b => String(b.address).toLowerCase().includes(wanted)) : boxes.length ? boxes : mine;
if (!chosen.length) return no('Dieses Postfach ist nicht verbunden. Verbunden: ' + [...boxes, ...mine].map(b => b.address).join(', ') + '.');
const date = (v, name) => { const s = line(v, 40); if (!s) return null; const g = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/), t = g ? g[3] + '-' + g[2].padStart(2, '0') + '-' + g[1].padStart(2, '0') : s.slice(0, 10), d = /^\d{4}-\d{2}-\d{2}$/.test(t) ? $now.set({ year: Number(t.slice(0, 4)), month: Number(t.slice(5, 7)), day: Number(t.slice(8, 10)) }).startOf('day') : null;
  if (!d?.isValid) throw Error(name + ' ist kein Datum (JJJJ-MM-TT).'); return d; };
let from, to; try { from = date(i.from, 'from'); to = date(i.to, 'to'); } catch (e) { return no(e.message); }
if (from && to && from > to) return no('from liegt nach to.');
// Jedes Wort der Person muss vorkommen („Berg, Anna“ = „Anna Berg“); Rechtsformen stehen selten in Adressen.
const person = line(i.person, 200), names = person.replace(/[<>:"',;()]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !/^(gmbh|ag|kg|ug|ohg|gbr|mbh|co|e\.?\s?v\.?|ltd|inc|herr|frau|dr|prof)\.?$/i.test(w)).slice(0, 5);
const range = { ...(from ? { from: from.toUTC().toISO() } : {}), ...(to ? { to: to.plus({ days: 1 }).toUTC().toISO() } : {}) }, base = { operation: 'search', workflowId: $workflow.id, scopes: chosen.map(scopeOf), ...range };
const searches = [{ ...base, ref: 'match', queries: [question, ...(keywords ? [keywords] : [])], labels: names, limit: 20, recency: 0.1 }];
// Mit Filter auch die neuesten zeigen („letzte E-Mail von …“); mit Person zusätzlich E-Mails, die sie nur erwähnen.
if (names.length || from || to) searches.push({ ...base, ref: 'newest', queries: [], labels: names, limit: 10 });
if (names.length) searches.push({ ...base, ref: 'mention', queries: [question + ' ' + person], limit: 8, recency: 0.1 });
return [{ json: { route: 'search', question, person: names.length ? person : '', scopes: base.scopes, personal: chosen.some(ownerOf), elsewhere: mine.length > 0 && !chosen.some(ownerOf), searches } }];
