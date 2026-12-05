/* M.O.Y.A. Academy — núcleo: conexión, sesión, idioma, navegación y componentes */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm';
import { ES } from './i18n.js';

const cfg = window.MOYA_SUPABASE;
export const FN = cfg.url + '/functions/v1/academy';
export const sb = createClient(cfg.url, cfg.anonKey, {
  auth: { storageKey: 'moya-academy-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

/* ---------------- Estado ---------------- */
export const S = { session: null, user: null, ctx: null, m: null, org: null, plan: null, lang: 'en', unread: 0 };

/* ---------------- Idioma ---------------- */
(function () {
  let l = null;
  try { l = localStorage.getItem('moya-academy-lang'); } catch (e) {}
  if (!l) l = /^es\b/i.test(navigator.language || '') ? 'es' : 'en';
  S.lang = l === 'es' ? 'es' : 'en';
  document.documentElement.lang = S.lang;
})();
export function setLang(l) {
  S.lang = l; document.documentElement.lang = l;
  try { localStorage.setItem('moya-academy-lang', l); } catch (e) {}
  route();
}
export function t(s, v) {
  let out = S.lang === 'es' && ES[s] ? ES[s] : s;
  if (v) out = out.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ''));
  return out;
}
export const langSwitch = () =>
  `<div class="lang" role="group" aria-label="Language"><button type="button" data-lang="en" aria-pressed="${S.lang === 'en'}">EN</button><button type="button" data-lang="es" aria-pressed="${S.lang === 'es'}">ES</button></div>`;

/* ---------------- Utilidades ---------------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
export const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
export const parseDay = (s) => { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export function fmtDate(s) {
  if (!s) return '—';
  const d = String(s).length <= 10 ? parseDay(s) : new Date(s);
  return d.toLocaleDateString(S.lang === 'es' ? 'es-US' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}
export const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const money = (n) => '$' + Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const COLORS = ['#2f63f0', '#5b32c9', '#137a3a', '#a85107', '#0b1d55', '#b42318', '#0369a1', '#4b7cf5'];
export const colorOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
export const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export const av = (n) => `<span class="av" style="background:${colorOf(n)}" aria-hidden="true">${esc(initials(n))}</span>`;
export const mini = (p) => `<div class="mini"><div class="bar${p >= 100 ? ' green' : ''}"><i style="width:${p}%"></i></div><span>${p}%</span></div>`;
export const tag = (txt, cls = '') => `<span class="tag ${cls}">${esc(txt)}</span>`;

const ICONS = {
  home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2 .6 3.3 2.5 3.6 5.5"/>',
  dept: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5zM4 19.5A1.5 1.5 0 0 0 5.5 21H20"/>',
  assign: '<path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  cert: '<circle cx="12" cy="9" r="6"/><path d="M8.5 13.5 7 22l5-3 5 3-1.5-8.5"/>',
  career: '<path d="M3 20h4v-6H3zM10 20h4V9h-4zM17 20h4V4h-4z"/>',
  chart: '<path d="M3 3v18h18M7 15l4-4 3 3 5-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M8 7h4M8 11h4M8 15h4M3 21h18"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19"/>',
  play: '<path d="m8 5 11 7-11 7z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  check: '<path d="m5 12 5 5 9-10"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  learn: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6z"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  left: '<path d="m15 18-6-6 6-6"/>'
};
export const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------------- Errores legibles ---------------- */
export function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.error)) || String(e || '');
  const map = [
    [/PLAN_LIMIT: (.*)/, (x) => t('Plan limit reached.') + ' ' + x[1]],
    [/READ_ONLY/, () => t('Your subscription is inactive: the academy is read-only. Contact Moya & Co. to reactivate it.')],
    [/NOT_ALLOWED|row-level security|permission denied/i, () => t('You do not have permission to do this.')],
    [/ALREADY_ACTIVE/, () => t('This person already has access.')],
    [/INVITE_OTHER_EMAIL: this invitation is for (.*)/, (x) => t('This invitation is for {e}. Sign in with that email.', { e: x[1] })],
    [/INVITE_INVALID/, () => t('This invitation is no longer valid. Ask your administrator for a new one.')],
    [/NO_ATTEMPTS_LEFT/, () => t('No attempts left. Your administrator can grant you another attempt.')],
    [/ALREADY_PASSED/, () => t('You already passed this assessment.')],
    [/QUIZ_EMPTY/, () => t('This assessment has no questions yet.')],
    [/COURSE_NOT_PUBLISHED/, () => t('Publish the course before assigning it.')],
    [/Invalid login credentials/i, () => t('Wrong email or password.')],
    [/duplicate key.*(email|ac_employees_org_id_email)/i, () => t('That email is already registered in this company.')],
    [/duplicate key/i, () => t('That name already exists.')],
    [/Failed to fetch|NetworkError/i, () => t('No connection. Check your internet and try again.')]
  ];
  for (const [re, fn] of map) { const x = m.match(re); if (x) return fn(x); }
  return S.lang === 'es' && ES[m] ? ES[m] : m || t('Something went wrong. Try again.');
}
export async function q(p) {
  const { data, error } = await p;
  if (error) throw error;
  return data;
}

