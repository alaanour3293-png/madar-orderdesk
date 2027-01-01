import { db, json, auth } from '../_lib/db.js';

const SYS = `You are the order desk for a wholesale distributor. You read one customer message and prepare work for a human to approve.

Available read tools (one JSON object per turn):
{"thought":"why","tool":"find_customer","args":{"name":"..."}}
{"thought":"why","tool":"list_products","args":{"query":"..."}}
When you have everything, propose the work:
{"thought":"why","tool":"propose","args":{"customer_id":"uuid","items":[{"sku":"...","qty":2}],"note":"terms or handling note","reply":"the reply to send the customer"}}

Rules:
- Never invent a customer, product, SKU, price or stock number. Look them up.
- If the customer is unknown, do not propose an order: propose with customer_id null, empty items, and a reply asking for their account details.
- If the message is a question rather than an order, propose with empty items and a reply that answers it from the records.
- If stock is short, order what is available and say in the reply what is short.
- The reply is short, plain, human, and states only facts you verified.
- JSON only. No markdown, no commentary outside the JSON.`;

function parseJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{'); const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

function readTool(name, args, ctx) {
  const q = String(args?.name || args?.query || '').toLowerCase().trim();
  if (name === 'find_customer') {
    const hits = ctx.customers.filter(c =>
      c.name.toLowerCase().includes(q) || (c.contact || '').toLowerCase().includes(q) || (c.email || '').toLowerCase().includes(q));
    return hits.length ? { ok: true, customers: hits } : { ok: false, error: 'no customer matched', known: ctx.customers.map(c => c.name) };
  }
  if (name === 'list_products') {
    const hits = ctx.products.filter(p => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || q.includes(p.sku.toLowerCase()));
    return hits.length ? { ok: true, products: hits } : { ok: false, error: 'no product matched', catalog: ctx.products.map(p => p.sku + ' ' + p.name) };
  }
  return { ok: false, error: 'unknown tool' };
}

export async function onRequestPost({ request, env }) {
  try {
    const sql = db(env);
    const org = await auth(request, sql);
    if (!org) return json({ error: 'unauthorised' }, 401);
    const body = await request.json().catch(() => ({}));
    let msg;
    if (body.message_id) {
      const rows = await sql`select id, from_name, from_email, subject, body from orderdesk.messages where id = ${body.message_id} and org_id = ${org.id}`;
      msg = rows[0];
    }
    if (!msg) return json({ error: 'message not found' }, 404);

    const customers = await sql`select id, name, contact, email, terms from orderdesk.customers where org_id = ${org.id}`;
    const products = await sql`select sku, name, price, stock from orderdesk.products where org_id = ${org.id}`;
    const ctx = { customers, products };

    const messages = [
      { role: 'system', content: SYS },
      { role: 'user', content: `Records:\n${JSON.stringify({ customers, products })}\n\nMessage from ${msg.from_name || 'unknown'} <${msg.from_email || ''}>:\n"""${msg.body}"""\n\nYour first JSON:` },
    ];

    const trace = [];
    let proposal = null;
    for (let step = 1; step <= 5; step++) {
      const out = await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', { messages, max_tokens: 600, temperature: 0.1 });
      const raw = out?.choices?.[0]?.message?.content;
      const text = typeof raw === 'string' && raw ? raw : JSON.stringify(out?.response ?? '');
      const act = parseJson(text);
      if (!act || !act.tool) { trace.push({ step, tool: 'stop', note: 'model returned no tool call' }); break; }
      if (act.tool === 'propose') {
        proposal = act.args || {};
        trace.push({ step, thought: act.thought || '', tool: 'propose', args: proposal });
        break;
      }
      const result = readTool(act.tool, act.args, ctx);
      trace.push({ step, thought: act.thought || '', tool: act.tool, args: act.args || {}, result });
      messages.push({ role: 'assistant', content: JSON.stringify(act) });
      messages.push({ role: 'user', content: `Tool result: ${JSON.stringify(result)}\nNext JSON:` });
    }

    if (!proposal) return json({ error: 'the agent did not reach a proposal', trace }, 502);

    // Validate the proposal against the records before storing it.
    const cust = proposal.customer_id ? customers.find(c => c.id === proposal.customer_id) : null;
    const items = Array.isArray(proposal.items) ? proposal.items : [];
    const lines = [];
    for (const it of items) {
      const p = products.find(x => x.sku === it.sku);
      if (!p) continue;
      const qty = Math.min(Number(it.qty) || 0, p.stock);
      if (qty <= 0) continue;
      lines.push({ sku: p.sku, name: p.name, qty, price: Number(p.price) });
    }
    const total = Math.round(lines.reduce((s, l) => s + l.qty * l.price, 0) * 100) / 100;
    const actions = {
      customer_id: cust ? cust.id : null,
      customer_name: cust ? cust.name : null,
      items: lines,
      total,
      note: proposal.note || '',
    };

    const rows = await sql`insert into orderdesk.proposals (org_id, message_id, trace, actions, reply)
      values (${org.id}, ${msg.id}, ${sql.json(trace)}, ${sql.json(actions)}, ${proposal.reply || ''})
      returning id, status, created_at`;
    await sql`update orderdesk.messages set status = 'triaged' where id = ${msg.id}`;
    await sql`insert into orderdesk.audit (org_id, actor, action, detail)
      values (${org.id}, 'agent', 'proposal_created', ${sql.json({ proposal_id: rows[0].id, message_id: msg.id, total })})`;

    return json({ proposal: { id: rows[0].id, trace, actions, reply: proposal.reply || '', status: rows[0].status } });
  } catch (e) {
    return json({ error: String((e && e.message) || e) }, 500);
  }
}
