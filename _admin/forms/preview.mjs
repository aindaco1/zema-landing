import {dashboard} from './dashboard.mjs';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extname } from 'node:path';
import { service } from './venue.mjs';
import { starter, valid } from './model.mjs';

const mime = {'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8',
  '.woff2':'font/woff2','.mp4':'video/mp4','.mp3':'audio/mpeg','.webp':'image/webp',
  '.jpg':'image/jpeg','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const routes = {
  '/':'../../.wrangler/review/index.html',
  '/api/forms/embed.js':'embed.js',
  '/api/forms/turnstile-size.js':'../../_includes/dust-wave-platform/packages/admin-shell/src/turnstile-browser.js',
  '/admin/forms/contract.js':'../../_includes/dust-wave-platform/packages/form-core/src/contract.js',
  '/admin/forms/email-list.js':'../../_includes/dust-wave-platform/packages/admin-shell/src/email-list.js',
  '/admin/forms/email-list.css':'../../_includes/dust-wave-platform/packages/admin-shell/src/email-list.css',
  '/admin/forms/multi-item-input-browser.js':'../../_includes/dust-wave-platform/packages/admin-shell/src/multi-item-input-browser.js',
  '/admin/forms/venue.css':'venue.css', '/admin/forms/':'admin.html', '/admin/forms/admin.js':'admin.js'
};
async function assets(request,website) {
  const {pathname} = new URL(request.url);
  if(website&&pathname==='/admin/forms/venue.js'){
    return new Response(website,{headers:{'Content-Type':'text/javascript','Cache-Control':'no-store'}});
  }
  const venueFiles={'/admin/forms/website/':'venue.html'};
  const file = (website&&venueFiles[pathname]) || routes[pathname] || (/^\/assets\/[\w./-]+$/.test(pathname) && '../../.wrangler/review'+pathname);
  if (!file) return new Response('Outside the review',{status:404});
  let data = await readFile(new URL(file,import.meta.url)).catch(()=>null);
  if (!data) return new Response('Not found',{status:404});
  if(file==='admin.html'||file==='venue.html'){
    data=Buffer.from(dashboard(data.toString(),file==='venue.html'?'website':'forms',false));
  }
  const headers = {'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store',
    'Content-Security-Policy':"connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Accept-Ranges':'bytes'};
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range')||'');
  if (!range) return new Response(data,{headers});
  const start = Number(range[1]), end = Math.min(data.length-1,Number(range[2]||data.length-1));
  if (start>end) return new Response(null,{status:416});
  headers['Content-Range']='bytes '+start+'-'+end+'/'+data.length;
  return new Response(data.subarray(start,end+1),{status:206,headers});
}

export async function preview(port=18810,folder=null) {
  const website=folder&&(await build({entryPoints:[fileURLToPath(new URL('venue.js',import.meta.url))],
    bundle:true,format:'esm',target:'es2022',platform:'browser',external:['/admin/dashboard.js'],write:false})).outputFiles[0].text;
  const origin = 'http://127.0.0.1:'+port;
  const built = await build({entryPoints:[fileURLToPath(new URL('worker.mjs',import.meta.url))],
    bundle:true,format:'esm',target:'es2022',platform:'browser',write:false});
  const mf = new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port,workers:[{
    name:'venue-review',modules:true,script:built.outputFiles[0].text,compatibilityDate:'2026-08-28',
    d1Databases:['INQUIRIES'],bindings:{SITE_BASE:origin,SESSION:crypto.randomUUID(),MODE:'review',
      FORM_FROM:'ZEMA Vinyl Lounge <inquiry@example.test>'},
    outboundService:()=>new Response(null,{status:403}), serviceBindings:{ ASSETS:req=>assets(req,website),...(folder?{VENUE_REVIEW:service(folder)}:{}) }
  }]}));
  try {
    const db=await mf.getD1Database('INQUIRIES');
    const schema=(await Promise.all(['schema.sql','auth.sql'].map(path=>readFile(new URL(path,import.meta.url),'utf8')))).join('\n');
    const draft=starter();
    if (!valid(draft)) throw new Error('Invalid starter');
    const data=JSON.stringify(draft);
    await db.batch([...schema.split(';').filter(s=>s.trim()).map(s=>db.prepare(s)),
      db.prepare('INSERT INTO config VALUES(1,1,?,1,0)').bind(data),
      db.prepare('INSERT INTO versions VALUES(1,?,?)').bind(data,Date.now())]);
    return {origin,db,dispose:()=>mf.dispose()};
  } catch (error) { await mf.dispose(); throw error; }
}
if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const folder=process.argv.includes('--website')?'.cache/venue-review':null;
  const {origin}=await preview(Number(process.env.FORMS_PORT||(folder?18812:18810)),folder);
  if(folder)console.log('Website '+origin+'/admin/forms/website/ · Local drafts only');
  console.log('Venue '+origin+'/#inquire · Editor '+origin+'/admin/forms/ · Temporary storage, outbound mail blocked');
}
