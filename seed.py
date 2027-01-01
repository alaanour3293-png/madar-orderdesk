import psycopg2, secrets, sys, time
pw=open('/home/sandbox/.vault/supabase-throwaway-build-verify-db-password-dd1cb9/password').read().strip()
ref='ervdhpyewlwdmfsxhzhz'
def connect():
    for h in ['aws-0-eu-west-1.pooler.supabase.com','aws-1-eu-west-1.pooler.supabase.com']:
        try:
            return psycopg2.connect(host=h,port=6543,user='postgres.'+ref,password=pw,dbname='postgres',connect_timeout=10,sslmode='require'), h
        except Exception as e:
            last=e
    raise last
conn,host=connect()
print('CONNECTED via',host)
cur=conn.cursor()
cur.execute(open('schema.sql').read()); conn.commit(); print('schema applied')
cur.execute("select count(*) from orderdesk.orgs"); n=cur.fetchone()[0]
if n==0:
    key='nw-'+secrets.token_hex(4)
    tok='in-'+secrets.token_hex(8)
    cur.execute("insert into orderdesk.orgs (slug,name,access_key,inbound_token) values (%s,%s,%s,%s) returning id",
                ('northwind','Northwind Industrial Supply',key,tok))
    org=cur.fetchone()[0]
    cur.execute("""insert into orderdesk.customers (org_id,name,contact,email,terms) values
      (%s,'Vega Manufacturing','Dana Whitfield','dana@vegamfg.com','net 45'),
      (%s,'Harbor Machine Works','Priya Raman','priya@harbormw.com','prepaid'),
      (%s,'Cascade Pumps','Tom Reyes','tom@cascadepumps.com','net 30')""",(org,org,org))
    cur.execute("""insert into orderdesk.products (org_id,sku,name,price,stock) values
      (%s,'PS14-SEAL-02','Mechanical seal kit PS14',84.50,12),
      (%s,'PS14-BRG-11','Bearing set PS14',132.00,4),
      (%s,'PS14-STR-07','Strainer element PS14',21.75,40),
      (%s,'VLV-2IN-BR','2 inch brass valve',58.40,0)""",(org,org,org,org))
    cur.execute("""insert into orderdesk.messages (org_id,from_name,from_email,subject,body,source) values
      (%s,'Dana Whitfield','dana@vegamfg.com','Order','Hi, this is Dana at Vega. Can we get 4 seal kits and 2 bearing sets? Same terms as usual please.','email'),
      (%s,'Priya Raman','priya@harbormw.com','Valves','Do you have 3 of the 2 inch brass valves? We can prepay today.','email')""",(org,org))
    conn.commit()
    print('SEED_KEY',key); print('SEED_TOKEN',tok)
else:
    cur.execute("select slug, access_key, inbound_token from orderdesk.orgs limit 1"); print('EXISTING', cur.fetchone())
conn.close()
