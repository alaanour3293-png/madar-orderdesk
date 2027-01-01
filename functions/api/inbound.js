import { db, json } from '../_lib/db.js';

// Email-in path: the pilot's mailbox forwards to a worker/relay that POSTs here.
// Auth is the per-organisation inbound token, not the user access key.
export async function onRequestPost({ request, env }) {
  try {
    const sql = db(env);
    const body = await request.json().catch(() => ({}));
    const token = body.token || request.headers.get('x-inbound-token') || '';
    if (!token) return json({ error: 'missing token' }, 401);
    const orgs = await sql`select id from orderdesk.orgs where inbound_token = ${token} limit 1`;
    if (!orgs[0]) return json({ error: 'unknown token' }, 401);
    const text = String(body.text || body.body || '').slice(0, 8000);
    if (!text.trim()) return json({ error: 'empty message' }, 400);
    const rows = await sql`insert into orderdesk.messages (org_id, from_name, from_email, subject, body, source)
      values (${orgs[0].id}, ${body.from_name || null}, ${body.from_email || null}, ${body.subject || null}, ${text}, ${body.source || 'email'})
      returning id, created_at`;
    await sql`insert into orderdesk.audit (org_id, actor, action, detail) values (${orgs[0].id}, 'system', 'message_received', ${sql.json({ id: rows[0].id, from: body.from_email || null })})`;
    return json({ ok: true, message_id: rows[0].id });
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
