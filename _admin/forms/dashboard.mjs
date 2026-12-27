import {renderAdminNavigation} from '../../_includes/dust-wave-platform/packages/admin-shell/src/navigation.js';

// The local and published editors load the same pinned browser modules.
export const inquiryAssets = ['multi-item-input-browser.js','email-list.js','email-list.css',
  'tabs.js','tabs-browser.js','unsaved-changes.js','unsaved-changes-browser.js'];

export function dashboard(html, page, hosted) {
  const website=hosted?'/admin/':'/admin/forms/website/';
  const forms='/admin/forms/';
  const site=hosted?'https://zemabar.com':'';
  const links=[[website,'Website'],[forms,'Inquiries']];
  const header=`<header>
    <a href="${site}/" target="_blank" rel="noopener"><img src="/assets/media/zema-logo-white.webp" alt="ZEMA Vinyl Lounge"></a>
    ${renderAdminNavigation(links,page==='website'?website:forms)}
    ${hosted?'<button type="button" data-account>Account</button>':'<span class="badge">Local review</span>'}
  </header>`;
  return html.replace('<!-- dashboard -->',header)
    .replaceAll('="/assets/', '="'+site+'/assets/')
    .replace('href="/#inquire"','href="'+site+'/#inquire"');
}
