import {mountPasswordlessEntry,mountAdminAccount} from '../../_includes/dust-wave-platform/packages/admin-shell/src/passwordless-entry.js';
const form=document.querySelector('[data-sign-in]');
if(form)mountPasswordlessEntry(form,{origin:'https://zema-forms.jogo.workers.dev',action:'zema_admin',home:'/admin/forms/website/'});
const account=document.querySelector('[data-account]');
if(account)mountAdminAccount(account,{csrfToken:document.querySelector('meta[name=csrf]').content,
  login:'https://zemabar.com/admin/',directory:'/v1/admin/users'});
