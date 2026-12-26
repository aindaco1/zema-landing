import {website,publications} from './website.mjs';
import {account,sessions,cleanSessions,privatePage} from './auth.mjs';
import { verifyTurnstile } from '../../_includes/dust-wave-platform/packages/worker-core/src/turnstile.js';
import { readBoundedJson } from '../../_includes/dust-wave-platform/packages/worker-core/src/response-body.js';
import { sha256Hex } from '../../_includes/dust-wave-platform/packages/worker-core/src/crypto.js';
import { outboxRetryDelayMs, stableOutboxStringify } from '../../_includes/dust-wave-platform/packages/worker-core/src/outbox.js';
import { normalizeRecipients, recipientLimit } from '../../_includes/dust-wave-platform/packages/form-core/src/contract.js';
import { valid, project, validate, notice } from './model.mjs';

const retention = 90*86400000;
const json = (body,status=200,headers={}) => Response.json(body, {status,headers:{
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers
}});
const fail = (error,status=400) => json({error},status);
const review = env => env.MODE === 'review' && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.SITE_BASE) && !!env.SESSION;
async function read(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||'')) return null;
  return readBoundedJson(request,32768).catch(()=>null);
}

async function authorized(request,env) {
  if (review(env)) return request.headers.get('Cookie')?.split(/;\s*/).includes('venue_review='+env.SESSION);
  return (await sessions(env).authorize(request))?.email;
}

async function media(request,env){
  const session=await sessions(env).authorize(request);
  if(!session)return fail('unauthorized',401);
  if(!env.MEDIA_GATEWAY_KEY||!env.MEDIA_ADMIN)return fail('unavailable',503);
  const url=new URL(request.url);
  url.pathname=url.pathname.replace('/admin/media/','/admin/');
  const headers=new Headers({'X-Zema-Gateway':env.MEDIA_GATEWAY_KEY,'X-Zema-Actor':session.email});
  for(const name of ['Content-Type','Origin','Accept'])if(request.headers.has(name))headers.set(name,request.headers.get(name));
  const upstream=await env.MEDIA_ADMIN.fetch(new Request(url,{headers,method:request.method,body:request.body,redirect:'manual'}));
  return privatePage(upstream,session);
}

async function admin(request,env) {
  if (!await authorized(request,env)) return fail('unauthorized',401);
  const db = env.INQUIRIES;
  const config = await db.prepare('SELECT * FROM config WHERE id=1').first();
  if (request.method === 'GET') {
    const current = await db.prepare('SELECT definition FROM versions WHERE revision=?').bind(config.live).first();
    const {results} = await db.prepare(`SELECT created,payload,version,
      (SELECT json_group_array(json_object('recipient',recipient,'state',state))
        FROM inquiry_mail WHERE entry=inquiries.id) AS mail
      FROM inquiries WHERE created>? ORDER BY created DESC LIMIT 50`).bind(Date.now()-retention).all();
    return json({...config,draft:JSON.parse(config.draft),recipients:JSON.parse(current.definition).recipients,
      entries:results.map(row=>({...row,payload:JSON.parse(row.payload),mail:JSON.parse(row.mail)}))});
  }
  const {operation,revision,draft} = await read(request)||{};
  if (revision !== config.revision) return fail('form_changed',409);
  if (!['publish','save','pause','resume'].includes(operation)) return fail('unknown_action');
  const edit = ['publish','save'].includes(operation);
  if (edit) {
    const recipients=normalizeRecipients(draft?.recipients);
    if (!recipients) return fail('invalid_recipients',422);
    draft.recipients=recipients;
    if (!valid(draft)) return fail('invalid_fields',422);
  }
  const next = revision+1, data = edit ? JSON.stringify(draft) : config.draft;
  const queries = [];
  if (operation === 'publish') queries.push(db.prepare('INSERT INTO versions SELECT ?,?,? FROM config WHERE revision=?')
    .bind(next,data,Date.now(),revision));
  queries.push(db.prepare('UPDATE config SET revision=?,draft=?,live=?,paused=? WHERE id=1 AND revision=?')
    .bind(next,data,operation === 'publish'?next:config.live,edit?config.paused:Number(operation==='pause'),revision));
  const result = await db.batch(queries);
  return result.at(-1).meta.changes ? json({ok:true}) : fail('form_changed',409);
}

