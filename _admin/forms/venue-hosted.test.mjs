import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {edit,release,acceptsJob} from './website.mjs';
import {documentFor,revise} from './venue.mjs';
import {preview} from './preview.mjs';

test('only the venue publication job on main has the required claims',()=>{
  const claims={repository_id:'1089024937',ref:'refs/heads/main',event_name:'schedule',
    workflow_ref:'aindaco1/zema-landing/.github/workflows/content.yml@refs/heads/main'};
  assert.ok(acceptsJob(claims));
  for(const k of Object.keys(claims))assert.ok(!acceptsJob({...claims,[k]:'pull_request'}));
});

test('hosted approvals bind to a reviewed revision and editor, then reconcile with the live digest',async t=>{
  const {db,dispose}=await preview(18837);
  t.after(dispose);
  const sql=readFileSync('_admin/forms/website.sql','utf8');
  await db.batch(sql.split(';').filter(s=>s.trim()).map(s=>db.prepare(s)));
  const site=documentFor(readFileSync('_data/frames.yml','utf8'));
  const run=(op,data,actor='owner')=>edit(db,site,actor,op,data);
  const {sha,values}=structuredClone(await run('open'));
  assert.ok(values.dossier.faqs.length&&values.film.production.length);
  values.intro.body[0]='Visit **ZEMA** today.';
  const base={sha,values,revision:null};
  const {revision}=await run('save',base);
  await assert.rejects(run('save',base),{status:409});
  assert.equal(await release(db),null);
  const input={...base,revision};
  const {token,frames}=await run('preview',input);
  assert.match(frames.intro.body[0],/<strong>ZEMA<\/strong>/);
  await assert.rejects(run('publish',{...input,token},'someone else'),{status:409});
  await assert.rejects(run('publish',{...input,token,values:{}}),{status:409});
  assert.ok((await run('publish',{...input,token})).locked);
  await assert.rejects(run('discard',input),{status:409});
  assert.deepEqual(await release(db),input);
  const next=documentFor(revise(site,values));
  await release(db,{revision,commit:'a'.repeat(40),digest:next.sha});
  assert.equal(await release(db),null);
  assert.equal((await edit(db,next,'owner','open')).draft,false);
  assert.equal((await db.prepare('SELECT * FROM website_history').first()).commit_id,'a'.repeat(40));
});

test('hosted assets preview the actual Liquid sections with scripts and real forms disabled',async t=>{
  const site=documentFor(readFileSync('_data/frames.yml','utf8'));
  const row=await edit({prepare:()=>({first:()=>null})},site,'owner','open');
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*',async route=>{
    let path=new URL(route.request().url()).pathname;
    if(path.endsWith('/open'))return route.fulfill({json:{...row,draft:true}});
    if(path.endsWith('/preview'))return route.fulfill({json:{frames:site.values,token:'approved'}});
    if(path==='/admin/forms/website/')path='/admin/forms/venue.html';
    if(path.startsWith('/admin/forms/'))return route.fulfill({path:'.wrangler/venue-assets'+path});
    return route.fulfill({status:204});
  });
  await page.goto('https://example.test/admin/forms/website/');
  await page.click('[data-tab="hero"]');
  assert.match(await page.locator('.uploader').getAttribute('href'),/slot=hero-video$/);
  await page.click('#preview');
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#status'),'');
  const frame=page.frameLocator('iframe');
  await frame.locator('.intro__body p').first().waitFor({state:'attached'});
  assert.equal(await frame.locator('script,iframe,form').count(),0);
  assert.ok(await page.isVisible('#publish'));
  assert.deepEqual(errors,[]);
});
