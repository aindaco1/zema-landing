import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {staticAdminPage} from '../../_includes/dust-wave-platform/packages/admin-shell/src/static-admin-page.js';

export async function loginAssets(root){
  const src='_admin/forms/';
  const dir=root+'/admin/';
  const {vars:{API_BASE:origin}}=JSON.parse(await readFile(src+'wrangler.jsonc','utf8'));
  const login=await readFile(src+'login.html','utf8');
  await mkdir(dir,{recursive:true});
  await build({entryPoints:[src+'entry.js'],outfile:dir+'dashboard.js',format:'esm',bundle:true,
    platform:'browser',define:{ADMIN_API:JSON.stringify(origin)}});
  await copyFile(src+'login.css',dir+'login.css');
  await copyFile('_includes/dust-wave-platform/packages/admin-shell/src/passwordless-entry.css',dir+'account.css');
  return async (path,editor)=>{
    await mkdir(dir+path,{recursive:true});
    await writeFile(dir+path+'index.html',staticAdminPage({login,editor,origin}));
  };
}
