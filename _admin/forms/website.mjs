import {createRemoteJWKSet,jwtVerify} from 'jose';
import {readBoundedJson} from '../../_includes/dust-wave-platform/packages/worker-core/src/response-body.js';
import {check,fields,same,validateVenue} from './validate.mjs';

const issuer='https://token.actions.githubusercontent.com';
const keys=createRemoteJWKSet(new URL('/.well-known/jwks',issuer));
const conflict='The draft or site changed. Reload the editor and check the latest version.';
const token=()=>crypto.randomUUID();
const success=result=>check(result.meta.changes===1,conflict,409);
const current=db=>db.prepare('SELECT * FROM website_draft WHERE id=1').first();
const posted=req=>readBoundedJson(req,65536).catch(()=>null);

export function acceptsJob(claims){
  return claims?.repository_id==='1089024937' && claims.ref==='refs/heads/main' &&
    claims.workflow_ref==='aindaco1/zema-landing/.github/workflows/content.yml@refs/heads/main' &&
    ['schedule','workflow_dispatch'].includes(claims.event_name);
}

export async function publications(request,env){
  const auth=request.headers.get('Authorization')||'';
  check(auth.startsWith('Bearer '),'Unauthorized',401);
  const jwt=await jwtVerify(auth.slice(7),keys,{issuer,audience:env.API_BASE+'/api/forms/publications',
    algorithms:['RS256'],requiredClaims:['exp','sub','repository_id','workflow_ref','ref','event_name']}).catch(()=>null);
  check(acceptsJob(jwt?.payload),'Forbidden',403);
  return release(env.INQUIRIES,request.method==='POST'?await posted(request):undefined);
}

export async function release(db,receipt){
  const row=await current(db);
  if(receipt===undefined)return row?.state==='queued'?
    {revision:row.revision,sha:row.sha,values:JSON.parse(row.data)}:null;
  check(row?.state==='queued'&&receipt?.revision===row.revision,conflict,409);
  const rejected=receipt.rejected===true;
  check(rejected||(/^[a-f0-9]{40}$/.test(receipt.commit)&&/^[a-f0-9]{64}$/.test(receipt.digest)));
  const commit=rejected?null:receipt.commit;
  const [result]=await db.batch([
    db.prepare("UPDATE website_draft SET state=?,digest=?,commit_id=? WHERE id=1 AND state='queued' AND revision=?")
      .bind(rejected?'rejected':'committed',rejected?null:receipt.digest,commit,row.revision),
    db.prepare("UPDATE website_history SET commit_id=(SELECT commit_id FROM website_draft WHERE revision=?) WHERE revision=? AND commit_id IS NULL").bind(row.revision,row.revision)
  ]);
  success(result);
  return {ok:true};
}

export async function website(request,env,actor){
  const op=new URL(request.url).pathname.split('/').at(-1);
  check(request.method==='GET'?op==='open':request.method==='POST'&&['preview','save','discard','publish'].includes(op),'Unknown action.',404);
  const res=await fetch(env.SITE_BASE+'/assets/venue.json',{redirect:'manual',cache:'no-store'});
  check(res.ok,'The website is unavailable.',503);
  const site=await res.json();
  check(/^[a-f0-9]{64}$/.test(site.sha)&&site.values,'Check the public content version.',503);
  return edit(env.INQUIRIES,site,actor,op,op==='open'?null:await posted(request));
}

export async function edit(db,site,actor,op,input){
  const row=await current(db);
  const live=row?.state==='committed'&&site.sha===row.digest;
  const draft=!!row?.data&&!live;
  const stale=draft&&row.sha!==site.sha;
  const locked=draft&&(row.state==='queued'||(row.state==='committed'&&!stale));
  const revision=row?.revision??null;
  const values=draft?JSON.parse(row.data):site.values;
  if(op==='open')return {fields,sha:site.sha,draft,revision,stale,locked,values,state:draft?row.state:'empty'};
  check(input&&input.sha===site.sha&&input.revision===revision&&!locked&&(!stale||op==='discard'),conflict,409);
  if(op==='publish'){
    check(row?.state==='draft'&&row.preview&&row.preview===input.token&&row.reviewer===actor&&
      row.expires>Date.now()&&same(input.values,values),'Preview your saved draft again.',409);
    const [result]=await db.batch([
      db.prepare("UPDATE website_draft SET state='queued',preview=NULL WHERE revision=? AND preview=? AND state='draft'")
        .bind(revision,input.token),
      db.prepare("INSERT OR IGNORE INTO website_history SELECT revision,reviewer,?,sha,NULL FROM website_draft WHERE revision=? AND state='queued' ")
        .bind(Date.now(),revision)
    ]);
    success(result);
  }else{
    const discard=op==='discard';
    check(discard||input.values);
    const next=discard?site.values:validateVenue(input.values,site.values);
    if(op==='preview'){
      let approval=null;
      if(row?.state==='draft'&&same(values,input.values)){
        approval=token();
        success(await db.prepare("UPDATE website_draft SET preview=?,reviewer=?,expires=? WHERE revision=? AND state='draft'")
          .bind(approval,actor,Date.now()+900000,revision).run());
      }
      return {frames:next,token:approval};
    }
    check(discard||op==='save');
    const data=same(next,site.values)?null:JSON.stringify(input.values);
    const args=[token(),site.sha,data,data?'draft':'empty'];
    const statement=row?db.prepare(`UPDATE website_draft SET revision=?,sha=?,data=?,state=?,preview=NULL,
      reviewer=NULL,expires=NULL,digest=NULL,commit_id=NULL WHERE revision=? AND state=?`).bind(...args,revision,row.state):
      db.prepare('INSERT OR IGNORE INTO website_draft(id,revision,sha,data,state) VALUES(1,?,?,?,?)').bind(...args);
    success(await statement.run());
  }
  return edit(db,site,actor,'open');
}
