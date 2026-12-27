import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { preview } from './preview.mjs';

const sample = {name:'Test Guest',email:'guest@example.test',phone:'+1 505 555 0123',event_type:'private',
  preferred_date:'2028-02-29',guest_count:'15',message:'Local review only'};
const submission = () => ({answers:sample,token:'review',receipt:crypto.randomUUID(),trap:'',version:1});

test('review is isolated, rejects invalid posts, and retries never create a second message', async t=>{
  const {origin,dispose,db} = await preview(18817);
  t.after(dispose);
  const api=origin+'/api/forms/';
  const post = (data, source=origin) => fetch(api+'inquiry',{method:'POST',headers:{Origin:source,
    'Content-Type':'application/json'},body:JSON.stringify(data)}).then(r=>r.status);
  const data=submission();
  assert.equal((await fetch(api+'admin')).status,401);
  assert.equal(await post(data,'https://outside.example'),403);
  for (const patch of [{trap:'bot'},{token:''},{token:'false'},{to:['wrong@example.org']}])
    assert.equal(await post({...data,...patch}),400);
  assert.equal(await post({...data,answers:{...sample,guest_count:'1.2'}}),422);
  assert.equal(await post(data),201);
  assert.equal(await post(data),200);
  assert.equal(await post({...data,answers:{...sample,name:'Different'}}),409);
  const {results}=await db.prepare('SELECT recipient,state FROM inquiry_mail').all();
  assert.equal(results.length,1);
  assert.equal(results[0].state,'preview');
  assert.equal(results[0].recipient,'bar@hotelzazz.com');
});

