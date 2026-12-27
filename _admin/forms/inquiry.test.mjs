import assert from 'node:assert/strict';
import test from 'node:test';
import { starter, validate, project, notice, valid } from './model.mjs';

const form = starter();
const input = { name:'Guest', email:'guest@example.org', phone:'+1 (505) 555-0140',
  event_type:'private', message:'Sample event', preferred_date:'2028-02-29', guest_count:'24' };

test('venue fields are fixed, the public projection contains no delivery or admin configuration', () => {
  assert(valid(form));
  assert(!valid({...form, fields:form.fields.slice(1)}));
  assert(valid({...form, recipients:['elsewhere@example.com']}));
  assert(!valid({...form, recipients:['invalid']}));
  assert.deepEqual(form.recipients,['bar@hotelzazz.com']);
  const view = project(form);
  assert(!JSON.stringify(view).includes('@hotelzazz.com'));
  assert.deepEqual(view.fields.filter(f => f.required).map(f=>f.id),['name','email','phone','event_type','message']);
  assert.equal(view.fields.find(f=>f.id === 'event_type').options.length,5);
});
test('ZEMA mail escapes each answer, preserves its text and has no recipient or active content', () => {
  const message = 'Lighting & sound\n<img src="x"> https://example.org/';
  const payload = notice(form, {...input, message});
  assert.equal(payload.subject, 'New ZEMA Vinyl Lounge venue inquiry');
  assert.equal(payload.headers['Auto-Submitted'], 'auto-generated');
  assert.ok(payload.text.endsWith('Tell us about the evening\n'+message));
  assert.match(payload.html, /ZEMA Vinyl Lounge/);
  assert.match(payload.html, /Private party/);
  assert.match(payload.html, /Lighting &amp; sound<br>&lt;img/);
  assert.doesNotMatch(payload.html, /<img|<a |hotelzazz|<script/i);
});
test('calendar dates stay local and guests must be positive whole numbers', () => {
  for (const [key, bad] of Object.entries({preferred_date:['2027-02-29','2025-02-31','2026-13-04','0000-01-01','2026-03-04Z'],
    guest_count:['-1','0','2.5','1e3','9007199254740992'],phone:['','call now','555\n8888'],
    email:['bad','x@example.com\nBcc: bad@example.org'],event_type:['wrong',''],name:[' '],message:['']})) {
    for (const value of bad) assert(validate(form,{...input,[key]:value}).invalid.includes(key), key+' '+value);
  }
  for (const values of [input, {...input, preferred_date:'',guest_count:''}]) {
    assert.deepEqual(validate(form, values).invalid, []);
  }
  assert.deepEqual(validate(form,{...input,to:'elsewhere@example.com'}).invalid,['unknown']);
  const payload = notice(form, validate(form,input).values);
  assert.equal(payload.to,undefined);
  assert.equal(payload.reply_to,input.email);
  for (const s of [input.preferred_date,'Private party',input.message,input.phone,'24']) assert(payload.text.includes(s));
});

test('only the venue site can submit cross-origin and the hosted admin requires a session', async()=>{
  const {default:worker}=await import('./worker.mjs');
  const env={SITE_BASE:'https://zemabar.com',API_BASE:'https://zema-forms.jogo.workers.dev'};
  const call=(path,method,origin)=>worker.fetch(new Request(env.API_BASE+path,{method,headers:{Origin:origin}}),env);
  const endpoint='/api/forms/inquiry';
  const preflight=await call(endpoint,'OPTIONS',env.SITE_BASE);
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),env.SITE_BASE);
  for (const verb of ['OPTIONS','POST','GET']) assert.equal((await call(endpoint,verb,'https://other.example')).status,403);
  assert.equal((await call('/admin/forms/api','POST',env.SITE_BASE)).status,401);
  assert.equal((await call('/admin/forms/api','GET',env.API_BASE)).status,403);
  assert.equal((await call('/api/forms/review','POST',env.SITE_BASE)).status,404);
});
