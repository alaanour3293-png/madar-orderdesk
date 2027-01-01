import { db, json, auth } from '../_lib/db.js';

export async function onRequestGet({ request, env }) {
  try {
    const sql = db(env);
    const org = await auth(request, sql);
    if (!org) return json({ error: 'unauthorised' }, 401);
    const [customers, products, orders, audit] = await Promise.all([
      sql`select id, name, contact, email, terms from orderdesk.customers where org_id = ${org.id} order by name`,
      sql`select sku, name, price, stock from orderdesk.products where org_id = ${org.id} order by sku`,
      sql`select o.id, o.ref, o.status, o.total, o.created_at, c.name as customer from orderdesk.orders o
            left join orderdesk.customers c on c.id = o.customer_id
            where o.org_id = ${org.id} order by o.created_at desc limit 30`,
      sql`select actor, action, detail, created_at from orderdesk.audit where org_id = ${org.id} order by created_at desc limit 30`,
    ]);
    return json({ customers, products, orders, audit });
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
