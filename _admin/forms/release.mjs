// Only the protected main-branch publication workflow can fetch approvals.
import {execFileSync} from 'node:child_process';
import {appendFileSync,readFileSync,writeFileSync} from 'node:fs';
import {documentFor,revise} from './venue.mjs';
import {check} from './validate.mjs';
const api='https://zema-forms.jogo.workers.dev/api/forms/publications';
const path='_data/frames.yml';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
async function request(receipt){
  const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience',api);
  const id=await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
  check(id.ok,'Could not obtain job identity.');
  const {value}=await id.json();
  const res=await fetch(api,{method:receipt?'POST':'GET',redirect:'error',
    headers:{Authorization:'Bearer '+value,'Content-Type':'application/json'},
    body:JSON.stringify(receipt)});
  check(res.ok,'Could not exchange publication receipt.');
  return res.json();
}
const change=await request();
if(change){
  const {revision,sha,values}=change;
  check(/^[a-f0-9-]{36}$/.test(revision));
  const message='content: publish venue revision '+revision;
  // A push can succeed even if the response is lost. Recover its receipt.
  let commit=git('log','-1','--format=%H','--fixed-strings','--grep='+message,'--',path);
  if(!commit){
    const row=documentFor(readFileSync(path,'utf8'));
    let source;
    try{
      check(row.sha===sha,'Venue source changed.',409);
      source=revise(row,values);
      check(source!==row.source,'Empty change.');
    }catch(error){
      if(error.status)await request({revision,rejected:true});
      throw Error('Reopen the venue draft and check the fields.');
    }
    writeFileSync(path,source);
    git('add','--',path);
    git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m',message,'--',path);
    git('push','origin','HEAD:main');
    commit=git('rev-parse','HEAD');
  }
  const digest=documentFor(execFileSync('git',['show',commit+':'+path],{encoding:'utf8'})).sha;
  await request({revision,commit,digest});
  appendFileSync(process.env.GITHUB_OUTPUT,'published=true\n');
}
