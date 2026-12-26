import { definitionIssues, localizeForm, validateAnswers, normalizeRecipients } from '../../_includes/dust-wave-platform/packages/form-core/src/contract.js';
import { renderNoticeHtml } from '../../_includes/dust-wave-platform/packages/worker-core/src/email-notice.js';
import { prepareResendEmail } from '../../_includes/dust-wave-platform/packages/worker-core/src/email.js';

const recipient = 'bar@hotelzazz.com';
const en = value => ({en:value});
const controls = {phone:'tel', preferred_date:'date', guest_count:'number'};
const field = (id,label,type,max,required=true,autocomplete='off') => ({
  id, type, max, required, autocomplete, label:en(label), help:en(''), placeholder:en('')
});
const venue = [
  field('name','Name','text',500,true,'name'),
  field('email','Email','email',254,true,'email'),
  field('phone','Phone','text',50,true,'tel'),
  {...field('event_type','Event type','select',64),options:[
    ['private','Private party'],['corporate','Corporate gathering'],['performance','Performance or creative event'],
    ['group','Group reservation'],['other','Something else']
  ].map(([id,label])=>({id,label:en(label),help:en('')}))},
  field('preferred_date','Preferred date','text',10,false),
  field('guest_count','Estimated guests','text',16,false),
  field('message','Tell us about the evening','textarea',5000)
];
export function starter() {
  return {schema:2, name:'Venue inquiries', title:en(''), intro:en(''),
    privacy:en('We use these details to respond to your inquiry.'),
    submit:en('Send inquiry'), sent:en('Your inquiry is on the record. The ZEMA team will be in touch.'),
    fields:structuredClone(venue), replyTo:'email', recipients:[recipient], include:[]};
}
export function valid(draft) {
  if (definitionIssues(draft,{languages:['en'],publishing:true,allowedIds:venue.map(f=>f.id),extraTypes:{select:64}}).length) return false;
  return draft.schema === 2 && normalizeRecipients(draft.recipients) !== null &&
    draft.replyTo === 'email' && !draft.include.length &&
    venue.every((base,i) => {
      const item = draft.fields[i];
      return item?.id === base.id && item.type === base.type && item.required === base.required &&
        item.max === base.max && item.autocomplete === base.autocomplete &&
        JSON.stringify(item.options?.map(o=>o.id)) === JSON.stringify(base.options?.map(o=>o.id));
    }) && draft.fields.slice(venue.length).every(f=>['text','textarea'].includes(f.type));
}
export function project(form) {
  const view = localizeForm(form,'en');
  for (const f of view.fields) f.type = controls[f.id] || f.type;
  return view;
}

// Keep venue-only constraints outside the immutable generic contract.
export function validate(form, answers) {
  const result = validateAnswers(form.fields, answers);
  if (result.invalid.length) return result;
  const { phone, preferred_date:date, guest_count:count } = result.values;
  if (!/^\+?[0-9(). #x-]+$/i.test(phone) || phone.replace(/\D/g,'').length < 7) result.invalid.push('phone');
  if (date && (!/^[1-9]\d{3}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10) !== date)) result.invalid.push('preferred_date');
  if (count && (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count)) || Number(count)<1)) result.invalid.push('guest_count');
  return result;
}
export const brand = {
  name:'ZEMA Vinyl Lounge', display:'serif', canvas:'#000000',
  surface:'#120b16', ink:'#f2ead5', accent:'#e26177'
};

export function notice(form, values) {
  const blocks = project(form).fields.map(f => {
    const value = values[f.id];
    const answer = f.options?.find(o=>o.id===value)?.label ?? value;
    return { label:f.label, value:answer || 'Not specified' };
  });
  const text = blocks.map(field => field.label+'\n'+field.value).join('\n\n');
  const html = renderNoticeHtml(brand, {heading:'Venue inquiry', blocks});
  return prepareResendEmail({subject:'New ZEMA Vinyl Lounge venue inquiry', text, html},
    {replyTo:values.email});
}
