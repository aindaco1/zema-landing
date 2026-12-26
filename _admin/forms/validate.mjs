import {isParagraph} from './venue-model.mjs';
import {renderEditorInlineMarkdown} from '../../_includes/dust-wave-platform/packages/admin-shell/src/editor-codec.js';

import fields from './fields.json' with {type:'json'};
export {fields};
const locked=field=>['image','file'].includes(field.type)||['type','title_mark'].includes(field.name);

export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function check(ok,message='Check the entry.',status=422){
  if(!ok)throw Object.assign(new Error(message),{status});
}

function checked(field,value,old,path){
  if(same(value,old))return value;
  const {name,type,options,list,label}=field;
  const error='Check '+label+'.';
  check(!locked(field),label+' belongs to the media pipeline.');
  if(list||options?.multiple){
    check(Array.isArray(value)&&value.length>=(list?.min??options?.min??0)&&value.length<=(list?.max??80),error);
    if(options?.multiple)check(new Set(value).size===value.length,error);
    return value.map((item,i)=>checked({...field,list:false,options:{...options,multiple:false}},item,old?.[i],path+'.'+i));
  }
  if(field.fields){
    check(value&&typeof value==='object'&&!Array.isArray(value),error);
    const keys=new Set(field.fields.map(f=>f.name));
    check(Object.keys(value).every(k=>keys.has(k)),error);
    const result={};
    for(const child of field.fields){
      check(Object.hasOwn(value,child.name)||(!child.required&&!Object.hasOwn(old||{},child.name)),error);
      if(Object.hasOwn(value,child.name))result[child.name]=checked(child,value[child.name],old?.[child.name],path?path+'.'+child.name:child.name);
    }
    return result;
  }
  if(type==='number'){
    check(Number.isInteger(value)&&value>=0&&value<=100,error);
    return value;
  }
  check(typeof value==='string'&&value.length<=3000&&(!field.required||value.trim())&&
    !/[<>\x00-\x08]|\{[{%#]/.test(value),error);
  if(isParagraph(path)){
    check(!/\n|(?:javascript|data|vbscript)\s*:/.test(value), 'Use one paragraph at a time.');
    return renderEditorInlineMarkdown(value);
  }
  check(!/["\r\n]/.test(value),error);
  if(['url','events_url','instagram'].includes(name))check(/^https:\/\/[^\s\\]+$/.test(value)&&URL.canParse(value),error);
  if(name==='youtube_id')check(/^[-_A-Za-z0-9]{11}$/.test(value),error);
  if(name==='phone_href')check(/^\+?[0-9]{7,15}$/.test(value),error);
  if(type==='select')check(options.values.includes(value),error);
  if(['opens','closes'].includes(name))check(/^([01]\d|2[0-3]):[0-5]\d$/.test(value),error);
  return value;
}

export function validateVenue(values,base){
  return checked({fields,label:'Venue'},values,base,'');
}
