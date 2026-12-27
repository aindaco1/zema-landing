import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from '@playwright/test';
import {preview} from './preview.mjs';

test('owner website editor previews real Jekyll, keeps forms separate and fits a phone',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'venue-owner-'));
  const {origin,dispose,db}=await preview(18829,folder);
  t.after(async()=>{await dispose();await rm(folder,{recursive:true,force:true});});
  const original=await readFile('_data/frames.yml','utf8');
  const config=await db.prepare('SELECT * FROM config').first();
  const api=origin+'/api/forms/admin/website/';
  assert.equal((await fetch(api+'open')).status,401);
  assert.equal((await fetch(api+'save',{method:'POST',headers:{Origin:'https://example.test'}})).status,403);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin+'/admin/forms/website/');
  await page.click('#login');
  await page.waitForSelector('.dw-editor__surface');
  for(const width of [320,390,768,1400]){
    await page.setViewportSize({width,height:870});
    for(const key of ['hero','gallery','dossier','inquiry','film','soundtrack','venue','seo','intro']){
      await page.click('[data-tab="'+key+'"]');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),key+' at '+width);
    }
  }
  await page.click('[data-tab="hero"]');
  assert.equal(await page.locator('input[data-key="hero.video_mp4"]').count(),0);
  const slider=page.locator('[type=range][data-key="hero.focal_x"]');
  const percent=page.getByLabel('Horizontal percentage');
  for(const n of [0,100]){
    await percent.fill(String(n));
    assert.equal(await slider.inputValue(),String(n));
  }
  await percent.fill('101');
  assert.equal(await percent.evaluate(el=>el.validity.rangeOverflow),true);
  await page.click('#reset');
  await page.click('[data-tab="venue"]');
  for(const key of ['phone_display','phone_href','instagram','events_url']){
    assert.equal(await page.getAttribute('[data-key="'+key+'"]','type'),key.startsWith('phone')?'tel':'url');
  }
  await page.click('[data-tab="film"]');
  const film=page.locator('[data-key="film.youtube_id"]');
  await film.fill('https://unrelated.example/Ab-cd_12345');
  assert.equal(await film.evaluate(el=>el.validity.valid),false);
  await film.fill('https://youtu.be/Ab-cd_12345');
  assert.equal(await film.inputValue(),'Ab-cd_12345');
  await page.click('#reset');
  await page.click('[data-tab="dossier"]');
  await page.fill('[data-key="dossier.hours.0.opens"]','19:00');
  await page.fill('[data-key="dossier.hours.0.closes"]','02:00');
  await page.click('#reset');
  assert.ok(await page.locator('[data-rich^="dossier.faqs."]').count()>0);
  await page.click('[data-tab="intro"]');
  await page.fill('[data-key="intro.title"]','Local listening room');
  await page.locator('.dw-editor__surface').first().fill('A test paragraph.');
  await page.click('#save');
  await page.getByText('Local draft',{exact:true}).waitFor();
  await page.reload();
  await page.waitForSelector('.dw-editor__surface');
  assert.equal(await page.inputValue('[data-key="intro.title"]'),'Local listening room');
  await page.click('#preview');
  const frame=page.frameLocator('iframe');
  await frame.locator('#intro-title').waitFor();
  assert.equal(await frame.locator('#intro-title').innerText(),'Local listening room');
  assert.equal(await frame.locator('.intro__body p').first().innerText(),'A test paragraph.');
  assert.equal(await frame.locator('script,iframe').count(),0);
  await page.click('[data-size="390px"]');
  await page.waitForFunction(()=>document.querySelector("iframe").offsetWidth===390,{},{timeout:1000});
  assert.equal(await page.locator('iframe').evaluate(el=>el.offsetWidth),390);
  await page.click('#close');
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#discard');
  await page.getByText('Up to date',{exact:true}).waitFor();
  assert.deepEqual(await db.prepare('SELECT * FROM config').first(),config);
  assert.equal(await readFile('_data/frames.yml','utf8'),original);
  assert.deepEqual(errors,[]);
});

test('Jekyll emits HH:MM strings in JSON-LD',async()=>{
  const html=await readFile('.wrangler/review/index.html','utf8');
  const data=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const venue=data['@graph'].find(item=>item.openingHoursSpecification);
  for(const row of venue.openingHoursSpecification){
    for(const time of [row.opens,row.closes])assert.match(time,/^\d\d:\d\d$/);
  }
});