test('keyboard, phone fallback, mobile layout, editor, private inbox and uncertain retry', async t=>{
  const {origin,db,dispose} = await preview(18818);
  t.after(dispose);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const context=await browser.newContext({reducedMotion:'reduce',viewport:{width:320,height:840}});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const open=async()=>{
    if (page.url() === 'about:blank') await page.goto(origin+'/#inquire',{waitUntil:'domcontentloaded'});
    else await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForSelector('input[name=phone]');
  };
  await open();
  for (const width of [320,390,1440]) {
    await page.setViewportSize({width,height:840});
    await page.evaluate(()=>document.fonts.ready);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    assert.equal(overflow,0,'overflow at '+width);
    const challenge=await page.locator('[data-verification]').boundingBox();
    assert(challenge.width>0 && challenge.width<=300);
    assert(await page.locator('[data-retry]').isHidden());
    if (process.env.CAPTURE) await page.locator('[data-inquiry-form]').screenshot({path:process.env.CAPTURE+'/zema'+width+'.png'});
  }
  await page.locator('[data-verification]').evaluate(node=>{
    const input=document.createElement('input');
    input.type='hidden';input.name='cf-turnstile-response';input.value='widget-managed';
    node.append(input);
  });
  const verify = page.getByRole('button',{name:'Verify locally'});
  const send = page.locator('[data-inquiry-form] [type=submit]');
  const status = page.locator('[data-form-status]');
  await verify.press('Enter');
  await send.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.name),'name');
  for (const [key,value] of Object.entries(sample)) {
    const control = page.locator('[name="'+key+'"]');
    if (key==='event_type') await control.selectOption(value);
    else await control.fill(value);
  }
  await page.route('**/api/forms/inquiry',async route=>{
    const saved = await route.fetch();
    assert.equal(saved.status(),201);
    await route.abort();
  },{times:1});
  await send.click();
  await status.filter({hasText:'could not confirm'}).waitFor();
  assert.equal(await page.inputValue('[name=email]'),sample.email);
  await verify.click();
  await send.click();
  await status.filter({hasText:'Saved in the local inbox'}).waitFor();
  assert((await status.innerText()).includes('The ZEMA team will be in touch.'));
  assert.equal((await db.prepare('SELECT count(*) AS n FROM inquiries').first()).n,1);
  const admin=await context.newPage();
  admin.setDefaultTimeout(15000);
  admin.on('pageerror',e=>errors.push(e.message));
  await admin.goto(origin+'/admin/forms/');
  await admin.click('#login');
  assert.equal(await admin.locator('header nav [aria-current=page]').innerText(),'Inquiries');
  assert.equal(await admin.locator('header nav a').first().getAttribute('href'),'/admin/forms/website/');
  const tab=name=>admin.getByRole('tab',{name});
  await admin.getByRole('tabpanel',{name:'Inbox'}).waitFor();
  assert.ok(await admin.locator('#questions input').first().isHidden());
  await tab('Inbox').press('ArrowRight');
  await admin.waitForSelector('#questions input');
  assert.equal(await admin.locator('[name=save]').isDisabled(),true);
  for(const width of [320,390,768,1400]){
    await admin.setViewportSize({width,height:900});
    assert.ok(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Inquiries at '+width);
  }
  const fields=admin.locator('#questions > div > label > input');
  const tops=await fields.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
  assert.equal(tops[0],tops[1]);
  await tab('Inbox').click();
  await admin.waitForSelector('#entries details');
  await admin.click('#entries summary');
  const text=await admin.innerText('#entries');
  for (const part of ['bar@hotelzazz.com',sample.email,sample.message,sample.preferred_date,'Private party']) assert(text.includes(part),part);
  await tab('Edit form').click();
  await admin.getByText('bar@hotelzazz.com',{exact:true}).waitFor();
  const address=admin.getByLabel('Send submissions to');
  await address.fill('Events@example.test,events@example.test');
  await address.press('Enter');
  await admin.locator('#questions input').first().fill('Your name');
  await admin.click('#add');
  await admin.locator('[data-extra] input').first().fill('Set time');
  await tab('Inbox').click();
  await admin.click('#refresh');
  await tab('Edit form').click();
  assert.equal(await admin.locator('[data-extra] input').first().inputValue(),'Set time');
  assert.equal(await admin.locator('#pause').isDisabled(),true);
  await admin.click('[name=save]');
  await admin.waitForSelector('text=Draft saved.');
  assert.equal(await admin.locator('.admin-items__item').count(),2);
  assert.doesNotMatch(await admin.innerText('#delivery'),/events@example.test/);
  await open();
  assert.equal(await page.getByText('Set time',{exact:false}).count(),0);
  await admin.click('[name=publish]');
  await admin.waitForSelector('text=Published.',{strict:false});
  assert.match(await admin.innerText('#delivery'),/events@example.test/);
  await open();
  assert.equal(await page.getByText('Set time',{exact:false}).count(),1);
  assert(!(await admin.innerText('#entries')).includes('Your name'));
  await admin.click('#pause');
  await admin.waitForSelector('text=Intake paused.');
  assert.equal((await fetch(origin+'/api/forms/inquiry')).status,410);
  await admin.click('#pause');
  await admin.waitForSelector('text=Intake resumed.');
  await admin.setViewportSize({width:320,height:700});
  assert(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if (process.env.CAPTURE) await admin.screenshot({path:process.env.CAPTURE+'/admin320.png'});
  const plain=await browser.newPage({javaScriptEnabled:false});
  await plain.goto(origin+'/#inquire',{waitUntil:'domcontentloaded'});
  assert(await plain.locator('.inquiry a[href^="tel:"]').isVisible());
  assert.deepEqual(errors,[]);
});

