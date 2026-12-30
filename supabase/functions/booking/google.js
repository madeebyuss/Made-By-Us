// Google Calendar + Meet client. Runs ONLY on the server (Supabase Edge Function). Secrets come from environment variables.
// Needs a Google OAuth client and a refresh token for the business calendar owner. See backend/README.md.
export function createGoogle(env, fetchImpl = fetch) {
  const need = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN', 'GOOGLE_CALENDAR_ID'];
  let token = null, exp = 0;
  const missing = () => need.filter((k) => !env[k]);
  async function accessToken() {
    if (token && Date.now() < exp - 60000) return token;
    const r = await fetchImpl('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: env.GOOGLE_REFRESH_TOKEN, grant_type: 'refresh_token' }) });
    const j = await r.json(); if (!r.ok || !j.access_token) throw new Error('google_auth_failed');
    token = j.access_token; exp = Date.now() + (j.expires_in || 3000) * 1000; return token;
  }
  async function call(path, { method = 'GET', body, query = {} } = {}) {
    const q = new URLSearchParams(query).toString(), url = `https://www.googleapis.com/calendar/v3/${path}${q ? '?' + q : ''}`;
    const r = await fetchImpl(url, { method, headers: { authorization: 'Bearer ' + (await accessToken()), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 204 || r.status === 410) return {};
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error('google_api_' + r.status); return j;
  }
  const cal = () => encodeURIComponent(env.GOOGLE_CALENDAR_ID), meetOf = (e) => e.hangoutLink || e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri || null;
  return {
    configured: () => missing().length === 0, missing,
    async freeBusy(timeMin, timeMax, timeZone) { const j = await call('freeBusy', { method: 'POST', body: { timeMin, timeMax, timeZone, items: [{ id: env.GOOGLE_CALENDAR_ID }] } }); return (j.calendars?.[env.GOOGLE_CALENDAR_ID]?.busy || []).map((b) => ({ start: b.start, end: b.end })); },
    async createEvent({ summary, description, startIso, endIso, attendeeEmail, timezone, requestId }) {
      let e = await call(`calendars/${cal()}/events`, { method: 'POST', query: { conferenceDataVersion: '1', sendUpdates: 'all' }, body: { summary, description, start: { dateTime: startIso, timeZone: timezone }, end: { dateTime: endIso, timeZone: timezone }, attendees: [{ email: attendeeEmail }], conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: 'hangoutsMeet' } } }, reminders: { useDefault: true } } });
      for (let i = 0; i < 3 && !meetOf(e) && e.conferenceData?.createRequest?.status?.statusCode === 'pending'; i++) { await new Promise((r) => setTimeout(r, 800)); e = await call(`calendars/${cal()}/events/${e.id}`, { query: { conferenceDataVersion: '1' } }); }
      return { eventId: e.id, meetUrl: meetOf(e) };
    },
    async updateEvent(eventId, { startIso, endIso, timezone }) { await call(`calendars/${cal()}/events/${encodeURIComponent(eventId)}`, { method: 'PATCH', query: { sendUpdates: 'all' }, body: { start: { dateTime: startIso, timeZone: timezone }, end: { dateTime: endIso, timeZone: timezone } } }); },
    async deleteEvent(eventId) { await call(`calendars/${cal()}/events/${encodeURIComponent(eventId)}`, { method: 'DELETE', query: { sendUpdates: 'all' } }); },
  };
}
