import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {zipSync,strToU8} from 'fflate'
import {parseFiles,exportCalendar} from '../src/utils/calendarFiles'

test('recurrence, exceptions, duplicate ZIP entries and inclusive all-day dates',()=>{
 const file=strToU8(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:test-id','DTSTART;VALUE=DATE:20261201','DTEND;VALUE=DATE:20261203','RRULE:FREQ=WEEKLY;COUNT=3','EXDATE;VALUE=DATE:20261208','SUMMARY:Practice','END:VEVENT','END:VCALENDAR',''].join('\r\n'))
 const rows=parseFiles(zipSync({'a.ics':file,'b.ics':file}),true,'2026-12-01','2026-12-31')
 assert.deepEqual(rows.map(x=>x.startIso),['2026-12-01T00:00','2026-12-15T00:00'])
 assert.equal(rows[0].endIso,'2026-12-02T23:59')
 const exported=exportCalendar(rows.map((x,i)=>({...x,id:String(i)})))
 assert.equal(parseFiles(strToU8(exported),false,'2026-12-01','2026-12-31').length,2)
})

test('household isolation, owner-only records and single-use invites',async()=>{
 const db=new PGlite()
 try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create schema storage;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
 grant usage on schema auth,storage to authenticated;
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant select,insert on storage.objects to authenticated;
 insert into auth.users select gen_random_uuid() from generate_series(1,3);
 `)
 const users=(await db.query<{id:string}>('select id from auth.users')).rows
 await db.exec(readFileSync('supabase/migrations/001_households.sql','utf8'))
 await db.exec(readFileSync('supabase/migrations/002_household_access.sql','utf8'))
 await db.exec('set role authenticated')
 const login=async(i:number)=>db.query("select set_config('app.uid',$1,false)",[users[i].id])
 await login(0)
 const h=(await db.query<{id:string}>('select public.start_household() id')).rows[0].id
 await db.exec(`insert into entries(household,kind,id,body) values ('${h}','event','a','{"id":"a"}'),('${h}','bill','b','{"id":"b"}');
 insert into storage.objects values ('family-media','${h}/photo');`)
 const code=(await db.query<{code:string}>('select public.new_invite() code')).rows[0].code
 await login(1)
 await db.query('select public.start_household($1)',[code])
 assert.deepEqual((await db.query('select kind from entries')).rows,[{kind:'event'}])
 assert.equal((await db.query('select * from storage.objects')).rows.length,1)
 await assert.rejects(db.query("insert into entries(household,kind,id,body) values ($1,'bill','x','{\"id\":\"x\"}')",[h]))
 await login(2)
 await assert.rejects(db.query('select public.start_household($1)',[code]))
 await db.query('select public.start_household()')
 assert.equal((await db.query('select * from entries')).rows.length,0)
 assert.equal((await db.query('select * from storage.objects')).rows.length,0)
 assert.equal((await db.query('delete from entries returning id')).rows.length,0)
 await assert.rejects(db.query("insert into entries(household,kind,id,body) values ($1,'event','x','{\"id\":\"x\"}')",[h]))
 }finally{await db.close()}
})
