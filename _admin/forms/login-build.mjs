import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
const site='https://zemabar.com';
export async function loginAssets(root,hosted){
  const dir=root+(hosted?'/entry/':'/admin/');
  await mkdir(dir,{recursive:true});
  const html=await readFile('_admin/forms/login.html','utf8');
  const css=await readFile('_admin/forms/login.css','utf8');
  await build({entryPoints:['_admin/forms/entry.js'],outfile:dir+(hosted?'account.js':'login.js'),format:'esm',bundle:true,platform:'browser'});
  if(hosted){
    await copyFile('_includes/dust-wave-platform/packages/admin-shell/src/passwordless-entry.css',dir+'account.css');
    const enter=html.replace(/<h1>[\s\S]*?<\/form>/,
      '<div data-sign-in data-auto-exchange><p role="status">Opening dashboard…</p></div>')
    .replace(/<a href=.*?<\/a>/,'<a href="'+site+'/admin/">Request a new link</a>')
      .replaceAll('/assets/',site+'/assets/').replace('/admin/login.js','/entry/account.js').replace('/admin/login.css','/entry/login.css');
    await writeFile(dir+'enter.html',enter);
  }else await writeFile(dir+'index.html',html);
  await writeFile(dir+'login.css',hosted?css.replaceAll('/assets/',site+'/assets/'):css);
}
