import { db, json, auth } from '../_lib/db.js';

export async function onRequestGet({ request, env }) {
  try {
    const sql = db(env);
    const org = await auth(request, sql);
    if (!org) return json({ error: 'unauthorised' }, 401);
    const messages = await sql`select id, from_name, from_email, subject, body, status, created_at
      from orderdesk.messages where org_id = ${org.id} order by created_at desc limit 50`;
    const proposals = await sql`select id, message_id, trace, actions, reply, status, created_at
      from orderdesk.proposals where org_id = ${org.id} order by created_at desc limit 50`;
    return json({ messages, proposals });
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
