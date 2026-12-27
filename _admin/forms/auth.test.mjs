import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import worker from './worker.mjs';

import {documentFor} from './venue.mjs';
import {starter} from './model.mjs';

test('both owners can grant and revoke, access is isolated, and Turnstile alone never signs in',async t=>{
  const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,workers:[{
    name:'review-auth',modules:true,script:'export default {fetch(){return new Response()}}',
    compatibilityDate:'2026-08-28',d1Databases:['TEST']
  }]}));
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('TEST');
  const sql=readFileSync(new URL('auth.sql',import.meta.url),'utf8');
  await db.batch(sql.split(';').filter(s=>s.trim()).map(s=>db.prepare(s)));
  const websiteSql=readFileSync(new URL('website.sql',import.meta.url),'utf8');
  await db.batch(websiteSql.split(';').filter(s=>s.trim()).map(s=>db.prepare(s)));
  const schema=readFileSync(new URL('schema.sql',import.meta.url),'utf8');
  const data=JSON.stringify(starter());
  await db.batch([...schema.split(';').filter(s=>s.trim()).map(s=>db.prepare(s)),
    db.prepare('INSERT INTO config VALUES(1,1,?,1,0)').bind(data),
    db.prepare('INSERT INTO versions VALUES(1,?,?)').bind(data,Date.now())]);
  const {sha,values}=documentFor(readFileSync('_data/frames.yml','utf8'));
  const origin='https://dashboard.example.test',site='https://public.example.test';
  const owners=['first@example.test','second@example.test'];
  let mail,proof=true,media;
  const tasks=[];
  const env={API_BASE:origin,SITE_BASE:site,INQUIRIES:db,ADMIN_EMAIL:owners[0],VENUE_ADMIN_EMAIL:owners[1],
    FORM_FROM:'sender@example.test',LOGIN_FROM:'sender@example.test',RESEND_API_KEY:'test',
    EMAIL:{send:async payload=>{mail=payload;return {messageId:'mock'};}},
    TURNSTILE_SECRET_KEY:'test',TURNSTILE_SITE_KEY:'public-test',
    ASSETS:{fetch:async()=>new Response('<head></head>',{headers:{'content-type':'text/html'}})},
    MEDIA_GATEWAY_KEY:'internal',MEDIA_ADMIN:{fetch:async r=>{media=r;return Response.json({ok:true});}}};
  const ctx={waitUntil:p=>tasks.push(p)};
  const real=globalThis.fetch;
  t.after(()=>{globalThis.fetch=real;});
  globalThis.fetch=async(url,options)=>{
    if(url===site+'/assets/venue.json'){
      assert.equal(options.redirect,'manual');
      return Response.json({sha,values});
    }
    if(String(url).includes('siteverify'))return Response.json({success:proof,action:'zema_admin',hostname:'public.example.test'});
    if(String(url).includes('api.resend.com')){
      assert.equal(options.redirect,'manual');
      mail=JSON.parse(options.body);
      return Response.json({id:'mock'});
    }
    throw Error('Unexpected network request');
  };
  const call=(path,data,session={},source=site)=>worker.fetch(new Request(origin+path,{
    method:data?'POST':'GET',body:JSON.stringify(data),headers:{'Content-Type':'application/json',Origin:source,...session}}),env,ctx);
  const link=async email=>{
    mail=null;
    const r=await call('/v1/admin/auth/start',{email,turnstileToken:'test'},{},site);
    await Promise.all(tasks);
    return r;
  };
  const signIn=async email=>{
    assert.equal((await link(email)).status,200);
    assert.ok(mail.text.includes(site+'/admin/#magic-link='));
    assert.ok(mail.html.includes('background-color:#e26177'));
    assert.equal(mail.html.match(/href="([^"]+)"/g).length,1);
    assert.ok(mail.html.includes('href="'+mail.text.split('\n\n')[1]+'"'));
    assert.ok(mail.html.includes(mail.subject));
    const token=mail.text.match(/#magic-link=(\S+)/)[1];
    const exchange=()=>call('/v1/admin/auth/exchange',{token});
    const res=await exchange();
    assert.equal(res.status,200);
    assert.equal((await exchange()).status,401);
    assert.equal(res.headers.get('set-cookie'),null);
    const {sessionToken,csrfToken}=await res.json();
    return {Authorization:'Bearer '+sessionToken,'x-dustwave-csrf':csrfToken};
  };
  const old=await worker.fetch(new Request(origin+'/enter/'),env,ctx);
  assert.equal(old.status,302);
  assert.equal(old.headers.get('location'),site+'/admin/');
  const pre=await worker.fetch(new Request(origin+'/v1/admin/auth/exchange',{method:'OPTIONS',headers:{Origin:site}}),env,ctx);
  assert.equal(pre.status,204);
  assert.match(pre.headers.get('access-control-allow-headers'),/authorization/);
  proof=false;
  assert.equal((await link(owners[0])).status,400);
  assert.equal(mail,null);
  proof=true;
  const user='editor@example.test',path='/v1/admin/users';
  assert.equal((await link(user)).status,200);
  assert.equal(mail,null);
  assert.equal((await call(path)).status,401);
  for(const email of owners){
    const session=await signIn(email);
    const opened=await call('/admin/forms/website/api/open',undefined,session);
    assert.equal(opened.status,200);
    assert.equal((await opened.json()).sha,sha);
    const add={op:'add',email:user};
    assert.equal((await call(path,add,{Authorization:session.Authorization})).status,401);
    assert.equal((await call(path,add,session,origin)).status,403);
    assert.equal((await call(path,add,session)).status,200);
    const editor=await signIn(user);
    assert.equal((await call(path,add,editor)).status,403);
    const inquiry=await call('/admin/forms/api',undefined,editor);
    assert.equal(inquiry.status,200);
    const {draft,revision}=await inquiry.json();
    assert.equal((await call('/admin/forms/api',{operation:'save',draft,revision},editor)).status,200);
    const endpoint='/admin/forms/website/api/';
    if(email===owners[0]){
      const input={sha,revision:null,values:structuredClone(values)};
      input.values.intro.title='Private review';
      const saved=await call(endpoint+'save',input,editor);
      assert.equal(saved.status,200);
      input.revision=(await saved.json()).revision;
      const review=await call(endpoint+'preview',input,editor);
      assert.equal(review.status,200);
      input.token=(await review.json()).token;
      assert.ok(input.token);
      assert.equal((await call(endpoint+'publish',input,session)).status,409);
      assert.equal((await call(endpoint+'publish',input,editor)).status,200);
    }
    const me=await call('/v1/admin/session',undefined,editor);
    assert.equal(me.headers.get('Access-Control-Allow-Origin'),site);
    assert.equal((await me.json()).email,user);
    assert.equal((await call('/v1/admin/session',undefined,editor,origin)).status,403);
    assert.equal((await call('/admin/media/api/slots',undefined,editor)).status,200);
    assert.equal(media.headers.get('x-zema-actor'),user);
    assert.equal(media.headers.get('Cookie'),null);
    assert.equal(media.headers.get('Authorization'),null);
    assert.equal((await call('/admin/media/api/uploads',{},editor)).status,200);
    assert.equal(media.headers.get('Origin'),origin);
    assert.equal((await call('/admin/media/api/uploads',{},editor,origin)).status,403);
    assert.equal((await call('/admin/media/api/slots')).status,401);
    assert.equal((await call(path,{op:'remove',email:user},session)).status,200);
    assert.equal((await call(path,undefined,editor)).status,401);
    assert.equal((await call(endpoint+'open',undefined,editor)).status,401);
    assert.equal((await call('/v1/admin/logout',{},session)).status,200);
    assert.equal((await call(path,undefined,session)).status,401);
  }
});
