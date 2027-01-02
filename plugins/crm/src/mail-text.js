// Lesbarer Text einer E-Mail, auch aus HTML (Plugin crm).
const entity = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', euro: '€' };
const code = n => { try { return String.fromCodePoint(n); } catch { return ' '; } };
const fromHtml = h => String(h ?? '').slice(0, 200000).replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&#(\d+);/g, (m, n) => code(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => code(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => entity[n] ?? ' ');
const tidy = t => t.slice(0, 200000).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
