import { db, json, auth } from '../_lib/db.js';

export async function onRequestPost({ request, env }) {
  try {
    const sql = db(env);
    const org = await auth(request, sql);
    if (!org) return json({ error: 'Wrong organisation or access key.' }, 401);
    return json({ ok: true, org: { slug: org.slug, name: org.name, inbound_token: org.inbound_token } });
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