/* ---------------- Avisos y diálogos ---------------- */
export function toast(msg, bad) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = msg; el.classList.toggle('bad', !!bad); el.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), bad ? 4200 : 2600);
}
export const fail = (e) => toast(errMsg(e), true);

/* Diálogo con formulario. onSubmit(form, dlg) → true para cerrar */
export function dialog({ title, body, submit, cancel = t('Cancel'), wide, onSubmit, danger, onOpen }) {
  const d = document.createElement('dialog');
  d.className = 'dlg' + (wide ? ' wide' : '');
  d.innerHTML = `<form method="dialog" novalidate><div class="dlg-h"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="${t('Close')}">${ic('x')}</button></div>
    <div class="dlg-b"><div class="err" hidden></div>${body}</div>
    <div class="dlg-f">${cancel ? `<button type="button" class="btn btn-ghost" data-close>${esc(cancel)}</button>` : ''}${submit ? `<button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}">${esc(submit)}</button>` : ''}</div></form>`;
  document.body.appendChild(d);
  const form = d.querySelector('form'), err = d.querySelector('.err');
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) d.close(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!onSubmit) return d.close();
    const btn = form.querySelector('[type=submit]'); err.hidden = true;
    for (const el of form.querySelectorAll('[required]')) {
      if (!String(el.value).trim()) { el.focus(); err.textContent = t('Please fill in the required fields.'); err.hidden = false; return; }
    }
    if (btn) btn.disabled = true;
    try { if ((await onSubmit(form, d)) !== false) d.close(); }
    catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    finally { if (btn) btn.disabled = false; }
  });
  d.showModal();
  if (onOpen) onOpen(d);
  const first = form.querySelector('.dlg-b input:not([type=hidden]), .dlg-b select, .dlg-b textarea');
  if (first) first.focus();
  return d;
}
export const confirmDlg = (title, text, ok, danger = true) => new Promise((res) => {
  const d = dialog({ title, body: `<p>${esc(text)}</p>`, submit: ok, danger, onSubmit: () => { res(true); return true; } });
  d.addEventListener('close', () => res(false));
});
export function copyField(value) {
  return `<div class="copybox"><input class="in" readonly value="${esc(value)}" aria-label="${t('Link')}"><button type="button" class="btn btn-dark btn-sm" data-copy="${esc(value)}">${ic('copy')}${t('Copy')}</button></div>`;
}
document.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-copy]');
  if (c) { try { await navigator.clipboard.writeText(c.dataset.copy); toast(t('Copied')); } catch (x) { const i = c.parentElement.querySelector('input'); if (i) { i.select(); } toast(t('Select the text and copy it')); } }
  const l = e.target.closest('[data-lang]');
  if (l) setLang(l.dataset.lang);
});

