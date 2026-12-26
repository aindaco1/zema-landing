import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parse} from 'yaml';
import {documentFor,revise,service} from './venue.mjs';

const source=readFileSync('_data/frames.yml','utf8');
const row=documentFor(source);

test('no-op edits preserve bytes and inline formatting stays in its own paragraph',()=>{
  assert.equal(revise(row,row.values),source);
  const values=structuredClone(row.values);
  values.intro.body[0]='A **listening** room.';
  const next=revise(row,values);
  assert.equal(parse(next).intro.body[0],'A <strong>listening</strong> room.');
  assert.deepEqual(parse(next).inquiry,parse(source).inquiry);
  assert.equal(next.slice(next.indexOf('soundtrack:')),source.slice(source.indexOf('soundtrack:')));
});

test('service, media and brand stay locked, fixed arrays stay intact',()=>{
  assert.equal(row.values.logo_white,undefined);
  assert.equal(row.values.inquiry.form_action,undefined);
  for(const fn of [v=>v.logo_white='new',v=>v.inquiry.form_slot='x',v=>v.inquiry.form_action='https://example.org',
    v=>v.soundtrack.sources.pop(),v=>v.hero.beats.pop(),v=>v.gallery.pop(),v=>v.gallery[0].image='/wrong.webp',
    v=>v.intro.focal_y=101,v=>v.hero.beats[0].title_mark='new',v=>v.dossier.hours[0].opens='26:00',
    v=>v.dossier.hours[1].schema_days=['Today'],v=>v.events_url='javascript:run()',
    v=>v.intro.body[0]='<script>run()</script>',v=>v.inquiry.copy='{% include anything %}']){
    const values=structuredClone(row.values);
    fn(values);
    assert.throws(()=>revise(row,values));
  }
});

test('draft writes are private, conditional and discardable',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'venue-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const call=service(dir);
  const send=(op,body)=>call(new Request('http://localhost/'+op,body?{method:'POST',body:JSON.stringify(body)}:{}));
  const original=await (await send('open')).json();
  original.values.intro.title='Local change';
  assert.equal((await send('save',original)).status,200);
  assert.equal((await send('save',original)).status,409);
  const saved=await (await send('open')).json();
  assert.equal(saved.values.intro.title,'Local change');
  assert.equal((await send('discard',saved)).status,200);
  assert.deepEqual((await (await send('open')).json()).values,row.values);
  assert.equal(readFileSync('_data/frames.yml','utf8'),source);
});

test('lists retain ordering, quoted clock strings and unexposed fields',()=>{
  const values=structuredClone(row.values);
  values.dossier.hours[0].opens='19:30';
  values.dossier.faqs.push({q:'Test question?',a:'Test answer.'});
  values.film.credits.reverse();
  values.dossier.notes.shift();
  const source2=revise(row,values);
  assert.deepEqual(parse(source2).dossier,values.dossier);
  assert.deepEqual(parse(source2).film.credits,values.film.credits);
  assert.match(source2,/opens: "19:30"/);
});
