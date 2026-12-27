const form = document.querySelector('[data-venue-module]');
const status = form.querySelector('[data-form-status]');
const submit = form.querySelector('[type=submit]');
const verification = form.querySelector('[data-verification]');
const retry = form.querySelector('[data-retry]');
const fields = form.querySelector('[data-venue-fields]');
const call = 'You can also call ' + form.dataset.phoneDisplay + '.';
let widget, token, view, observer;

function message(text, error = false) {
  status.setAttribute('role', error ? 'alert' : 'status');
  status.textContent = text;
}

function renderField(field) {
  const label = document.createElement('label');
  const caption = document.createElement('span');
  const note = document.createElement('small');
  note.textContent = field.required ? '(required)' : '(optional)';
  caption.append(field.label, ' ', note);
  const input = document.createElement(['select','textarea'].includes(field.type) ? field.type : 'input');
  if (input.tagName === 'INPUT') input.type = field.type;
  input.name = field.id;
  input.autocomplete = field.autocomplete;
  input.required = field.required;
  if (field.type === 'number') { input.min = '1'; input.step = '1'; input.inputMode = 'numeric'; }
  if (field.type === 'tel') input.inputMode = 'tel';
  if (field.type === 'textarea') { label.className = 'form-grid__wide'; input.rows = 6; }
  if (field.type === 'select') {
    input.add(new Option('Choose one',''));
    for (const option of field.options) input.add(new Option(option.label, option.id));
  } else input.maxLength = field.max;
  input.addEventListener('input', () => input.setCustomValidity(''));
  label.append(caption, input);
  fields.append(label);
}

function ready(value) {
  token = value;
  retry.hidden = Boolean(value);
  submit.disabled = !token || form.hasAttribute('aria-busy');
  if (value) {
    if (status.dataset.verification) message('');
    delete status.dataset.verification;
  } else {
    status.dataset.verification = 'failed';
    message('Please verify again. ' + call, true);
  }
}
function verify() {
  submit.disabled = true;
  token = '';
  if (view.simulate && location.hostname === '127.0.0.1') {
    const check = document.createElement('button');
    check.type = 'button';
    check.className = 'button button--dark';
    check.textContent = 'Verify locally';
    check.onclick = () => { check.disabled = true; check.textContent = 'Verified locally'; ready('review'); };
    verification.replaceChildren(check);
    return;
  }
  if (widget !== undefined) { window.turnstile.reset(widget); return; }
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.onerror = () => ready('');
  script.onload = () => {
    let size;
    observer = new ResizeObserver(() => {
      const options = window.DustWaveAdminShellTurnstile.options(verification);
      if (options.size === size) return;
      size = options.size;
      if (widget !== undefined) window.turnstile.remove(widget);
      token = '';
      submit.disabled = true;
      widget = window.turnstile.render(verification, {
        sitekey:view.siteKey, action:'inquiry', theme:'dark', ...options, callback:ready, 'response-field':false,
        'expired-callback':()=>ready(''), 'error-callback':()=>ready('')
      });
    });
    observer.observe(verification);
  };
  document.head.append(script);
}
retry.onclick = verify;
async function load() {
  const response = await fetch(form.action, { signal:AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error();
  view = await response.json();
  view.fields.forEach(renderField);
  form.querySelector('[data-venue-privacy]').textContent = view.privacy;
  submit.firstChild.textContent = view.submit + ' ';
  if (view.simulate) message('Local preview. No email will be sent.');
  else await import('/api/forms/turnstile-size.js');
  verify();
}
load().catch(() => message('Inquiries are unavailable right now. ' + call, true));

// One submit listener owns both modes. An uncertain retry keeps its original receipt key.
let receipt, last;
form.venue = {
  async send(data) {
    // Only configured fields are answers. Verification travels separately.
    const answers = Object.fromEntries(view.fields.map(({id})=>[id,data.get(id)]));
    const trap = data.get('_gotcha');
    const snapshot = JSON.stringify(answers);
    if (snapshot !== last) { receipt = crypto.randomUUID(); last = snapshot; }
    const body = JSON.stringify({answers,trap,token,version:view.version,receipt});
    token = '';
    const response = await fetch(form.action, { method:'POST', body, signal:AbortSignal.timeout(15000),
      headers:{'Content-Type':'application/json'} });
    const result = await response.json();
    if (result.ok && response.ok) {
      last = undefined;
      form.reset();
      message(view.simulate ? 'Saved in the local inbox. No email was sent. Confirmation preview — ' + view.sent : view.sent);
      status.focus({preventScroll:true});
      return;
    }
    const target = form.elements.namedItem(result.invalid?.[0]);
    if (target) {
      target.setCustomValidity('Check this field and try again.');
      target.reportValidity();
    }
    message(response.status === 409 ? 'The form changed. Please reload before sending.' :
      'Check your details and verify again. ' + call, true);
  },
  reset:verify
};