test('a simulated provider failure retries the original recipient, payload and idempotency key', async t=>{
  const {origin,db,dispose} = await preview(18819);
  t.after(dispose);
  const {dispatch, default:worker}=await import('./worker.mjs');
  const data=submission();
  const request = new Request(origin+'/api/forms/inquiry',{method:'POST',headers:{
    Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await fetch(request)).status,201);
  const env={INQUIRIES:db,MODE:'review',SITE_BASE:origin,SESSION:'local',RESEND_API_KEY:'fictional'};
  await db.prepare("UPDATE inquiry_mail SET state='pending'").run();
  const sent=[];
  const capture=async(url,init)=>{
    sent.push([url,init.headers['Idempotency-Key'],JSON.parse(init.body)]);
    return sent.length===1 ? new Response('',{status:503}) : Response.json({id:'simulated'});
  };
  await dispatch(env,capture);
  assert.equal(sent.length,0);
  env.SITE_BASE='https://zemabar.com';
  const result=await worker.fetch(new Request(env.SITE_BASE+'/api/forms/inquiry'),env);
  assert.equal(result.status,503);
  await dispatch(env,capture);
  await db.prepare('UPDATE inquiry_mail SET due=0').run();
  await dispatch(env,capture);
  await dispatch(env,capture);
  assert.equal(sent.length,2);
  assert.deepEqual(sent[0],sent[1]);
  assert.deepEqual(sent[0][2].to,['bar@hotelzazz.com']);
  assert.equal(sent[0][2].reply_to,sample.email);
  assert.equal((await db.prepare('SELECT state FROM inquiry_mail').first()).state,'accepted');
  await db.prepare('UPDATE inquiries SET created=0').run();
  await worker.scheduled({}, {...env,RESEND_API_KEY:''});
  assert.equal((await db.prepare('SELECT count(*) n FROM inquiries').first()).n,0);
});

test('only published addresses get independent notices, removals cancel queued jobs, empty keeps inbox',async t=>{
  const {origin,db,dispose}=await preview(18820);
  t.after(dispose);
  const {dispatch}=await import('./worker.mjs');
  const api=origin+'/api/forms/';
  const headers={Origin:origin,'Content-Type':'application/json'};
  const post=(route,data)=>fetch(api+route,{method:'POST',headers,body:JSON.stringify(data)});
  headers.Cookie=(await post('review',{})).headers.get('set-cookie').split(';')[0];
  const admin=()=>fetch(api+'admin',{headers}).then(r=>r.json());
  const {draft}=await admin();
  const publish=(revision,recipients)=>post('admin',{operation:'publish',revision,draft:{...draft,recipients}});
  const team='team@example.test';
  assert.equal((await publish(1,['invalid'])).status,422);
  assert.equal((await publish(1,[team,team.toUpperCase(),'bar@hotelzazz.com'])).status,200);
  assert.deepEqual((await admin()).recipients,[team,'bar@hotelzazz.com']);
  assert.doesNotMatch(await (await fetch(api+'inquiry')).text(),/recipients|hotelzazz|example.test/);
  const message={...submission(),version:2};
  assert.equal((await post('inquiry',message)).status,201);
  assert.equal((await post('inquiry',message)).status,200);
  const entries=(await admin()).entries;
  assert.equal(entries.length,1);
  assert.equal(entries[0].mail.length,2);
  const sent=[];
  const deliver=async()=>{
    await db.prepare("UPDATE inquiry_mail SET state='pending' WHERE state='preview'").run();
    await dispatch({SITE_BASE:'https://zemabar.com',RESEND_API_KEY:'fixture',INQUIRIES:db},async (url,init)=>{
      sent.push({key:init.headers['Idempotency-Key'],to:JSON.parse(init.body).to});
      return Response.json({id:'simulated'});
    });
  };
  await deliver();
  assert.equal(new Set(sent.map(x=>x.key)).size,2);
  assert.deepEqual(sent.map(x=>x.to).sort(),[['bar@hotelzazz.com'],[team]]);
  assert.equal((await post('inquiry',{...submission(),version:2})).status,201);
  assert.equal((await publish(2,[team])).status,200);
  await deliver();
  assert.deepEqual(sent.slice(2).map(x=>x.to),[[team]]);
  assert.equal((await publish(3,[])).status,200);
  assert.equal((await post('inquiry',{...submission(),version:4})).status,201);
  const inbox=(await admin()).entries;
  assert.equal(inbox.length,3);
  assert.deepEqual(inbox.find(row=>row.version===4).mail,[]);
  assert.equal(await db.prepare("SELECT count(*) AS n FROM inquiry_mail WHERE state='cancelled'").first('n'),1);
});
