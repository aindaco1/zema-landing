import {syncVideoField} from '../../_includes/dust-wave-platform/packages/admin-shell/src/video-field.js';
import {slots} from '../media-slots.json';
import {isParagraph} from './venue-model.mjs';
import {mountRichTextEditor} from '../../_includes/dust-wave-platform/packages/admin-shell/src/editor.js';
import {Liquid} from 'liquidjs';
import {escapeEditorAttribute,editorElementToMarkdown} from '../../_includes/dust-wave-platform/packages/admin-shell/src/editor-codec.js';

const hosted=location.hostname!=='127.0.0.1';
const send=hosted?(await import('/admin/dashboard.js')).dashboard.fetch:fetch;
const site=hosted?'https://zemabar.com':location.origin;
const endpoint=hosted?'/admin/forms/website/api/':'/api/forms/admin/website/';
async function renderPreview(frames){
  const response=await fetch('/admin/forms/template.json');
  if(!response.ok)throw Error('The preview is unavailable.');
  const template=await response.json();
  const engine=new Liquid({ownPropertyOnly:true});
  engine.registerFilter('relative_url',path=>site+path);
  const html=engine.parseAndRenderSync(template,{site:{data:{frames}}});
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="${site}/assets/css/main.css"></head><body><main>${html}</main></body></html>`;
}
const mediaSlots={
  hero:['hero-video','hero video'],'gallery.0':['gallery-arrival-video','arrival video'],
  'gallery.1':['gallery-cocktails-video','cocktail video'],'gallery.2':['gallery-dance-video','dance video'],
  inquiry:['inquiry-video','private events video'],film:['film-poster','film poster'],intro:['intro-image','introduction image'],
  seo:['social-image','sharing image'],soundtrack:['soundtrack','soundtrack']
};
function mediaLink(key){
  if(!Object.hasOwn(mediaSlots,key))return '';
  const [id,label]=mediaSlots[key];
  const slot=slots.find(s=>s.id===id);
  const formats=slot.acceptedExtensions.join(', ').toUpperCase();
  const size=slot.maxBytes/1024**2;
  const source=at(key);
  const file=source.video_mp4||source.background||source.social_image||source.poster;
  return `<div class="media-choice">
    ${file?`<small>Current · ${esc(file.split('/').pop())}</small>`:''}
    <a class="uploader" data-media="${key}" href="/admin/media/?slot=${id}">Replace ${label} →</a>
    <small>${esc(formats)} · up to ${size>=1024?size/1024+' GB':size+' MB'}</small>
    <small>Media publishes separately.${slot.kind==='video'?' The first frame supplies the poster.':''}</small>
  </div>`;
}
const sections={
  intro:'Introduction',hero:'Opening sequence',gallery:'Gallery',dossier:'Hours & FAQs',
  inquiry:'Private events',film:'Film & credits',soundtrack:'Soundtrack',venue:'Venue details',seo:'Search & sharing'
};
const anchors={intro:'visit',dossier:'zema-file',inquiry:'inquire',film:'film',gallery:'gallery-title'};
const $=selector=>document.querySelector(selector);
const esc=value=>escapeEditorAttribute(String(value??''));
const index=n=>String(n+1).padStart(2,'0');
const button=(action,label,disabled=false)=>`<button type="button" data-action="${action}" ${disabled?'disabled':''}>${label}</button>`;
let row,values,current='intro',busy=false;
const dirty=()=>row&&JSON.stringify(values)!==JSON.stringify(row.values);
const at=path=>path.split('.').reduce((obj,k)=>obj?.[k],values);
async function request(op,data){
  const res=await send(endpoint+op,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
  if(res.status===401){if(hosted)throw Error('Sign in again and reload.');$('#login').hidden=false;$('#workspace').hidden=true;return;}
  const result=await res.json();
  if(!res.ok)throw new Error(result.message||'Unable to open the website editor.');
  return result;
}
function status(){
  $('#state').textContent=row.locked?(row.state==='queued'?'Queued for publication':'Deploying · reload to check'):row.stale?'Source changed':row.state==='rejected'?'Check draft and save again':dirty()?'Unsaved edits':row.draft?(hosted?'Saved draft':'Local draft'):'Up to date';
  $('#save').disabled=busy||(!dirty()&&row.state!=='rejected')||row.stale||row.locked;
  $('#reset').disabled=!dirty();
  $('#discard').hidden=!row.draft||row.locked;
  $('#editor').inert=!!row.locked;
  $('#preview').disabled=busy||row.stale||row.locked;
}
async function run(task){
  if(busy)return;
  busy=true;$('#status').textContent='';
  if(row)status();
  try{await task();}
  catch(error){$('#status').textContent=error.message;$('#status').scrollIntoView({block:'center'});}
  finally{busy=false;if(row)status();}
}
function open(result){
  if(!result)return;
  row=result;values=structuredClone(result.values);
  if(!hosted)sessionStorage.setItem('venue-review','1');
  const returning=sessionStorage.getItem('venue-media-return');
  sessionStorage.removeItem('venue-media-return');
  if(Object.hasOwn(mediaSlots,returning))current=returning.split('.')[0];
  $('#login').hidden=true;$('#workspace').hidden=false;draw();
  if(Object.hasOwn(mediaSlots,returning)){
    const link=$('[data-media="'+returning+'"]');
    if(link?.closest('details'))link.closest('details').open=true;
    link?.focus();
  }
}
const groups=new Map();
function fields(list,prefix=''){
  return list.map(f=>control(f,prefix+f.name)).join('');
}
function control(f,path){
  const value=at(path),label=esc(f.label),attr=`data-key="${path}"`;
  if(f.list){
    groups.set(path,f);
    const fixed=f.list.max&&f.list.max===f.list.min;
    const items=value.map((item,n)=>{
      const controls=fixed?'':`<div class="line">
        ${button('up:'+path+':'+n,'Move up · '+label+' '+(n+1),n===0)}
        ${button('remove:'+path+':'+n,'Remove · '+label+' '+(n+1),value.length<=(f.list.min||0))}</div>`;
      const sub=path+'.'+n;
      if(f.fields){
        const caption=item.days||item.q||item.caption||item.eyebrow||item.name||item.type;
        const body=path==='gallery'?split(f.fields,sub):path==='dossier.hours'?
          `<div class="pair">${fields(f.fields.slice(0,2),sub+'.')}</div>${control(f.fields[2],sub+'.schema_days')}<div class="pair">${fields(f.fields.slice(3),sub+'.')}</div>`:fields(f.fields,sub+'.');
        return `<details ${n===0?'open':''}><summary>${index(n)} &nbsp; ${esc(caption||'New entry')}</summary>
          <div class="stack">${body}${controls}</div></details>`;
      }
      const editor=isParagraph(sub)?`<div class="rich" data-rich="${sub}"></div>`:
        control({...f,label:f.label+' '+(n+1),list:false},sub);
      return `<div class="stack"><div class="line"><span class="label">${path==='intro.body'?'Paragraph '+(n+1):path==='dossier.notes'?'Visitor note '+(n+1):''}</span>${controls}</div>${editor}</div>`;
    }).join('');
    return `<div class="list">${f.fields?`<h3>${label}</h3>`:''}${items}${fixed?'':button('add:'+path,'＋ Add '+(path==='intro.body'?'paragraph':'entry'))}</div>`;
  }
  if(isParagraph(path))return `<div class="field"><span>${label}</span><div class="rich" data-rich="${path}"></div></div>`;
  if(f.type==='select')return `<fieldset><legend>${label}</legend>${f.options.values.map(day=>`<label><input type="checkbox" data-days="${path}" value="${day}" ${value.includes(day)?'checked':''}>${day}</label>`).join('')}</fieldset>`;
  if(f.type==='number'){
    const axis=f.name.endsWith('_x')?'Horizontal':'Vertical';
    return `<div class="crop"><label class="field"><span>${axis}</span>
      <input type="range" min="0" max="100" ${attr} value="${value}"></label>
      <label class="percent"><input type="number" inputmode="numeric" aria-label="${axis} percentage" min="0" max="100" step="1" required data-percent="${path}" value="${value}">%</label></div>`;
  }
  if(f.name==='title_mark'&&!value)return '';
  if(f.name==='video_mp4')return '';
  if(f.type==='image'||f.type==='file'||['type','title_mark'].includes(f.name)){
    return `<small>${label} · ${esc(String(value).split('/').pop())}</small>`;
  }
  if(f.name==='youtube_id')return `<div class="field"><label>YouTube link or ID
    <input type="text" ${attr} value="${esc(value)}" spellcheck="false" autocapitalize="off" required></label>
    <a class="video-preview" target="_blank" rel="noopener noreferrer" hidden>Preview on YouTube ↗</a></div>`;
  const type=['opens','closes'].includes(f.name)?'time':['instagram','events_url','url'].includes(f.name)?'url':
    ['phone_display','phone_href'].includes(f.name)?'tel':'text';
  const field=f.type==='text'?`<textarea ${attr}>${esc(value)}</textarea>`:
    `<input type="${type}" ${attr} value="${esc(value)}" ${f.name==='address_postal_code'?'autocomplete="postal-code"':''}>`;
  return `<label class="field"><span>${label}</span>${field}</label>`;
}
function split(list,path){
  const image=list.find(f=>f.type==='image');
  const media=list.filter(f=>f.type==='number');
  const rest=list.filter(f=>f!==image&&!media.includes(f));
  const main=`<div class="stack">${fields(rest,path+'.')}</div>`;
  if(!image)return main+mediaLink(path);
  return `<div class="split">${main}<aside><span class="label">${esc(image.label)}</span>
    <figure data-art="${path}"><img alt="" src="${esc(at(path+'.'+image.name))}"><i></i></figure>
    ${mediaLink(path)}<h3>Focal point</h3>${fields(media,path+'.')}
    <small>Use the sliders to keep the subject in view when the image crops.</small>
    </aside></div>`;
}
function position(){
  for(const el of document.querySelectorAll('[data-art]')){
    const {focal_x,focal_y,social_focal_x,social_focal_y}=at(el.dataset.art);
    const x=(focal_x??social_focal_x)+'%',y=(focal_y??social_focal_y)+'%';
    el.querySelector('img').style.objectPosition=x+' '+y;
    el.querySelector('i').style.cssText='left:'+x+';top:'+y;
  }
}
function draw(){
  groups.clear();
  const nav=$('#sections');
  nav.innerHTML=Object.entries(sections).map(([key,text],n)=>`<button data-tab="${key}" ${key===current?'aria-current="page"':''}><span>${index(n)}</span>${text}</button>`).join('');
  const chosen=nav.querySelector('[aria-current]');
  nav.scrollLeft=Math.max(0,chosen.offsetLeft-nav.offsetLeft-16);
  const group=row.fields.find(f=>f.name===current);
  const html=current==='venue'?fields(row.fields.filter(f=>!(f.name in sections))):
    group.list?control(group,current):current==='dossier'?
      `<div class="pair">${fields(group.fields.slice(0,2),'dossier.')}</div>${fields(group.fields.slice(2),'dossier.')}`:split(group.fields,current);
  $('#editor').innerHTML=`<h2 id="title">${sections[current]}</h2><div class="stack">${html}</div>`;
  for(const el of document.querySelectorAll('[data-rich]')){
    const path=el.dataset.rich,original=at(path);
    let initial;
    const number=Number(path.split('.')[2])+1;
    const label=path.startsWith('intro.')?'Paragraph ':path.includes('faqs')?'Answer ':'Visitor note ';
    let value=original;
    if(/<(?:a |strong>|em>|b>|i>)|&(?:amp|quot|lt|gt|#39);/i.test(original)){
      const node=document.createElement('div');
      node.innerHTML=original;
      value=editorElementToMarkdown(node);
    }
    const editor=mountRichTextEditor(el,{label:label+number,value,
      onChange:({markdown,html})=>{if(initial!==undefined)set(path,initial===html?original:markdown);}});
    initial=editor.getHtml();
    el.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target.isContentEditable)event.preventDefault();});
    for(const command of ['formatBlock:h2','insertUnorderedList'])el.querySelector('[data-editor-action="'+command+'"]')?.remove();
  }
  const video=$('[data-key="film.youtube_id"]');
  if(video){
    video.oninput=()=>syncVideoField(video,$('.video-preview'),'youtube','Enter a YouTube link or an 11-character ID.');
    video.oninput();
  }
  position();status();
}
function set(path,value){
  const keys=path.split('.'),last=keys.pop();
  (keys.length?at(keys.join('.')):values)[last]=value;
  status();
}
$('#sections').onclick=e=>{
  const tab=e.target.closest('[data-tab]');
  if(!tab||!validControls())return;
  current=tab.dataset.tab;draw();
  $('#sections [aria-current]').focus({preventScroll:true});
};
$('#editor').oninput=({target})=>{
  const {key,days,percent}=target.dataset;
  if(percent){
    if(!target.validity.valid)return;
    $('[data-key="'+percent+'"]').value=target.value;
    set(percent,target.valueAsNumber);position();return;
  }
  if(days)set(days,Array.from(document.querySelectorAll('[data-days="'+days+'"]:checked'),el=>el.value));
  if(!key||target.readOnly)return;
  if(target.type==='range'){
    set(key,target.valueAsNumber);$('[data-percent="'+key+'"]').value=target.value;position();
  }else set(key,target.value);
};
function validControls(){
  const invalid=$('#editor input:invalid');
  if(invalid?.closest('details'))invalid.closest('details').open=true;
  return !invalid||invalid.reportValidity();
}
$('#editor').onclick=e=>{
  const link=e.target.closest('[data-media]');
  if(link){
    e.preventDefault();
    if(!hosted){$('#status').textContent='Open Media on the signed-in website to replace this file.';return;}
    if(!validControls())return;
    return run(async()=>{
      if(dirty()){
        if(!confirm('Save a private draft before opening Media? Cancel to keep editing.'))return;
        await save();
        if(dirty())return;
      }
      sessionStorage.setItem('venue-media-return',link.dataset.media);
      location.assign(link.href);
    });
  }
  const btn=e.target.closest('[data-action]');
  if(!btn||!validControls())return;
  const [op,key,number]=btn.dataset.action.split(':'),n=Number(number);
  const list=at(key),field=groups.get(key);
  if(op==='add')list.push(field.fields?Object.fromEntries(field.fields.map(f=>[f.name,f.options?.multiple?[]:''])):'');
  if(op==='remove'){if(!confirm('Remove this entry?'))return;list.splice(n,1);}
  if(op==='up'&&n>0)[list[n],list[n-1]]=[list[n-1],list[n]];
  draw();
  {
    const index=op==='add'?list.length-1:op==='up'?n-1:Math.min(n,list.length-1);
    const inputs=[...document.querySelectorAll('[data-key],[data-rich]')].filter(el=>(el.dataset.key||el.dataset.rich).startsWith(key+'.'+index));
    const el=inputs[0];
    if(el?.closest('details'))el.closest('details').open=true;
    (el?.querySelector('[contenteditable]')||el||$('[data-action="add:'+key+'"]'))?.focus();
  }
};
const body=()=>({sha:row.sha,revision:row.revision,values});
$('#login').onclick=()=>run(async()=>{
  await fetch('/api/forms/review',{method:'POST'});open(await request('open'));
});
async function save(){
  if(!validControls())return;
  const snapshot=JSON.stringify(values),saved=await request('save',body());
  if(saved){row=saved;if(snapshot===JSON.stringify(values))open(saved);}
}
$('#save').onclick=()=>run(save);
$('#reset').onclick=()=>open(row);
$('#discard').onclick=()=>run(async()=>{if(confirm('Discard the saved draft?'))open(await request('discard',body()));});
$('#preview').onclick=()=>run(async()=>{
  if(!validControls())return;
  const frame=$('iframe'),result=await request('preview',body());
  if(!result)return;
  const anchor=anchors[current]||'';
  $('#publish').hidden=!result.token;
  $('#publish').onclick=()=>run(async()=>{
    if(!confirm('Publish this preview to zemabar.com?'))return;
    $('dialog').close();
    open(await request('publish',{...body(),token:result.token}));
  });
  const policy=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${site} 'unsafe-inline'; img-src ${site} data:; font-src ${site}; form-action 'none'">`;
  frame.onload=()=>frame.contentDocument.getElementById(anchor)?.scrollIntoView({block:'center'});
  frame.srcdoc=(result.html??await renderPreview(result.frames))
    .replace(/<(script|iframe|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
    .replace(/<head[^>]*>/i,m=>m+policy).replace(/<(form|a|button|iframe)\b/gi,'<$1 inert');
  $('dialog').showModal();
});
$('#close').onclick=()=>$('dialog').close();
for(const b of document.querySelectorAll('[data-size]'))b.onclick=()=>$('iframe').style.width=b.dataset.size;
window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});
if(hosted||sessionStorage.getItem('venue-review'))run(async()=>open(await request('open')));