async function intake(request,env,ctx) {
  const db = env.INQUIRIES, local = review(env);
  if (!local && (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY || !env.RESEND_API_KEY || !env.FORM_FROM ||
      !env.INQUIRY_LIMIT || env.SITE_BASE !== 'https://zemabar.com')) return fail('unavailable',503);
  const row = await db.prepare('SELECT live,definition FROM config JOIN versions ON live=versions.revision WHERE paused=0').first();
  if (!row) return fail('closed',410);
  const form = JSON.parse(row.definition);
  if (request.method === 'GET') return json({...project(form),version:row.live,simulate:local,siteKey:env.TURNSTILE_SITE_KEY||''});
  if (!local && !(await env.INQUIRY_LIMIT.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'})).success)
    return fail('rate_limited',429);
  const data = await read(request);
  if (!data || data.trap !== '' || typeof data.token !== 'string' || !data.token.trim() ||
    typeof data.receipt !== 'string' || !/^[a-f0-9-]{36}$/.test(data.receipt) || !Number.isSafeInteger(data.version) ||
    Object.keys(data).some(k=>!['receipt','token','answers','version','trap'].includes(k))) return fail('invalid');
  const {receipt,version,answers,token} = data;
  const fingerprint = await sha256Hex(stableOutboxStringify({version,answers}));
  async function previous() {
    const found = await db.prepare('SELECT fingerprint FROM inquiries WHERE id=?').bind(receipt).first();
    if (found) return found.fingerprint === fingerprint ? json({ok:true}) : fail('changed',409);
  }
  const existing = await previous();
  if (existing) return existing;
  if (version !== row.live) return fail('changed',409);
  const {values,invalid} = validate(form,answers);
  if (invalid.length) return json({invalid},422);
  const result = local ? {ok: token === 'review'} :
    await verifyTurnstile(request,env,token,{action:'inquiry',expectedHostname:new URL(env.SITE_BASE).hostname});
  if (!result.ok) return await previous() || fail('verification',result.status||400);
  const payload = {from:env.FORM_FROM,...notice(form,values)};
  const now = Date.now();
  const statements = [db.prepare(`INSERT INTO inquiries(id,version,created,fingerprint,payload,challenge)
    SELECT ?,?,?,?,?,? FROM config WHERE live=? AND paused=0 ON CONFLICT DO NOTHING`)
    .bind(receipt,version,now,fingerprint,JSON.stringify(payload),local?null:await sha256Hex(token.trim()),version)];
  for (const address of form.recipients) {
    statements.push(db.prepare(`INSERT INTO inquiry_mail(entry,recipient,state,due)
      SELECT id,?,?,? FROM inquiries WHERE id=? AND fingerprint=? AND version=? ON CONFLICT DO NOTHING`)
      .bind(address,local?'preview':'pending',now,receipt,fingerprint,version));
  }
  const [saved] = await db.batch(statements);
  if (!saved.meta.changes) return await previous() || fail('changed',409);
  if (!local) ctx.waitUntil(dispatch(env));
  return json({ok:true},201);
}

// No network transport is available in the local review. Store one immutable
// message per inquiry, including labels as published at the time of submission.
export async function dispatch(env, send=fetch) {
  if (review(env) || !env.RESEND_API_KEY || env.SITE_BASE!=='https://zemabar.com') return;
  const db = env.INQUIRIES;
  for (let i=0;i<recipientLimit;i++) {
    const now = Date.now();
    const job = await db.prepare(`UPDATE inquiry_mail SET attempts=attempts+1,due=? WHERE rowid=
      (SELECT rowid FROM inquiry_mail WHERE state='pending' AND due<=? ORDER BY due LIMIT 1) RETURNING *`)
      .bind(now+90000,now).first();
    if (!job) return;
    const row = await db.prepare(`SELECT i.payload,i.created,v.definition FROM inquiries i, config c
      JOIN versions v ON v.revision=c.live WHERE i.id=?`).bind(job.entry).first();
    if (!row) continue;
    const current = normalizeRecipients(JSON.parse(row.definition).recipients);
    let state = 'review';
    if (!current?.includes(job.recipient)) state='cancelled';
    else if (row.created>now-23*3600000 && job.attempts<=8) {
      const key = await sha256Hex(job.entry+'/'+job.recipient);
      const body = JSON.stringify({...JSON.parse(row.payload),to:[job.recipient]});
      try {
        const response = await send('https://api.resend.com/emails',{method:'POST',redirect:'manual',
          headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'venue/'+key},
          signal:AbortSignal.timeout(10000),body});
        if (response.ok && (await readBoundedJson(response,16384)).id) state='accepted';
        else if (response.status===429 || response.status>=500) state='pending';
      } catch { state='pending'; }
    }
    await db.prepare('UPDATE inquiry_mail SET state=?,due=? WHERE entry=? AND recipient=? AND attempts=?')
      .bind(state,now+outboxRetryDelayMs(null,job.attempts),job.entry,job.recipient,job.attempts).run();
  }
}

export default {
  async scheduled(event,env) {
    await env.INQUIRIES.prepare('DELETE FROM inquiries WHERE created<=?').bind(Date.now()-retention).run();
    await dispatch(env);
    await cleanSessions(env);
  },
  async fetch(request,env,ctx) {
    try {
      const {pathname,origin} = new URL(request.url);
      const source=request.headers.get('Origin');
      const local=review(env);
      if (origin!==(env.API_BASE || env.SITE_BASE)) return fail('origin',403);
      // GitHub Pages hosts the public embed. Only its exact origin may submit.
      if (pathname==='/api/forms/inquiry') {
        if ((source && source!==env.SITE_BASE) || (request.method!=='GET' && source!==env.SITE_BASE))
          return fail('origin',403);
        const headers={'Access-Control-Allow-Origin':env.SITE_BASE,'Vary':'Origin'};
        if (request.method==='OPTIONS') return new Response(null,{status:204,headers:{...headers,
          'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type'}});
        if (!['GET','POST'].includes(request.method)) return fail('method',405);
        const response=await intake(request,env,ctx);
        for (const [name,value] of Object.entries(headers)) response.headers.set(name,value);
        return response;
      }
      if(!local){
        if(pathname.startsWith('/v1/admin/'))return await account(request,env,ctx);
        if(request.method==='GET'&&['/enter/','/entry/account.css','/entry/account.js','/entry/login.css'].includes(pathname)){
          const url=new URL(request.url);
          if(pathname==='/enter/')url.pathname='/entry/enter.html';
          return privatePage(await env.ASSETS.fetch(new Request(url)));
        }
        if(pathname.startsWith('/admin/media/'))return await media(request,env);
      }
      const queue=pathname==='/api/forms/publications';
      if (!local && (queue || pathname.startsWith('/admin/forms/website/api/'))) {
        if (!['GET','POST'].includes(request.method)) return fail('method',405);
        if (request.method==='POST' && (queue?source:source!==origin)) return fail('origin',403);
        try {
          if(queue)return json(await publications(request,env));
          const actor=await authorized(request,env);
          if(!actor)return fail('unauthorized',401);
          return json(await website(request,env,actor));
        } catch(error) {
          if(error.status)return json({message:error.message},error.status);
          throw error;
        }
      }
      if (request.method==='POST' && source!==origin) return fail('origin',403);
      if (!['GET','POST'].includes(request.method) && !(request.method==='HEAD' && !pathname.startsWith('/api/'))) return fail('method',405);
      if (pathname==='/api/forms/review' && review(env) && request.method==='POST')
        return json({ok:true},200,{'Set-Cookie':'venue_review='+env.SESSION+'; HttpOnly; SameSite=Strict; Path=/api/forms/admin'});
      if (local && env.VENUE_REVIEW && pathname.startsWith('/api/forms/admin/website/')) {
        if (!await authorized(request,env)) return fail('unauthorized',401);
        const data=request.method==='POST'?await readBoundedJson(request,65536).catch(()=>null):undefined;
        if (request.method==='POST'&&!data)return fail('invalid',422);
        return env.VENUE_REVIEW.fetch(new Request(request.url,{method:request.method,body:JSON.stringify(data)}));
      }
      if (pathname===(local?'/api/forms/admin':'/admin/forms/api')) return await admin(request,env);
      if (request.method!=='POST' && env.ASSETS) {
        if (local) return env.ASSETS.fetch(request);
        if (!pathname.startsWith('/admin/forms/')) return fail('unauthorized',401);
        const session=await sessions(env).authorize(request);
        if (!session)return request.headers.get('Accept')?.includes('text/html')?
          Response.redirect(env.SITE_BASE+'/admin/',302):fail('unauthorized',401);
        const url=new URL(request.url);
        if (pathname==='/admin/forms/') url.pathname+='admin.html';
        if (pathname==='/admin/forms/website/') url.pathname='/admin/forms/venue.html';
        const asset=await env.ASSETS.fetch(new Request(url,request));
        return await privatePage(asset,session);
      }
      return fail('not_found',404);
    } catch { return fail('unavailable',503); }
  }
};
