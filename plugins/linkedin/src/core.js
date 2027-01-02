// Gemeinsame Regeln aller LinkedIn-Workflows (in jeden Code-Knoten eingebettet).
const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);
const TEXT_MAX = 3000, TOKEN_DAYS = 60;
const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const cut = (v, n) => { const s = String(v ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const json = (v, d) => { try { return JSON.parse(v) ?? d; } catch { return d; } };
const settingsOf = list => list.sort((a, c) => Number(a.id) - Number(c.id))[0] ?? { id: -1 };
const isUrn = u => /^urn:li:(share|ugcPost):\d{5,25}$/.test(String(u ?? ''));
const postUrl = p => isUrn(p.urn) ? 'https://www.linkedin.com/feed/update/' + p.urn + '/' : '';
const zone = () => $now.zoneName;
/** Tag und Uhrzeit in der Zeitzone der Installation. */
const local = (iso, z = zone()) => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return null; const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value])); return { day: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute }; };
const german = iso => { const l = iso ? local(iso) : null; return l ? l.day.split('-').reverse().join('.') + ', ' + l.time + ' Uhr' : ''; };
/** Ortszeit JJJJ-MM-TT HH:MM → ISO; null, wenn ungültig oder wegen der Zeitumstellung nicht vorhanden. */
const toIso = (day, time, z = zone()) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(day + 'T' + time + ':00Z'); if (Number.isNaN(wall)) return null;
  let t = wall; for (let i = 0; i < 2; i++) { const l = local(t, z); t += wall - Date.parse(l.day + 'T' + l.time + ':00Z'); }
  const l = local(t, z); return l.day === day && l.time === time ? new Date(t).toISOString() : null;
};
/** LinkedIn liest Klammern, Unterstriche und andere Zeichen als Formatierung und schneidet den Text sonst ab; #Wort bleibt ein Hashtag. */
const little = t => String(t).replace(/[\\|{}@[\]()<>*_~]/g, '\\$&').replace(/#/g, (m, i, s) => /^[\p{L}\p{N}]*\p{L}/u.test(s.slice(i + 1)) && !/[\p{L}\p{N}]/u.test(s[i - 1] ?? '') ? '#' : '\\#');
const cleanText = v => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
const same = (a, c) => cleanText(a).replace(/\s+/g, ' ') === cleanText(c).replace(/\s+/g, ' ');
const TARGET = { person: 'Profil', organization: 'Unternehmensseite' };
/** Verfasser je Ziel aus den geprüften Kontodaten, nie aus einer Eingabe. */
const authorOf = (s, target) => target === 'organization' ? (/^urn:li:organization:\d+$/.test(s.orgUrn ?? '') ? { urn: s.orgUrn, name: s.orgName || TARGET.organization } : null) : s.personUrn ? { urn: s.personUrn, name: s.personName || TARGET.person } : null;
const daysLeft = s => { const t = Date.parse(s.connectedAt ?? ''); return Number.isNaN(t) ? null : Math.floor((t + TOKEN_DAYS * 86400000 - Date.now()) / 86400000); };
/** Wer bin ich? Je nach Produkt der App eine andere Adresse; ein Abruf ohne Nebenwirkung. */
const meUrl = s => 'https://api.linkedin.com/v2/' + (s.mode === 'community' ? 'me' : 'userinfo');
const METRICS = [['impressions', 'IMPRESSION', 'Aufrufe'], ['reached', 'MEMBERS_REACHED', 'Erreichte Personen'], ['reactions', 'REACTION', 'Reaktionen'], ['comments', 'COMMENT', 'Kommentare'], ['reshares', 'RESHARE', 'Reposts'], ['saves', 'POST_SAVE', 'Gespeichert'], ['clicks', 'LINK_CLICKS', 'Link-Klicks'], ['profileViews', 'PROFILE_VIEW_FROM_CONTENT', 'Profilaufrufe'], ['followers', 'FOLLOWER_GAINED_FROM_CONTENT', 'Neue Follower']];
const has = v => typeof v === 'number' && Number.isFinite(v);
const interactions = m => ['reactions', 'comments', 'reshares', 'saves'].reduce((s, k) => s + (has(m[k]) ? m[k] : 0), 0);
/** Interaktionen je Aufruf in Prozent (eine Nachkommastelle) oder null. */
const rate = m => has(m.impressions) && m.impressions > 0 ? Math.round(interactions(m) / m.impressions * 1000) / 10 : null;
/** Das eigene Übliche: Median der Aufrufe der letzten 30 Beiträge eines Ziels, die mindestens sieben Tage online sind; null unter fünf. Beiträge neueste zuerst. */
const mature = (posts, target) => posts.filter(p => p.status === 'published' && p.target === target && has(p.impressions) && Date.now() - Date.parse(p.publishedAt) > 7 * 86400000);
const usual = (posts, target) => { const l = mature(posts, target).slice(0, 30).map(p => p.impressions).sort((a, c) => a - c); return l.length < 5 ? null : l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2; };
// Ein Lauf, der mitten im Senden abbricht, lässt „wird veröffentlicht“ stehen; ab 10 Minuten gilt der Ausgang als unklar.
const stateOf = p => p.status === 'publishing' && !(Date.now() - Date.parse(p.attemptAt ?? '') < 600000) ? 'unclear' : p.status;
/** Verständliche Ursache zu einer Antwort von LinkedIn. */
const reason = r => {
  const st = Number(r?.statusCode ?? 0), m = r?.body?.message, detail = typeof m === 'string' ? line(m, 200) : '';
  // Fehlt die Anmeldung oder ist sie abgelaufen, bricht n8n selbst ab und nennt dem Code keine Ursache.
  if (!st) return 'Die Anmeldung bei LinkedIn fehlt oder ist abgelaufen, oder LinkedIn ist nicht erreichbar (Einrichtung, Schritt 2)';
  if (st === 401) return 'Anmeldung bei LinkedIn abgelaufen: auf der Einrichtungsseite neu anmelden';
  if (st === 403) return 'LinkedIn erlaubt das mit dieser App oder Rolle nicht' + (detail ? ' (' + detail + ')' : '');
  if (st === 426) return 'Diese LinkedIn-Schnittstelle ist abgelaufen: Plugin aktualisieren';
  if (st === 429) return 'Tageslimit der LinkedIn-Schnittstelle erreicht, morgen geht es weiter';
  if (st === 422 && /duplicate/i.test(detail)) return 'LinkedIn lehnt den Beitrag als Duplikat ab';
  return 'LinkedIn antwortet mit HTTP ' + st + (detail ? ' (' + detail + ')' : '');
};
