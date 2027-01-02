// Antwort für das Lesefenster: reiner Text, nie HTML, damit nichts nachgeladen oder ausgeführt wird. Gespeichert wird nichts.
const c = $('Configuration').first().json, m = $input.first()?.json ?? {}, e = m.envelope ?? {}, hit = $('Find Wider').isExecuted ? $('Find Wider').first().json : $('Find Mail').first().json;
if (!e.messageId || String(e.messageId).replace(/[<>\s]/g, '') !== c.mailId) return [{ json: { status: 502, body: { version: 1, error: 'Die E-Mail ließ sich gerade nicht laden. Bitte erneut versuchen.' } } }];
const people = l => (Array.isArray(l) ? l : []).map(p => { const name = line(p?.name, 120), mail = line(p?.address, 200); return name && name !== mail ? name + ' <' + mail + '>' : mail; }).filter(Boolean).join(', ');
const files = (Array.isArray(m.attachmentsInfo) ? m.attachmentsInfo : []).map(f => line(f?.filename ?? f?.name, 120)).filter(Boolean).slice(0, 20).join(', '), sent = Date.parse(e.date ?? '');
const when = Number.isFinite(sent) ? new Date(sent).toLocaleString('de-DE', { timeZone: $now.zoneName, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
// Zitierte Vorgänger bleiben stehen: Hier will jemand den ganzen Zusammenhang lesen.
const plain = tidy(block(m.textContent, 200000)), text = plain || tidy(fromHtml(m.htmlContent)), long = text.length > c.maxTextChars;
const items = [['Von', people(e.from)], ['An', people(e.to)], ['Kopie', people(e.cc)], ['Gesendet', when], ['Anhänge', files], ['Liegt in', hit.address + ' · ' + hit.folder]].filter(([, v]) => v).map(([label, value]) => ({ label, value: value.length > 1500 ? value.slice(0, 1499) + '…' : value }));
return [{ json: { status: 200, body: { version: 1, document: { title: line(e.subject, 300) || 'Ohne Betreff', items, body: long ? text.slice(0, c.maxTextChars) : text, ...(long ? { hint: 'Gekürzt. Die ganze E-Mail steht im Postfach.' } : {}) } } } }];
