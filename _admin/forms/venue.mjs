import {fields,check,same,validateVenue} from './validate.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,mkdirSync,renameSync,writeFileSync} from 'node:fs';
import {cp,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseDocument,stringify} from 'yaml';
const read=path=>readFileSync(path,'utf8');
// The schema projects only editable data and read-only media references.
// Hidden service values, official marks and future keys stay in the document.
function project(fields,data){
  return Object.fromEntries(fields.filter(f=>Object.hasOwn(data,f.name)).map(f=>{
    const v=data[f.name];
    return [f.name,!f.fields?v:f.list?v.map(obj=>project(f.fields,obj)):project(f.fields,v)];
  }));
}
export function documentFor(source){
  const doc=parseDocument(source);
  check(!doc.errors.length,'Check venue YAML.');
  const data=doc.toJS({maxAliasCount:0});
  return {source,doc,values:project(fields,data),sha:createHash('sha256').update(source).digest('hex')};
}

export function revise(row,values){
  if(same(row.values,values))return row.source;
  const next=validateVenue(values,row.values);
  const changes=[];
  function patch(node,old,value){
    if(same(old,value))return;
    if(Array.isArray(value)&&old.length===value.length){
      value.forEach((v,i)=>patch(node.items[i],old[i],v));return;
    }
    if(value&&typeof value==='object'&&!Array.isArray(value)){
      for(const key of Object.keys(value))patch(node.get(key,true),old[key],value[key]);
      return;
    }
    if(Array.isArray(value))check(same(node.toJSON(),old),'Review extra list fields in source before changing the list length.');
    const [start,end]=node.range;
    let text=JSON.stringify(value);
    if(Array.isArray(value)){
      const indent=start-row.source.lastIndexOf('\n',start)-1;
      text=stringify(value,{lineWidth:0,defaultStringType:'QUOTE_DOUBLE',defaultKeyType:'PLAIN'}).trimEnd()
        .replaceAll('\n','\n'+' '.repeat(indent));
    }
    if(row.source[end-1]==='\n')text+='\n';
    changes.push({start,end,text});
  }
  patch(row.doc.contents,row.values,next);
  let source=row.source;
  for(const {start,end,text} of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,start)+text+source.slice(end);
  check(same(documentFor(source).values,next),'Some fields cannot be changed safely.');
  try{
    execFileSync(process.execPath,['scripts/validate-content.js','--draft'],{input:source,stdio:'pipe',timeout:10000});
  }catch(err){throw Object.assign(new Error(err.stderr?.toString().split('\n')[1]||'Review the venue fields.'),{status:422});}
  return source;
}

async function render(source){
  const folder=await realpath(await mkdtemp(join(tmpdir(),'zema-site-')));
  try{
    for(const path of ['_data','_includes','_layouts','index.html']){
      await cp(path,join(folder,path),{recursive:true,filter:p=>!p.includes('dust-wave-platform')});
    }
    await writeFile(join(folder,'_data/frames.yml'),source);
    execFileSync('bundle',['exec','jekyll','build','--quiet',
      '--config','_config.yml,_admin/forms/review.yml','--source',folder,'--destination',join(folder,'_site')],
      {stdio:'pipe',timeout:30000});
    return read(join(folder,'_site/index.html'));
  } finally {await rm(folder,{force:true,recursive:true});}
}

export function service(folder){
  mkdirSync(folder,{recursive:true,mode:0o700});
  const file=join(folder,'venue.json');
  const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
  return async request=>{
    try{
      const op=new URL(request.url).pathname.split('/').at(-1);
      const input=request.method==='POST'?await request.json():null;
      const row=documentFor(read('_data/frames.yml'));
      const saved=existsSync(file)?JSON.parse(read(file)):{revision:null};
      const open=state=>({fields,sha:row.sha,revision:state.revision,draft:!!state.values,
        stale:!!state.values&&state.sha!==row.sha,values:state.values??row.values});
      if(!input&&op==='open')return json(open(saved));
      check(input&&['preview','save','discard'].includes(op),'Unknown action.',404);
      check(input.sha===row.sha&&input.revision===saved.revision&&
        (op==='discard'||!saved.values||saved.sha===row.sha),'Venue changed. Reopen the editor.',409);
      const values=op==='discard'?null:input.values;
      if(op!=='discard')check(values&&typeof values==='object');
      const source=values?revise(row,values):row.source;
      if(op==='preview')return json({html:await render(source)});
      const state={sha:row.sha,revision:randomUUID(),values:source===row.source?null:values};
      writeFileSync(file+'.tmp',JSON.stringify(state),{mode:0o600});
      renameSync(file+'.tmp',file);
      return json(open(state));
    }catch(error){
      return json({message:error.status?error.message:'Unable to build this review.'},error.status||422);
    }
  };
}
