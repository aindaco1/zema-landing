import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
import {edit,release,acceptsJob} from './website.mjs';
import {documentFor,revise} from './venue.mjs';
import {starter} from './model.mjs';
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
  const run=(op,data,actor='editor')=>edit(db,site,actor,op,data);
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
  assert.equal((await edit(db,next,'editor','open')).draft,false);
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
  const {vars:{SITE_BASE:origin,API_BASE:api}}=JSON.parse(readFileSync('_admin/forms/wrangler.jsonc','utf8'));
  const calls=[];
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname;
    if(url.origin===origin&&path.startsWith('/admin/')){
      return route.fulfill({path:'.wrangler/venue-assets'+path+(path.endsWith('/')?'index.html':'')});
    }
    if(url.origin!==api)return route.fulfill({status:204});
    const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Content-Type,Authorization,x-dustwave-csrf',
      'Access-Control-Allow-Methods':'GET,POST,PUT,DELETE'};
    const reply=json=>route.fulfill({headers,json});
    if(request.method()==='OPTIONS')return route.fulfill({headers,status:204});
    if(request.headers().origin!==origin)return route.fulfill({status:403});
    calls.push(path);
    if(path.endsWith('/exchange')){
      assert.equal(new URL(page.url()).hash,'');
      assert.equal(request.postDataJSON().token,'sample');
      return reply({sessionToken:'tab',csrfToken:'csrf'});
    }
    if(path.endsWith('/start'))return reply({siteKey:'test'});
    assert.equal(request.headers().authorization,'Bearer tab');
    if(request.method()!=='GET')assert.equal(request.headers()['x-dustwave-csrf'],'csrf');
    if(path.endsWith('/session'))return reply({csrfToken:'csrf'});
    if(path.endsWith('/users'))return reply({email:'test@example.test',owner:false,users:[]});
    if(path.endsWith('/logout'))return reply({ok:true});
    if(path.endsWith('/save')){
      row.values=request.postDataJSON().values;
      return reply({...row,draft:true});
    }
    if(path.endsWith('/open'))return reply({...row,draft:true});
    if(path.endsWith('/preview'))return reply({frames:site.values,token:'approved'});
    if(path.endsWith('/slots'))return reply(JSON.parse(readFileSync('_admin/media-slots.json','utf8')));
    if(path==='/admin/forms/api')return reply({draft:starter(),entries:[],recipients:[],live:1,revision:1});
    return route.fulfill({status:404});
  });
  const checkIcons=async()=>{
    const href='/assets/media/zema-icon.png';
    assert.equal(await page.locator('head link[rel="icon"][sizes="192x192"]').getAttribute('href'),href);
    assert.equal(await page.locator('head link[rel="apple-touch-icon"]').getAttribute('href'),href);
  };
  await page.goto(origin+'/admin/#magic-link=sample');
  await page.locator('[data-account]').waitFor();
  assert.equal(page.url(),origin+'/admin/');
  await checkIcons();
  await page.reload();
  await page.locator('[data-account]').waitFor();
  assert.equal(calls.filter(path=>path.endsWith('/exchange')).length,1);
  assert.ok(calls.includes('/v1/admin/session'));
  await page.click('[data-tab="hero"]');
  assert.match(await page.locator('.uploader').getAttribute('href'),/slot=hero-video$/);
  await page.click('#preview');
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#status'),'');
  const frame=page.frameLocator('iframe');
  await frame.locator('.intro__body p').first().waitFor({state:'attached'});
  assert.equal(await frame.locator('script,iframe,form').count(),0);
  assert.ok(await page.isVisible('#publish'));
  await page.keyboard.press('Escape');
  await page.fill('[data-percent="hero.focal_x"]','23');
  page.once('dialog',d=>d.dismiss());
  await page.click('.uploader');
  assert.equal(await page.inputValue('[data-percent="hero.focal_x"]'),'23');
  assert.ok(!calls.some(path=>path.endsWith('/save')));
  page.once('dialog',d=>d.accept());
  await page.click('.uploader');
  await page.waitForFunction(()=>document.querySelector('#slot')?.value==='hero-video');
  assert.equal(page.url(),origin+'/admin/media/?slot=hero-video');
  await checkIcons();
  await page.click('a[href="/admin/"]');
  await page.locator('[data-tab="hero"][aria-current]').waitFor();
  assert.equal(await page.inputValue('[data-percent="hero.focal_x"]'),'23');
  assert.equal(calls.filter(path=>path.endsWith('/save')).length,1);
  await page.click('a[href="/admin/forms/"]');
  await page.getByRole('tab',{name:'Edit form'}).click();
  await page.locator('#form-recipients').waitFor();
  await page.getByRole('tab',{name:'Inbox'}).click();
  await page.locator('#refresh').waitFor();
  assert.equal(page.url(),origin+'/admin/forms/');
  await checkIcons();
  await page.click('[data-account]');
  await page.locator('[data-identity]').getByText('test@example.test').waitFor();
  await page.click('[data-logout]');
  await page.locator('[data-sign-in]').waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  assert.equal(page.url(),origin+'/admin/');
  await checkIcons();
  assert.deepEqual(errors,[]);
});
