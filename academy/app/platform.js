/* M.O.Y.A. Platform (Super Admin de Moya & Co.): empresas, suscripciones y planes */
import { sb, S, t, esc, ic, on, go, $, $$, q, head, empty, dialog, toast, fail, tag, fmtDate, money, download, csv, isoDay, loadOrg } from './core.js';

const ST = () => ({ trialing: [t('Free trial'), 'tag-blue'], active: [t('Active'), 'tag-green'], past_due: [t('Payment pending'), 'tag-amber'], restricted: [t('Read-only'), 'tag-red'], canceled: [t('Canceled'), 'tag-red'] });

export async function platformHome() {
  if (!S.ctx?.platform) { go('#/'); return; }
  const [ov, plans] = await Promise.all([q(sb.rpc('ac_platform_overview')), q(sb.from('ac_plans').select('*').order('position'))]);
  const cs = ov.companies || [], pl = Object.fromEntries(plans.map((p) => [p.id, p]));
  const mrr = cs.reduce((s, c) => s + Number(c.mrr || 0), 0);
  let h = head(t('Companies'), t('Every company using M.O.Y.A. Academy. Moya & Co. sees company-level data only, never employees’ training records.'),
    `<button class="btn btn-ghost btn-sm" id="exp-co">${ic('download')}${t('Export CSV')}</button><a class="btn btn-primary btn-sm" href="#/signup" target="_blank" rel="noopener">${ic('plus')}${t('Sign-up page')}</a>`);
  h += `<div class="kpis"><div class="kpi"><small>${t('Companies')}</small><b>${cs.length}</b></div><div class="kpi"><small>${t('Active (paying)')}</small><b>${cs.filter((c) => c.status === 'active').length}</b></div>
    <div class="kpi"><small>${t('In free trial')}</small><b>${cs.filter((c) => c.status === 'trialing').length}</b></div><div class="kpi"><small>${t('Read-only / pending')}</small><b>${cs.filter((c) => ['restricted', 'past_due', 'canceled'].includes(c.status)).length}</b></div>
    <div class="kpi"><small>${t('Users')}</small><b>${ov.users}</b></div><div class="kpi"><small>${t('Monthly recurring revenue')}</small><b>${money(mrr)}</b></div></div>`;
  h += `<div class="panel">${cs.length ? `<div class="toolbar"><input class="in" id="co-q" type="search" placeholder="${t('Search company or email')}" aria-label="${t('Search')}"></div><div class="tw"><table class="t"><thead><tr><th>${t('Company')}</th><th>${t('Plan')}</th><th>${t('Status')}</th><th>${t('Employees')}</th><th>${t('Courses')}</th><th>${t('Storage')}</th><th>${t('Renews / trial ends')}</th><th>MRR</th><th></th></tr></thead><tbody id="co-rows">
    ${cs.map((c) => { const st = ST()[c.status]; const lim = (pl[c.plan_id]?.max_employees || 0) + (c.extra_employees || 0);
      return `<tr data-q="${esc((c.name + ' ' + (c.owner_email || '')).toLowerCase())}"><td><b>${esc(c.name)}</b><small class="muted" style="display:block">${esc(c.owner_email || '')}${c.industry ? ' · ' + esc(t(c.industry)) : ''} · ${t('since')} ${fmtDate(c.created_at)}</small></td>
      <td>${esc(pl[c.plan_id]?.name || c.plan_id)}<small class="muted" style="display:block">${c.interval === 'year' ? t('Yearly') : t('Monthly')}</small></td><td>${tag(st[0], st[1])}</td>
      <td class="num">${c.employees}/${lim}</td><td class="num">${c.courses}</td><td class="num">${c.storage_mb} MB</td><td>${fmtDate(c.status === 'trialing' ? c.trial_ends_at : c.period_end)}</td><td class="num">${money(c.mrr)}</td>
      <td><button class="btn btn-ghost btn-sm" data-edit="${c.id}">${ic('edit')}${t('Subscription')}</button></td></tr>`; }).join('')}</tbody></table></div>`
    : empty(t('No companies yet'), t('Share the sign-up page: each company creates its academy and starts a 14-day free trial.'))}</div>`;
  h += `<div class="panel"><h2>${t('How subscriptions work')}</h2><ul class="list">
    <li>${ic('check')}<div class="grow">${t('New companies start a free trial on the Starter plan. When the trial or the paid period ends (plus 7 days of grace), the academy becomes read-only automatically. Data is never deleted.')}</div></li>
    <li>${ic('card')}<div class="grow">${t('When a company pays, open “Subscription”, choose the plan, set status Active and the date the paid period ends.')}</div></li>
    <li>${ic('users')}<div class="grow">${t('Extra employees add seats over the plan limit and are billed per employee.')}</div></li></ul></div>`;
  return h;
}
on('/platform', platformHome, { after: bindHome });
export function bindHome() {
  $('#co-q')?.addEventListener('input', (e) => { const v = e.target.value.toLowerCase(); $$('#co-rows tr').forEach((r) => (r.hidden = !r.dataset.q.includes(v))); });
  $$('[data-edit]').forEach((b) => (b.onclick = () => subDlg(b.dataset.edit)));
  $('#exp-co')?.addEventListener('click', async () => {
    const ov = await q(sb.rpc('ac_platform_overview'));
    download(`moya-academy-companies-${isoDay(new Date())}.csv`, csv([['Company', 'Owner email', 'Industry', 'Plan', 'Interval', 'Status', 'Employees', 'Extra seats', 'Courses', 'Storage MB', 'Trial ends', 'Period end', 'MRR', 'Created'],
      ...(ov.companies || []).map((c) => [c.name, c.owner_email, c.industry, c.plan_id, c.interval, c.status, c.employees, c.extra_employees, c.courses, c.storage_mb, (c.trial_ends_at || '').slice(0, 10), (c.period_end || '').slice(0, 10), c.mrr, c.created_at.slice(0, 10)])]));
  });
}
async function subDlg(id) {
  const [ov, plans] = await Promise.all([q(sb.rpc('ac_platform_overview')), q(sb.from('ac_plans').select('*').order('position'))]);
  const c = ov.companies.find((x) => x.id === id);
  const st = ST();
  const def = c.period_end ? c.period_end.slice(0, 10) : isoDay(new Date(Date.now() + 31 * 864e5));
  dialog({ title: t('Subscription') + ' · ' + c.name, submit: t('Save'),
    body: `<div class="row2"><label class="f"><span>${t('Plan')}</span><select class="in" name="plan">${plans.map((p) => `<option value="${p.id}"${p.id === c.plan_id ? ' selected' : ''}>${esc(p.name)} (${p.max_employees})</option>`).join('')}</select></label>
      <label class="f"><span>${t('Billing')}</span><select class="in" name="interval"><option value="month"${c.interval === 'month' ? ' selected' : ''}>${t('Monthly')}</option><option value="year"${c.interval === 'year' ? ' selected' : ''}>${t('Yearly')}</option></select></label></div>
      <div class="row2"><label class="f"><span>${t('Status')}</span><select class="in" name="status">${Object.entries(st).map(([k, v]) => `<option value="${k}"${k === c.status ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></label>
      <label class="f"><span>${t('Extra employees')}</span><input class="in" type="number" min="0" name="extra" value="${c.extra_employees || 0}"></label></div>
      <label class="f"><span>${t('Paid period ends')}</span><input class="in" type="date" name="period_end" value="${def}"><small>${t('After this date plus 7 days of grace the academy becomes read-only.')}</small></label>`,
    onSubmit: async (f) => {
      const v = Object.fromEntries(new FormData(f));
      await q(sb.rpc('ac_platform_set_org', { p_org: id, p_plan: v.plan, p_status: v.status, p_interval: v.interval, p_extra: Number(v.extra) || 0, p_period_end: v.period_end ? v.period_end + 'T23:59:59Z' : null }));
      if (S.m?.org_id === id) await loadOrg();
      toast(t('Saved')); go(location.hash);
    } });
}

/* ---------- Planes (editables sin código) ---------- */
on('/platform/plans', async () => {
  if (!S.ctx?.platform) { go('#/'); return; }
  const plans = await q(sb.from('ac_plans').select('*').order('position'));
  let h = head(t('Plans & pricing'), t('Change limits and prices here. Changes apply immediately to every company on that plan.'), `<button class="btn btn-primary btn-sm" id="new-plan">${ic('plus')}${t('New plan')}</button>`);
  h += `<div class="panel"><div class="tw"><table class="t"><thead><tr><th>${t('Plan')}</th><th>${t('Employees')}</th><th>${t('Courses')}</th><th>${t('Departments')}</th><th>Career</th><th>${t('Monthly')}</th><th>${t('Yearly')}</th><th>${t('Extra employee')}</th><th>${t('Trial days')}</th><th></th></tr></thead><tbody>
    ${plans.map((p) => `<tr><td><b>${esc(p.name)}</b><small class="muted mono" style="display:block">${esc(p.id)}</small></td><td class="num">${p.max_employees}</td><td class="num">${p.max_courses ?? '∞'}</td><td class="num">${p.max_departments ?? '∞'}</td>
      <td>${esc(p.features?.career || 'full')}</td><td class="num">${money(p.price_monthly)}</td><td class="num">${money(p.price_yearly)}</td><td class="num">${money(p.price_extra_employee)}</td><td class="num">${p.trial_days}</td>
      <td><button class="btn btn-ghost btn-sm" data-plan="${esc(p.id)}">${ic('edit')}${t('Edit')}</button></td></tr>`).join('')}</tbody></table></div></div>`;
  return h;
}, { after: () => {
  $('#new-plan').onclick = () => planDlg();
  $$('[data-plan]').forEach((b) => (b.onclick = () => planDlg(b.dataset.plan)));
} });
async function planDlg(id) {
  const p = id ? await q(sb.from('ac_plans').select('*').eq('id', id).single()) : null;
  const n = (name, label, val, attrs = '') => `<label class="f"><span>${label}</span><input class="in" type="number" name="${name}" value="${val ?? ''}" ${attrs}></label>`;
  dialog({ title: p ? t('Edit plan') : t('New plan'), submit: t('Save'), wide: true,
    body: `<div class="row2"><label class="f"><span>${t('Name')}</span><input class="in" name="name" value="${esc(p?.name || '')}" required></label>
      <label class="f"><span>ID</span><input class="in mono" name="id" value="${esc(p?.id || '')}" ${p ? 'readonly' : 'required pattern="[a-z0-9_-]+"'} placeholder="enterprise"></label></div>
      <div class="row3">${n('max_employees', t('Employees included'), p?.max_employees ?? 10, 'min="1" required')}${n('max_courses', t('Max courses (empty = unlimited)'), p?.max_courses, 'min="1"')}${n('max_departments', t('Max departments (empty = unlimited)'), p?.max_departments, 'min="1"')}</div>
      <div class="row3">${n('price_monthly', t('Monthly price (USD)'), p?.price_monthly ?? 0, 'min="0" step="0.01"')}${n('price_yearly', t('Yearly price (USD)'), p?.price_yearly ?? 0, 'min="0" step="0.01"')}${n('price_extra_employee', t('Per extra employee (USD)'), p?.price_extra_employee ?? 0, 'min="0" step="0.01"')}</div>
      <div class="row3">${n('trial_days', t('Trial days'), p?.trial_days ?? 14, 'min="0"')}${n('position', t('Order'), p?.position ?? 10, 'min="0"')}
      <label class="f"><span>Career Blueprint</span><select class="in" name="career"><option value="full"${p?.features?.career !== 'basic' ? ' selected' : ''}>${t('Unlimited paths')}</option><option value="basic"${p?.features?.career === 'basic' ? ' selected' : ''}>${t('1 path (basic)')}</option></select></label></div>`,
    onSubmit: async (f) => {
      const v = Object.fromEntries(new FormData(f));
      const num = (x) => (x === '' || x == null ? null : Number(x));
      const row = { name: v.name.trim(), max_employees: num(v.max_employees), max_courses: num(v.max_courses), max_departments: num(v.max_departments), price_monthly: num(v.price_monthly) || 0,
        price_yearly: num(v.price_yearly) || 0, price_extra_employee: num(v.price_extra_employee) || 0, trial_days: num(v.trial_days) ?? 14, position: num(v.position) ?? 10, features: { ...(p?.features || {}), career: v.career } };
      if (p) await q(sb.from('ac_plans').update(row).eq('id', p.id));
      else { if (!/^[a-z0-9_-]+$/.test(v.id)) throw new Error(t('ID: lowercase letters, numbers and dashes only.')); await q(sb.from('ac_plans').insert({ ...row, id: v.id })); }
      if (S.m) await loadOrg();
      toast(t('Saved')); go('#/platform/plans');
    } });
}
