import postgres from '../../node_modules/postgres/src/cf.js';

export function db(env) {
  return postgres({
      host: env.PGHOST,
      port: Number(env.PGPORT || 5432),
      database: env.PGDATABASE || 'postgres',
      username: env.PGUSER,
      password: env.PGPASSWORD,
      ssl: false,
      prepare: false,
      fetch_types: false,
    max: 1,
    idle_timeout: 2,
    max_lifetime: 20,
    connect_timeout: 15,
  });
}

export const json = (d, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function auth(request, sql) {
  const slug = request.headers.get('x-org') || '';
  const key = request.headers.get('x-key') || '';
  if (!slug || !key) return null;
  const rows = await sql`select id, slug, name, inbound_token from orderdesk.orgs where slug = ${slug} and access_key = ${key} limit 1`;
  return rows[0] || null;
}
