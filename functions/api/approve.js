import { db, json, auth } from '../_lib/db.js';

// Nothing the agent proposes becomes real until a person approves it here.
export async function onRequestPost({ request, env }) {
  try {
    const sql = db(env);
    const org = await auth(request, sql);
    if (!org) return json({ error: 'unauthorised' }, 401);
    const body = await request.json().catch(() => ({}));
    const decision = body.decision === 'approve' ? 'approved' : 'rejected';
    if (!body.proposal_id) return json({ error: 'proposal_id required' }, 400);

    const result = await sql.begin(async (tx) => {
      const rows = await tx`select id, message_id, actions, status from orderdesk.proposals
        where id = ${body.proposal_id} and org_id = ${org.id} for update`;
      const p = rows[0];
      if (!p) throw new Error('proposal not found');
      if (p.status !== 'pending') throw new Error('already ' + p.status);

      if (decision === 'rejected') {
        await tx`update orderdesk.proposals set status = 'rejected', decided_at = now() where id = ${p.id}`;
        await tx`insert into orderdesk.audit (org_id, actor, action, detail) values (${org.id}, 'owner', 'proposal_rejected', ${tx.json({ proposal_id: p.id })})`;
        return { status: 'rejected' };
      }

      const a = p.actions || {};
      if (!a.customer_id || !Array.isArray(a.items) || a.items.length === 0) {
        throw new Error('this proposal has no order to create');
      }
      const refRows = await tx`select 'O-' || nextval('orderdesk.order_ref_seq') as ref`;
      const ref = refRows[0].ref;
      const orderRows = await tx`insert into orderdesk.orders (org_id, ref, customer_id, status, total, note, message_id)
        values (${org.id}, ${ref}, ${a.customer_id}, 'confirmed', ${a.total}, ${a.note || ''}, ${p.message_id})
        returning id, ref`;
      const order = orderRows[0];
      for (const it of a.items) {
        await tx`insert into orderdesk.order_items (order_id, sku, qty, price) values (${order.id}, ${it.sku}, ${it.qty}, ${it.price})`;
        await tx`update orderdesk.products set stock = greatest(stock - ${it.qty}, 0) where org_id = ${org.id} and sku = ${it.sku}`;
      }
      await tx`update orderdesk.proposals set status = 'approved', decided_at = now() where id = ${p.id}`;
      await tx`update orderdesk.messages set status = 'done' where id = ${p.message_id}`;
      await tx`insert into orderdesk.audit (org_id, actor, action, detail)
        values (${org.id}, 'owner', 'order_created', ${tx.json({ order: order.ref, proposal_id: p.id, total: a.total })})`;
      return { status: 'approved', order: order.ref };
    });

    return json({ ok: true, ...result });
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
