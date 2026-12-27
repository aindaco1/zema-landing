import { createEmailList } from './email-list.js';
import { mountAccessibleTabs } from './tabs.js';
import { mountUnsavedChangesGuard } from './unsaved-changes.js';
import { maxFields, recipientAddress, recipientLimit } from './contract.js';

const $ = selector => document.querySelector(selector);
const status = $('#status');
const api = location.hostname==='127.0.0.1' ? '/api/forms/admin' : '/admin/forms/api';
let state, baseline;
const dirty = () => Boolean(state && JSON.stringify(state.draft) !== baseline);
mountUnsavedChangesGuard({hasUnsavedChanges:dirty});
mountAccessibleTabs($('.inquiry-panes'),{storage:null});

function updateActions() {
  const edited = dirty();
  $('[name=save]').disabled = !edited;
  $('#pause').disabled = edited;
  $('#state').textContent = (local?'Local review · no email sent · ':'')+
    (state.paused?'Paused':'Live')+' · version '+state.live+(edited?' · Unsaved edits':'');
  if (edited) status.textContent = '';
}
const element = (name,text) => {
  const node = document.createElement(name);
  if (text) node.textContent = text;
  return node;
};
const local = location.hostname === '127.0.0.1';
const send=local?fetch:(await import('/admin/dashboard.js')).dashboard.fetch;
function input(parent,label,copy,max) {
  const wrap = element('label');
  wrap.className = 'field';
  wrap.append(element('span',label));
  const control = element(max > 160 ? 'textarea':'input');
  control.value = copy.en;
  control.required = true;
  control.maxLength = max;
  control.oninput = () => { copy.en = control.value; updateActions(); };
  wrap.append(control);
  parent.append(wrap);
}
function questions() {
  const parent = $('#questions');
  parent.replaceChildren();
  $('#add').disabled = state.draft.fields.length >= maxFields;
  for (const [index,field] of state.draft.fields.entries()) {
    const row = element('div');
    const extra = field.id.startsWith('f_');
    const name = field.id[0].toUpperCase() + field.id.slice(1).replaceAll('_',' ');
    input(row, extra ? 'Additional question' : name + (field.required?' · required':' · optional'),field.label,140);
    if (field.options) {
      const group = element('details');
      group.append(element('summary','Event choices'));
      const choices = element('div');
      choices.className = 'stack';
      group.append(choices);
      field.options.forEach((o,i)=>input(choices,'Choice '+(i+1),o.label,160));
      row.append(group);
    }
    if (extra) {
      row.dataset.extra = '';
      const toggle = element('input'), label = element('label','Required');
      toggle.type = 'checkbox';
      toggle.checked = field.required;
      toggle.onchange = () => { field.required = toggle.checked; updateActions(); };
      label.prepend(toggle);
      const remove = element('button','Remove');
      remove.type='button';
      remove.setAttribute('aria-label','Remove question '+(index+1));
      remove.onclick=()=>{ state.draft.fields.splice(state.draft.fields.indexOf(field),1); questions(); updateActions(); ($('#questions [data-extra] input')||$('#add')).focus(); };
      const tools = element('div');
      tools.className='tools';
      tools.append(label,remove);
      row.append(tools);
    }
    parent.append(row);
  }
}
$('#add').onclick = () => {
  state.draft.fields.push({id:'f_'+crypto.randomUUID(),type:'text',max:500,label:{en:''},help:{en:''},
    placeholder:{en:''},autocomplete:'off',required:false});
  questions();
  updateActions();
  [...document.querySelectorAll('[data-extra] input')].at(-2).focus();
};
function inbox(entries) {
  const box = $('#entries');
  box.replaceChildren();
  if (!entries.length) box.append(element('p','No inquiries yet.'));
  for (const {payload,created,version,mail} of entries) {
    const item = element('details');
    const state = [...new Set(mail.map(job=>job.state))].join(', ') || 'Inbox only';
    item.append(element('summary',new Date(created).toLocaleString()+' · '+state+' · v'+version),
      ...mail.map(job=>element('p',job.recipient+' · '+job.state)),element('p','Reply to '+payload.reply_to),
      element('strong',payload.subject),element('pre',payload.text));
    box.append(item);
  }
}
async function load(onlyInbox=false) {
  const response = await send(api);
  if (!response.ok) {
    $('#login').hidden=!local;
    if (!local) status.textContent='Sign in at zemabar.com/admin/ to continue.';
    return;
  }
  const data = await response.json();
  inbox(data.entries);
  if (onlyInbox) return;
  state=data;
  baseline=JSON.stringify(state.draft);
  $('#login').hidden=true;
  $('.inquiry-panes').hidden=false;
  updateActions();
  $('#delivery').textContent=state.recipients.length
    ? 'Published recipients · '+state.recipients.join(', ')+'. Replies go to the guest.' : 'Published form · Inbox only';
  $('#pause').textContent=state.paused?'Resume':'Pause';
  const parent = $('#settings');
  parent.replaceChildren(createEmailList(document,{
    id:'form-recipients', label:'Send submissions to', values:state.draft.recipients,
    hint:'Press Enter after each address. Each recipient gets the full inquiry. Leave empty for inbox only.',
    error:'Enter up to five valid email addresses.', removeLabel:address=>'Remove '+address,
    limit:recipientLimit, normalize:recipientAddress, onChange:values=>{state.draft.recipients=values;updateActions();}
  }));
  $('#form-recipients').placeholder = 'Add email address';
  const copy = element('div');
  copy.className = 'pair';
  input(copy,'Button',state.draft.submit,60);
  input(copy,'Confirmation',state.draft.sent,1000);
  parent.append(copy);
  questions();
}
async function change(operation) {
  if (['publish','save'].includes(operation) && !$('.admin-email-list').validate()) {
    $('#form-recipients').focus();
    return;
  }
  const response = await send(api,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({operation,revision:state.revision,draft:state.draft})});
  if (!response.ok) {
    status.textContent=response.status===409?'Another edit was saved. Reload before continuing.':'Check your questions and try again.';
    return;
  }
  await load();
  status.textContent=({publish:'Published. Refresh the inquiry page to see it.',save:'Draft saved.',pause:'Intake paused.',resume:'Intake resumed.'})[operation];
}
function failed(){ status.textContent='Could not confirm changes. Refresh to check the current version.'; }
$('#login').onclick=async()=>{await fetch('/api/forms/review',{method:'POST'});await load();};
$('#refresh').onclick=()=>load(true).catch(failed);
$('#pause').onclick=()=>change(state.paused?'resume':'pause').catch(failed);
$('#editor form').onsubmit=e=>{
  e.preventDefault();
  if (e.submitter) change(e.submitter.name).catch(failed);
};
load().catch(failed);
