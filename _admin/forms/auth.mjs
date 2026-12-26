import {siteAdmin} from '../../_includes/dust-wave-platform/packages/worker-core/src/passwordless.js';
import {verifyTurnstile} from '../../_includes/dust-wave-platform/packages/worker-core/src/turnstile.js';
import {sha256Hex} from '../../_includes/dust-wave-platform/packages/worker-core/src/crypto.js';
import {renderNoticeHtml} from '../../_includes/dust-wave-platform/packages/worker-core/src/email-notice.js';
import {brand} from './model.mjs';

const owners=env=>[env.ADMIN_EMAIL,env.VENUE_ADMIN_EMAIL].filter(Boolean).map(v=>v.trim().toLowerCase());
export function sessions(env){
  const db=env.INQUIRIES;
  return siteAdmin({cookie:'__Host-zema_admin',origin:env.API_BASE,linkSeconds:900,sessionSeconds:43200,
    owners:owners(env),hasGrant:async email=>!!await db.prepare('SELECT 1 FROM site_grants WHERE email=?').bind(email).first(),
    store:{
      save:(key,row)=>db.prepare('INSERT INTO site_sessions(hash,email,csrf,expires) VALUES(?,?,?,?)').bind(key,row.email,row.csrf,row.expires).run(),
      get:key=>db.prepare('SELECT * FROM site_sessions WHERE hash=?').bind(key).first(),
      remove:key=>db.prepare('DELETE FROM site_sessions WHERE hash=? RETURNING *').bind(key).first()
    },
      list:async()=>(await db.prepare('SELECT email FROM site_grants ORDER BY email').all()).results.map(r=>r.email),
      add:(email,actor)=>db.prepare('INSERT OR IGNORE INTO site_grants VALUES(?,?,?)').bind(email,actor,Date.now()).run(),
      remove:email=>db.batch([
        db.prepare('DELETE FROM site_grants WHERE email=?').bind(email),
        db.prepare('DELETE FROM site_sessions WHERE email=?').bind(email)
      ]),
    site:env.SITE_BASE,siteKey:env.TURNSTILE_SITE_KEY,
    challenge:async (request,proof)=>(await verifyTurnstile(request,env,proof,{action:'zema_admin',expectedHostname:new URL(env.SITE_BASE).hostname})).ok,
    send:(email,token)=>sendLink(env,email,token),
    limit:async (request,kind,address)=>{
      const window=Math.floor(Date.now()/900000);
      const key=await sha256Hex([kind,window,address||request.headers.get('CF-Connecting-IP')||'unknown'].join(':'));
      const hits=await db.prepare(`INSERT INTO site_limits VALUES(?,1,?) ON CONFLICT(bucket)
        DO UPDATE SET hits=hits+1 RETURNING hits`).bind(key,(window+1)*900000).first('hits');
      return hits<=({address:4,start:12,exchange:20})[kind];
    }});
}

export async function cleanSessions(env){
  const db=env.INQUIRIES;
  await db.batch(['site_sessions','site_limits'].map(name=>db.prepare('DELETE FROM '+name+' WHERE expires<=?').bind(Date.now())));
}
async function sendLink(env,email,token){
  const href=env.API_BASE+'/enter/#magic-link='+token;
  const subject='Sign in to '+brand.name;
  const note='Use this link once within 15 minutes. If you didn’t request it, ignore this email.';
  const text=subject+'\n\n'+href+'\n\n'+note;
  const html=renderNoticeHtml(brand,{heading:'Website sign-in',blocks:[{label:'Open dashboard',href},note]});
  const response=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({from:env.FORM_FROM,to:[email],subject,text,html})});
  if(!response.ok || !(await response.json()).id)throw Error('Sign-in mail unavailable');
}
export function account(request,env,ctx){
  return sessions(env).handle(request,task=>ctx.waitUntil(task));
}

export function privatePage(asset,session){
  const headers=new Headers(asset.headers);
  headers.set('Cache-Control','private, no-store');
  headers.set('Referrer-Policy','no-referrer');
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; img-src 'self' https://zemabar.com data:; style-src 'self' 'unsafe-inline' https://zemabar.com; font-src 'self' https://zemabar.com; object-src 'none'");
  if(!session||!asset.ok||!headers.get('Content-Type')?.includes('text/html'))return new Response(asset.body,{status:asset.status,headers});
  for(const h of ['etag','content-length','content-encoding','last-modified'])headers.delete(h);
  return asset.text().then(html=>new Response(html.replace('</head>',`<meta name="csrf" content="${session.csrfToken}"><link rel="stylesheet" href="/entry/account.css"><script type="module" src="/entry/account.js"></script></head>`),{headers}));
}
