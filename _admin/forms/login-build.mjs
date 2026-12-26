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
    const enter=html.replace('Website admin</h1>','Confirm sign-in</h1>')
      .replace(/<label>[\s\S]*?<button /,'<button ').replace('Email me a sign-in link','Continue to dashboard')
      .replace('Your link will be valid for 15 minutes.','Only continue if you requested this email.')
      .replace(/<a href=.*?<\/a>/,'<a href="'+site+'/admin/">Request a new link</a>')
      .replaceAll('/assets/',site+'/assets/').replace('/admin/login.js','/entry/account.js').replace('/admin/login.css','/entry/login.css');
    await writeFile(dir+'enter.html',enter);
  }else await writeFile(dir+'index.html',html);
  await writeFile(dir+'login.css',hosted?css.replaceAll('/assets/',site+'/assets/'):css);
}
