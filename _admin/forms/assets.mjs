import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
const shared = '_includes/dust-wave-platform/packages/';
const admin = shared+'admin-shell/src/';
if (process.argv[2]==='public') {
  const out = '_site/api/forms/';
  await mkdir(out,{recursive:true});
  await copyFile('_admin/forms/embed.js',out+'embed.js');
  await copyFile(admin+'turnstile-browser.js',out+'turnstile-size.js');
  const page = await readFile('_site/index.html','utf8');
  if (!page.includes('https://zema-forms.jogo.workers.dev/api/forms/inquiry') ||
      !page.includes('data-venue-module') || page.includes('formspree.io')) throw Error('Unexpected venue endpoint');
} else if (process.argv[2]==='admin') {
  const out = '.wrangler/venue-assets/admin/forms/';
  await mkdir(out,{recursive:true});
  for (const name of ['multi-item-input-browser.js','email-list.js','email-list.css']) await copyFile(admin+name,out+name);
  await copyFile(shared+'form-core/src/contract.js',out+'contract.js');
  await copyFile('_admin/forms/admin.js',out+'admin.js');
  const html = await readFile('_admin/forms/admin.html','utf8');
  await writeFile(out+'admin.html',html.replace('href="/assets/', 'href="https://zemabar.com/assets/'));
} else throw Error('Choose public or admin assets');
