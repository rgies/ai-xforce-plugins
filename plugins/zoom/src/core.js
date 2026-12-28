// Gemeinsame Regeln aller Zoom-Workflows (in jeden Code-Knoten eingebettet).
const rows = name => $(name).all().map(x => x.json).filter(r => r && r.id !== undefined);
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const settingsOf = list => list.sort((a, c) => Number(a.id) - Number(c.id))[0] ?? { id: -1 };
const API = 'https://api.zoom.us/v2';
const zone = () => $now.zoneName;
/** Tag und Uhrzeit in der Zeitzone der Installation. */
const local = (at, z = zone()) => { const d = new Date(at); if (Number.isNaN(d.getTime())) return null; const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value])); return { day: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute }; };
const german = at => { const l = at ? local(at) : null; return l ? l.day.split('-').reverse().join('.') + ', ' + l.time + ' Uhr' : ''; };
/** Zeitpunkt als ISO 8601 mit Ortszeit und Abstand zu UTC, so wie ihn Kalender-Werkzeuge erwarten. */
const isoLocal = at => { const l = at ? local(at) : null; if (!l) return null; const m = Math.round((Date.parse(l.day + 'T' + l.time + ':00Z') - Math.floor(Date.parse(new Date(at).toISOString()) / 60000) * 60000) / 60000), a = Math.abs(m); return l.day + 'T' + l.time + ':00' + (m < 0 ? '-' : '+') + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0'); };
/** Ortszeit → ISO; null, wenn ungültig oder wegen der Zeitumstellung nicht vorhanden. */
const toIso = (day, time, z = zone()) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(day + 'T' + time + ':00Z'); if (Number.isNaN(wall)) return null;
  let t = wall; for (let i = 0; i < 2; i++) { const l = local(t, z); t += wall - Date.parse(l.day + 'T' + l.time + ':00Z'); }
  const l = local(t, z); return l.day === day && l.time === time ? new Date(t).toISOString() : null;
};
/** Eingabe JJJJ-MM-TT HH:MM (Ortszeit) oder ISO 8601 mit Zeitzone → ISO in UTC, sonst null. */
const parseStart = v => {
  const s = String(v ?? '').trim(), m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(s); if (m) return toIso(m[1], m[2]);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(s)) return null;
  const t = Date.parse(s); return Number.isNaN(t) ? null : new Date(t).toISOString();
};
const utc = at => new Date(at).toISOString().replace(/\.\d{3}Z$/, 'Z');
const same = (a, c) => line(a, 300).toLowerCase() === line(c, 300).toLowerCase();
const good = r => Number(r?.statusCode) >= 200 && Number(r?.statusCode) < 300;
/** Unklar heißt: Zoom hat vielleicht ausgeführt, aber nicht bestätigt. Dann nie von selbst wiederholen. */
const unclear = r => !Number(r?.statusCode) || Number(r.statusCode) >= 500;
const RIGHTS = ['user:read:user', 'user:read:settings', 'meeting:read:list_meetings', 'meeting:read:meeting', 'meeting:write:meeting', 'meeting:update:meeting', 'meeting:delete:meeting', 'meeting:read:list_registrants', 'meeting:write:registrant', 'meeting:read:list_past_participants'];
const RELOGIN = 'Einstellungen → Plugins → Zoom, Schritt 2';
/** Verständliche Ursache zu einer Antwort von Zoom (ohne Punkt am Ende). */
const reason = r => {
  const st = Number(r?.statusCode ?? 0), b = r?.body ?? {}, c = Number(b?.code ?? 0), detail = typeof b?.message === 'string' ? line(b.message, 200) : '';
  // Fehlt die Anmeldung oder ist sie abgelaufen, bricht n8n selbst ab und nennt dem Code keine Ursache.
  if (!st) return 'Die Anmeldung bei Zoom fehlt oder ist abgelaufen, oder Zoom ist nicht erreichbar (' + RELOGIN + ')';
  if (c === 4711 || /does not contain scopes/i.test(detail)) { const need = RIGHTS.filter(x => new RegExp(x + '(?![:\\w])').test(detail)); return 'Der Zoom-App fehlen Rechte' + (need.length ? ' (' + need.join(', ') + ')' : '') + ': in der Zoom-App unter „Scopes“ ergänzen und neu anmelden (' + RELOGIN + ')'; }
  if (st === 401) return 'Die Anmeldung bei Zoom ist abgelaufen: neu anmelden (' + RELOGIN + ')';
  if (c === 200 || /only available for paid|paid (user|account)/i.test(detail)) return 'Dafür braucht das Zoom-Konto eine bezahlte Lizenz';
  if (c === 12702) return 'Das Meeting liegt mehr als ein Jahr zurück, Zoom gibt dazu nichts mehr heraus';
  if (c === 3043) return 'Das Meeting ist voll, Zoom nimmt keine Anmeldungen mehr an';
  if (c === 3001 || st === 404) return 'Dieses Meeting gibt es im verbundenen Zoom-Konto nicht (mehr)';
  if (st === 429) return 'Das Limit der Zoom-Schnittstelle ist erreicht, bitte später erneut versuchen';
  if (st >= 500) return 'Zoom ist gerade gestört (HTTP ' + st + ')';
  return 'Zoom lehnt ab' + (detail ? ' (' + detail + ')' : ' (HTTP ' + st + ')');
};
/** Was ein KI-Mitarbeiter über ein Meeting erfährt; nie den Startlink des Gastgebers. */
const meetingOf = m => ({ meetingId: String(m.id), title: line(m.topic, 200), start: isoLocal(m.start_time), startText: german(m.start_time), ...(m.start_time && m.duration ? { end: isoLocal(Date.parse(m.start_time) + Number(m.duration) * 60000) } : {}), duration: Number(m.duration) || null, ...([3, 8].includes(Number(m.type)) ? { recurring: true } : {}) });
const needsRegistration = m => [0, 1].includes(Number(m?.settings?.approval_type ?? 2));
