// Wer ist angemeldet, welche Unternehmensseiten verwaltet das Konto, und darf die App Kennzahlen lesen?
const s = settingsOf(rows('Read Settings')), full = s.mode === 'community', get = (kind, url) => ({ json: { kind, url } });
if (!full) return [get('profile', meUrl(s))];
return [get('profile', meUrl(s)), get('pages', 'https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED&count=20'),
  get('stats', 'https://api.linkedin.com/rest/memberCreatorPostAnalytics?q=me&queryType=IMPRESSION&aggregation=TOTAL')];