export function download(name, text, type = 'text/csv') {
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const csv = (rows) => rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');

/* ---------------- Sesión y contexto ---------------- */
export async function loadContext() {
  const { data } = await sb.auth.getSession();
  S.session = data.session; S.user = data.session?.user || null;
  if (!S.user) { S.ctx = null; S.m = null; return; }
  S.ctx = await q(sb.rpc('ac_context'));
  const ms = S.ctx.memberships || [];
  let want = null; try { want = localStorage.getItem('moya-academy-org'); } catch (e) {}
  S.m = ms.find((m) => m.org_id === want) || ms[0] || null;
  await loadOrg();
}
export async function loadOrg() {
  S.org = null; S.plan = null; S.orgAt = Date.now();
  if (!S.m) return;
  S.org = await q(sb.from('ac_orgs').select('*').eq('id', S.m.org_id).single());
  S.plan = await q(sb.from('ac_plans').select('*').eq('id', S.org.plan_id).single());
  refreshUnread();
}
export async function refreshUnread() {
  if (!S.m) return;
  const { count } = await sb.from('ac_notifications').select('id', { count: 'exact', head: true })
    .eq('employee_id', S.m.employee_id).is('read_at', null);
  S.unread = count || 0;
  const dot = $('#bell-dot'); if (dot) { dot.textContent = S.unread; dot.hidden = !S.unread; }
}
export function switchOrg(id) { try { localStorage.setItem('moya-academy-org', id); } catch (e) {} S.m = (S.ctx.memberships || []).find((m) => m.org_id === id); loadOrg().then(() => go('#/')); }
export const isAdmin = () => S.m && ['owner', 'admin'].includes(S.m.role);
export const isStaff = () => S.m && ['owner', 'admin', 'manager'].includes(S.m.role);
export const writable = () => S.org && ['trialing', 'active', 'past_due'].includes(S.org.status);
export const roleName = (r) => ({ owner: t('Owner'), admin: t('Administrator'), manager: t('Manager'), employee: t('Employee') }[r] || r);
export const appUrl = () => location.origin + location.pathname;

/* ---------------- Navegación ---------------- */
const routes = [];
export const on = (pattern, view, opts = {}) => routes.push({ re: new RegExp('^' + pattern.replace(/:(\w+)/g, '([^/]+)') + '$'), view, ...opts });
export const go = (h) => { if (location.hash === h) route(); else location.hash = h; };
let busy = 0;
export async function route() {
  let h = location.hash.replace(/^#/, '') || '/';
  if (/access_token|type=recovery|error_description/.test(h)) return; // lo procesa Supabase
  const my = ++busy;
  const r = routes.find((x) => x.re.test(h)) || routes.find((x) => x.notFound);
  const args = h.match(r.re)?.slice(1).map(decodeURIComponent) || [];
  if (!r.public && !S.user) { sessionStorage.setItem('moya-academy-after', '#' + h); return go('#/login'); }
  // El plan y el estado de la empresa pueden cambiar (Super Admin, vencimientos): se refrescan al navegar
  if (!r.public && S.m && Date.now() - (S.orgAt || 0) > 15000) { try { await loadOrg(); } catch (e) { console.error(e); } if (my !== busy) return; }
  const root = $('#app');
  try {
    const html = await r.view(...args);
    if (my !== busy || html === undefined) return;
    if (r.public) root.innerHTML = html;
    else { renderShell(h); $('#main').innerHTML = html; $('#main').focus({ preventScroll: true }); }
    if (r.after) r.after(...args);
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    if (my !== busy) return;
    const box = r.public ? root : (renderShell(h), $('#main'));
    box.innerHTML = `<div class="panel"><div class="empty"><b>${t('Something went wrong')}</b>${esc(errMsg(e))}<br><button class="btn btn-ghost btn-sm" onclick="location.reload()">${t('Reload')}</button></div></div>`;
  }
}
window.addEventListener('hashchange', route);

/* ---------------- Marco (menú lateral) ---------------- */
function navItems() {
  const a = [];
  if (S.m) {
    if (isStaff()) {
      a.push(['g', t('Company')], ['/', t('Dashboard'), 'home'], ['/employees', t('Employees'), 'users']);
      if (isAdmin()) a.push(['/structure', t('Departments & positions'), 'dept']);
      a.push(['g', t('Academy')]);
      if (isAdmin()) a.push(['/courses', t('Course Builder'), 'book']);
      a.push(['/assignments', t('Training assignments'), 'assign'], ['/certifications', t('Certifications'), 'cert'],
        ['g', t('Development')], ['/career', t('Career Blueprint'), 'career'], ['/reports', t('Reports'), 'chart']);
      if (isAdmin()) a.push(['/settings', t('Company settings'), 'gear']);
      a.push(['g', t('My learning')]);
    }
    a.push([isStaff() ? '/learn' : '/', t('My Academy'), 'learn'], ['/my/certificates', t('My certifications'), 'cert'], ['/my/career', t('My career path'), 'career'], ['/notifications', t('Notifications'), 'bell']);
  }
  if (S.ctx?.platform) a.push(['g', 'M.O.Y.A. Platform'], [S.m ? '/platform' : '/', t('Companies'), 'building'], ['/platform/plans', t('Plans & pricing'), 'card']);
  return a;
}
function renderShell(h) {
  const root = $('#app');
  const cur = '/' + (h.split('/')[1] || '');
  if (!$('#main')) {
    root.innerHTML = `<div class="top"><button type="button" class="icon-btn" id="menu-btn" aria-label="${t('Menu')}">${ic('menu')}</button><b id="top-title"></b>
      <a class="icon-btn bell" href="#/notifications" aria-label="${t('Notifications')}">${ic('bell')}<span class="dot" id="bell-dot2" hidden></span></a></div>
      <div class="shell"><aside class="side" id="side"></aside><main class="main" id="main" tabindex="-1"></main></div>`;
    $('#menu-btn').addEventListener('click', () => toggleMenu(true));
  }
  const ms = S.ctx?.memberships || [];
  const orgName = S.m ? S.m.org_name : 'M.O.Y.A. Platform';
  let side = `<div class="org"><span class="logo" style="background:${S.m ? colorOf(S.m.org_name) : 'var(--navy)'}">${esc(initials(orgName))}</span><div style="min-width:0"><b>${esc(orgName)}</b><small>${S.m ? esc(roleName(S.m.role)) + (S.plan ? ' · ' + esc(S.plan.name) : '') : 'Super Admin'}</small>
    ${ms.length > 1 ? `<select id="org-switch" aria-label="${t('Company')}">${ms.map((m) => `<option value="${m.org_id}"${m.org_id === S.m?.org_id ? ' selected' : ''}>${esc(m.org_name)}</option>`).join('')}</select>` : ''}</div></div>`;
  for (const it of navItems()) {
    if (it[0] === 'g') side += `<div class="grp">${esc(it[1])}</div>`;
    else {
      const active = it[0] === h || (it[0] !== '/' && (h.startsWith(it[0] + '/') || h === it[0])) || (it[0] === '/' && (h === '/' || h === ''));
      side += `<a class="nav" href="#${it[0]}"${active ? ' aria-current="page"' : ''}>${ic(it[2])}${esc(it[1])}${it[0] === '/notifications' ? `<span class="tag tag-red" id="bell-dot" ${S.unread ? '' : 'hidden'} style="margin-left:auto">${S.unread}</span>` : ''}</a>`;
    }
  }
  side += `<div class="side-foot">${langSwitch()}<span class="who">${esc(S.user?.email || '')}</span>
    <button type="button" class="nav" id="logout">${ic('out')}${t('Sign out')}</button>
    <span class="power"><img src="../assets/img/moya-mark-sm.png" alt="">M.O.Y.A. Academy · Moya &amp; Co.</span></div>`;
  $('#side').innerHTML = side;
  $('#top-title').textContent = orgName;
  const d2 = $('#bell-dot2'); if (d2) { d2.textContent = S.unread; d2.hidden = !S.unread; }
  $('#logout').onclick = async () => { await sb.auth.signOut(); S.user = null; S.ctx = null; S.m = null; $('#app').innerHTML = ''; go('#/login'); };
  const sw = $('#org-switch'); if (sw) sw.onchange = () => switchOrg(sw.value);
  $('#side').onclick = (e) => { if (e.target.closest('a')) toggleMenu(false); };
  toggleMenu(false);
}
function toggleMenu(open) {
  $('#side')?.classList.toggle('open', open);
  let s = $('#scrim');
  if (open && !s) { s = document.createElement('div'); s.id = 'scrim'; s.className = 'scrim'; s.onclick = () => toggleMenu(false); document.body.appendChild(s); }
  if (!open && s) s.remove();
}
export function resetShell() { $('#app').innerHTML = ''; }

/* Encabezado de página + avisos de suscripción */
export function head(title, sub, act) {
  let b = '';
  if (S.org && isStaff()) {
    const st = S.org.status;
    if (st === 'trialing' && S.org.trial_ends_at) {
      const days = Math.max(0, Math.ceil((new Date(S.org.trial_ends_at) - new Date()) / 864e5));
      b = `<div class="banner trial">${ic('shield')}<span>${t('Free trial: {n} days left.', { n: days })} ${t('Plan')}: <b>${esc(S.plan?.name || '')}</b> · ${t('up to {n} employees', { n: (S.plan?.max_employees || 0) + (S.org.extra_employees || 0) })}.</span></div>`;
    } else if (st === 'past_due') b = `<div class="banner warn">${t('Payment pending. Contact Moya & Co. to keep your academy active.')}</div>`;
    else if (st === 'restricted' || st === 'canceled') b = `<div class="banner bad">${t('Your subscription is inactive: the academy is read-only. Your data is safe. Contact Moya & Co. to reactivate it.')}</div>`;
  }
  return `${b}<div class="ph"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${act ? `<div class="act">${act}</div>` : ''}</div>`;
}
export const empty = (title, text, btn) => `<div class="empty"><b>${title}</b>${text || ''}${btn ? `<br>${btn}` : ''}</div>`;
export const opts = (list, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') + list.map((x) => `<option value="${esc(x.id)}"${x.id === sel ? ' selected' : ''}>${esc(x.label)}</option>`).join('');

/* Ningún formulario recarga la página (los manejadores propios siguen funcionando) */
document.addEventListener('submit', (e) => e.preventDefault(), true);
