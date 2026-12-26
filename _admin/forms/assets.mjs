import {loginAssets} from './login-build.mjs';
import {build} from 'esbuild';
import {documentFor} from './venue.mjs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
const shared = '_includes/dust-wave-platform/packages/';
const admin = shared+'admin-shell/src/';
if (process.argv[2]==='public') {
  await loginAssets('_site',false);
  const {sha,values}=documentFor(await readFile('_data/frames.yml','utf8'));
  await writeFile('_site/assets/venue.json',JSON.stringify({sha,values}));
  const out = '_site/api/forms/';
  await mkdir(out,{recursive:true});
  await copyFile('_admin/forms/embed.js',out+'embed.js');
  await copyFile(admin+'turnstile-browser.js',out+'turnstile-size.js');
  const page = await readFile('_site/index.html','utf8');
  if (!page.includes('https://zema-forms.jogo.workers.dev/api/forms/inquiry') ||
      !page.includes('data-venue-module') || page.includes('formspree.io')) throw Error('Unexpected venue endpoint');
} else if (process.argv[2]==='admin') {
  await loginAssets('.wrangler/venue-assets',true);
  const out = '.wrangler/venue-assets/admin/forms/';
  await mkdir(out,{recursive:true});
  for (const name of ['multi-item-input-browser.js','email-list.js','email-list.css']) await copyFile(admin+name,out+name);
  await copyFile(shared+'form-core/src/contract.js',out+'contract.js');
  await copyFile('_admin/forms/admin.js',out+'admin.js');
  const html = await readFile('_admin/forms/admin.html','utf8');
  const hosted=text=>text.replaceAll('="/assets/', '="https://zemabar.com/assets/');
  await writeFile(out+'admin.html',hosted(html).replace('href="/#inquire"','href="https://zemabar.com/#inquire"').replace('</strong>','</strong><a href="/admin/forms/website/">Website editor</a><button type="button" data-account>Account</button>'));
  await build({entryPoints:['_admin/forms/venue.js'],outfile:out+'venue.js',bundle:true,format:'esm',target:'es2022',platform:'browser'});
  await copyFile('_admin/forms/venue.css',out+'venue.css');
  const editor=await readFile('_admin/forms/venue.html','utf8');
  await writeFile(out+'venue.html',hosted(editor).replace('href="/"','href="https://zemabar.com/"')
    .replace('<span class="badge">Local review</span>','<button type="button" data-account>Account</button>').replace('id="login"','id="login" hidden')
    .replace('Drafts stay on this computer.','Save your draft, then preview it to publish.'));
  // Reuse the public Liquid sections. Forms, scripts and embeds stay inactive.
  let template=(await readFile('index.html','utf8')).replace(/^---[\s\S]*?---/,'');
  for(const [tag,file] of template.matchAll(/{% include (frame-[a-z]+\.html) [^%]*%}/g)){
    let part=await readFile('_includes/'+file,'utf8');
    if(file==='frame-form.html')part=part.split('{% assign action')[0]+'</section>';
    template=template.replace(tag,()=>part.replaceAll('include.content','content').replaceAll('include.','content.'));
  }
  await writeFile(out+'template.json',JSON.stringify(template));
} else throw Error('Choose public or admin assets');
