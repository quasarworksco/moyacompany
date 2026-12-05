/* Portal de la empresa (owner / admin / manager) */
import { sb, S, t, esc, ic, on, go, $, $$, q, head, empty, opts, dialog, confirmDlg, copyField, toast, fail, av, mini, tag, fmtDate,
  pct, money, isAdmin, isStaff, writable, roleName, appUrl, download, csv, today, isoDay, loadOrg, refreshUnread } from './core.js';
import { orgData, requiredByCourse, enrollmentPct, progressIndex, isOverdue, certValid, careerSpot, reqMet } from './data.js';
import { learnHome } from './learn.js';

const needStaff = () => { if (!isStaff()) { go('#/'); return true; } return false; };
const needAdmin = () => { if (!isAdmin()) { go('#/'); return true; } return false; };
const statusTag = (s) => tag({ invited: t('Invited'), active: t('Active'), inactive: t('Inactive') }[s] || s, { invited: 'tag-amber', active: 'tag-green', inactive: '' }[s]);
const enrTag = (e) => isOverdue(e) ? tag(t('Overdue'), 'tag-red') : tag({ assigned: t('Assigned'), in_progress: t('In progress'), completed: t('Completed'), overdue: t('Overdue') }[e.status], { completed: 'tag-green', in_progress: 'tag-blue', assigned: '' }[e.status]);

/* Avance por empleado (todas sus inscripciones) */
function perEmployee(d) {
  const req = requiredByCourse(d.modules, d.lessons), pi = progressIndex(d.progress), out = {};
  for (const e of d.enrollments) {
    const o = (out[e.employee_id] ||= { n: 0, sum: 0, done: 0, overdue: 0 });
    const p = enrollmentPct(e, req, pi); o.n++; o.sum += p; if (e.status === 'completed') o.done++; if (isOverdue(e)) o.overdue++;
  }
  for (const k in out) out[k].pct = Math.round(out[k].sum / out[k].n);
  return { per: out, req, pi };
}

/* =================== Dashboard =================== */
export async function dashboard() {
  if (!isStaff()) return learnHome();
  const [st, d] = await Promise.all([q(sb.rpc('ac_org_stats', { p_org: S.m.org_id })),
    orgData(['depts', 'employees', 'courses', 'enrollments', 'modules', 'lessons', 'progress', 'certs', 'paths', 'levels', 'reqs'])]);
  const { per } = perEmployee(d);
  const dep = d.by('depts');
  const rate = pct(st.completed, st.enrollments);
  let h = head(t('Company dashboard'), esc(S.org.name) + (S.org.industry ? ' · ' + esc(t(S.org.industry)) : ''),
    isAdmin() ? `<a class="btn btn-ghost btn-sm" href="#/employees?invite">${ic('plus')}${t('Invite employees')}</a><a class="btn btn-primary btn-sm" href="#/courses?new">${ic('book')}${t('New course')}</a>` : '');
  h += `<div class="kpis">
    <div class="kpi"><small>${t('Total Employees')}</small><b>${st.employees}</b><em>${t('{n} invited', { n: st.invited })}</em></div>
    <div class="kpi"><small>${t('Active Employees')}</small><b>${st.active}</b></div>
    <div class="kpi"><small>${t('Courses Available')}</small><b>${st.courses}</b></div>
    <div class="kpi"><small>${t('Training Completion')}</small><b>${rate}%</b><em>${st.completed}/${st.enrollments}</em></div>
    <div class="kpi"><small>${t('Certifications Active')}</small><b>${st.certs_active}</b>${st.certs_expiring ? `<em class="bad">${t('{n} expiring soon', { n: st.certs_expiring })}</em>` : ''}</div>
    <div class="kpi"><small>${t('Overdue Assignments')}</small><b>${st.overdue}</b>${st.overdue ? `<em class="bad">${t('needs attention')}</em>` : `<em class="good">${t('all on time')}</em>`}</div></div>`;

  if (!d.courses.length || d.employees.length < 2) {
    h += `<div class="panel"><h2>${t('Get your academy ready')}</h2><ul class="list">
      ${step(d.depts.length > 1 || (d.depts.length === 1 && d.depts[0].name !== 'General'), t('Create your departments and positions'), '#/structure')}
      ${step(d.courses.length > 0, t('Build your first course'), '#/courses?new')}
      ${step(d.courses.some((c) => c.status === 'published'), t('Publish it'), '#/courses')}
      ${step(d.employees.length > 1, t('Invite your employees'), '#/employees?invite')}
      ${step(d.enrollments.length > 0, t('Assign training with a due date'), '#/assignments')}
      ${step(d.paths.length > 0, t('Define a career path (Career Blueprint)'), '#/career')}</ul></div>`;
  }
  const emps = d.employees.filter((e) => e.status !== 'inactive');
  h += `<div class="cols"><div class="panel"><h2>${t('Training progress by employee')}<span class="tag">${emps.length}</span></h2>`;
  h += emps.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Employee')}</th><th>${t('Department')}</th><th>${t('Progress')}</th><th>${t('Overdue')}</th></tr></thead><tbody>
    ${emps.slice(0, 12).map((e) => { const p = per[e.id]; return `<tr class="click" data-href="#/employee/${e.id}"><td><div class="who">${av(e.full_name)}<div><b>${esc(e.full_name)}</b><small>${esc(roleName(e.role))}</small></div></div></td>
      <td>${esc(dep[e.department_id]?.name || '—')}</td><td>${p ? mini(p.pct) : `<span class="muted">${t('No training yet')}</span>`}</td>
      <td>${p?.overdue ? tag(p.overdue, 'tag-red') : tag('0', 'tag-green')}</td></tr>`; }).join('')}</tbody></table></div>
      ${emps.length > 12 ? `<p style="margin-top:10px"><a href="#/employees">${t('See all employees')}</a></p>` : ''}` : empty(t('No employees yet'), '');
  h += `</div><div class="panel"><h2>${t('Completion by department')}</h2>${deptBars(d, per)}
    <h2 style="margin-top:18px">${t('Needs attention')}</h2>${attention(d)}</div></div>`;
  return h;
}
const step = (done, label, href) => `<li><span class="st ${done ? 'passed' : ''}" aria-hidden="true">${done ? '✓' : ''}</span><div class="grow">${done ? `<span class="muted" style="text-decoration:line-through">${esc(label)}</span>` : `<a href="${href}">${esc(label)}</a>`}</div></li>`;
function deptBars(d, per) {
  const rows = d.depts.map((dp) => {
    const es = d.employees.filter((e) => e.department_id === dp.id && per[e.id]);
    if (!es.length) return null;
    return [dp.name, Math.round(es.reduce((s, e) => s + per[e.id].pct, 0) / es.length)];
  }).filter(Boolean);
  return rows.length ? `<div class="hbars">${rows.map((r) => `<div class="row"><span>${esc(r[0])}</span><div class="bar"><i style="width:${r[1]}%"></i></div><span>${r[1]}%</span></div>`).join('')}</div>` : `<p class="muted">${t('Assign training to see progress by department.')}</p>`;
}
function attention(d) {
  const em = d.by('employees'), co = d.by('courses'), items = [];
  const soon = new Date(Date.now() + 30 * 864e5);
  for (const c of d.certs) if (certValid(c) && c.expires_at && new Date(c.expires_at) < soon) items.push(`<li>${ic('cert')}<div class="grow"><b>${esc(em[c.employee_id]?.full_name)}</b> — ${esc(c.title)}<small>${t('Certificate expires')} ${fmtDate(c.expires_at)}</small></div></li>`);
  for (const e of d.enrollments.filter(isOverdue).slice(0, 6)) items.push(`<li>${ic('assign')}<div class="grow"><a href="#/employee/${e.employee_id}">${esc(em[e.employee_id]?.full_name)}</a> — ${esc(co[e.course_id]?.title)}<small>${t('Overdue since')} ${fmtDate(e.due_date)}</small></div></li>`);
  for (const e of d.employees) {
    const sp = careerSpot(e, d.paths, d.levels, d.reqs, d.enrollments, d.certs);
    if (sp && sp.next && sp.progress === 100 && sp.nextReqs.length) items.push(`<li>${ic('career')}<div class="grow"><b>${esc(e.full_name)}</b> ${t('is eligible for review')}<small>${t('All requirements for {l} completed', { l: esc(sp.next.title) })}</small></div></li>`);
  }
  return items.length ? `<ul class="list">${items.slice(0, 8).join('')}</ul>` : `<p class="muted">${t('Nothing pending. Everything is on track.')}</p>`;
}

/* =================== Empleados =================== */
on('/employees', async () => {
  if (needStaff()) return;
  const d = await orgData(['depts', 'positions', 'employees', 'enrollments', 'modules', 'lessons', 'progress', 'certs']);
  const { per } = perEmployee(d), dep = d.by('depts'), pos = d.by('positions');
  const lim = (S.plan?.max_employees || 0) + (S.org.extra_employees || 0);
  const used = d.employees.filter((e) => e.status !== 'inactive').length;
  let h = head(t('Employees'), t('{u} of {l} seats used on your plan', { u: used, l: lim }),
    isAdmin() ? `<button class="btn btn-ghost btn-sm" id="exp-emp">${ic('download')}${t('Export CSV')}</button><button class="btn btn-primary btn-sm" id="inv-btn"${writable() ? '' : ' disabled'}>${ic('plus')}${t('Invite employee')}</button>` : '');
  h += `<div class="panel"><div class="toolbar"><input class="in" id="emp-q" type="search" placeholder="${t('Search by name or email')}" aria-label="${t('Search')}">
    <select class="in" id="emp-d" aria-label="${t('Department')}">${opts(d.depts.map((x) => ({ id: x.id, label: x.name })), '', t('All departments'))}</select>
    <select class="in" id="emp-s" aria-label="${t('Status')}"><option value="">${t('All statuses')}</option><option value="active">${t('Active')}</option><option value="invited">${t('Invited')}</option><option value="inactive">${t('Inactive')}</option></select></div>`;
  h += d.employees.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Employee')}</th><th>${t('Department')}</th><th>${t('Position')}</th><th>${t('Role')}</th><th>${t('Status')}</th><th>${t('Progress')}</th><th>${t('Certificates')}</th></tr></thead><tbody id="emp-rows">
    ${d.employees.map((e) => `<tr class="click" data-href="#/employee/${e.id}" data-q="${esc((e.full_name + ' ' + e.email).toLowerCase())}" data-d="${e.department_id || ''}" data-s="${e.status}">
      <td><div class="who">${av(e.full_name)}<div><b>${esc(e.full_name)}</b><small>${esc(e.email)}</small></div></div></td><td>${esc(dep[e.department_id]?.name || '—')}</td>
      <td>${esc(pos[e.position_id]?.title || '—')}</td><td>${esc(roleName(e.role))}</td><td>${statusTag(e.status)}</td>
      <td>${per[e.id] ? mini(per[e.id].pct) : '<span class="muted">—</span>'}</td><td class="num">${d.certs.filter((c) => c.employee_id === e.id && certValid(c)).length}</td></tr>`).join('')}</tbody></table></div>` : '';
  return h + '</div>';
}, { after: () => {
  const f = () => { const qv = $('#emp-q').value.toLowerCase(), dv = $('#emp-d').value, sv = $('#emp-s').value;
    $$('#emp-rows tr').forEach((r) => { r.hidden = !(r.dataset.q.includes(qv) && (!dv || r.dataset.d === dv) && (!sv || r.dataset.s === sv)); }); };
  ['#emp-q', '#emp-d', '#emp-s'].forEach((s) => $(s)?.addEventListener('input', f));
  $('#inv-btn')?.addEventListener('click', inviteDlg);
  $('#exp-emp')?.addEventListener('click', exportEmployees);
  if (location.hash.includes('?invite') && isAdmin()) inviteDlg();
} });
on('/employees\\?invite', async () => { go('#/employees'); setTimeout(() => isAdmin() && inviteDlg(), 400); });

async function inviteDlg(prefill) {
  const d = await orgData(['depts', 'positions']);
  dialog({ title: t('Invite employee'), submit: t('Create invitation'),
    body: `<div class="row2"><label class="f"><span>${t('Full name')}</span><input class="in" name="name" required maxlength="120"></label>
      <label class="f"><span>${t('Email')}</span><input class="in" name="email" type="email" required></label></div>
      <div class="row2"><label class="f"><span>${t('Department')}</span><select class="in" name="dept">${opts(d.depts.map((x) => ({ id: x.id, label: x.name })), d.depts[0]?.id, '—')}</select></label>
      <label class="f"><span>${t('Position')}</span><select class="in" name="pos">${opts(d.positions.map((x) => ({ id: x.id, label: x.title })), '', '—')}</select></label></div>
      <label class="f"><span>${t('Role')}</span><select class="in" name="role"><option value="employee">${t('Employee')} — ${t('takes training')}</option><option value="manager">${t('Manager')} — ${t('sees people and reports, assigns training')}</option><option value="admin">${t('Administrator')} — ${t('manages everything')}</option></select></label>
      <p class="muted">${t('If the position has a training program, those courses are assigned automatically.')}</p>`,
    onSubmit: async (f) => {
      const v = Object.fromEntries(new FormData(f));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email.trim())) throw new Error(t('Enter a valid email.'));
      const tok = await q(sb.rpc('ac_invite', { p_org: S.m.org_id, p_name: v.name, p_email: v.email, p_role: v.role, p_dept: v.dept || null, p_pos: v.pos || null }));
      showInvite(v.name, v.email.trim(), tok);
      return true;
    } });
}
export function showInvite(name, email, tok) {
  const link = appUrl() + '#/invite/' + tok;
  const subj = t('Your invitation to {c} Academy', { c: S.org.name });
  const body = t('Hi {n},\n\n{c} invited you to its training academy. Open this link to create your password and start:\n\n{l}\n\nThe link is valid for 14 days.', { n: name, c: S.org.name, l: link });
  dialog({ title: t('Invitation ready'), cancel: t('Done'),
    body: `<p style="margin-bottom:12px">${t('Send this personal link to {e}. It is valid for 14 days and can only be used once.', { e: `<b>${esc(email)}</b>` })}</p>${copyField(link)}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><a class="btn btn-ghost btn-sm" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}">${t('Send by email')}</a>
      <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(body)}">${t('Send by WhatsApp')}</a></div>` });
  if (location.hash.startsWith('#/employees')) setTimeout(() => go('#/employees'), 50);
}
async function exportEmployees() {
  const d = await orgData(['depts', 'positions', 'employees', 'enrollments', 'modules', 'lessons', 'progress', 'certs']);
  const { per } = perEmployee(d), dep = d.by('depts'), pos = d.by('positions');
  download(`employees-${isoDay(new Date())}.csv`, csv([['Name', 'Email', 'Department', 'Position', 'Role', 'Status', 'Courses assigned', 'Courses completed', 'Overdue', 'Progress %', 'Active certificates'],
    ...d.employees.map((e) => [e.full_name, e.email, dep[e.department_id]?.name, pos[e.position_id]?.title, e.role, e.status, per[e.id]?.n || 0, per[e.id]?.done || 0, per[e.id]?.overdue || 0, per[e.id]?.pct ?? '', d.certs.filter((c) => c.employee_id === e.id && certValid(c)).length])]));
}

/* ---------- Ficha del empleado ---------- */
on('/employee/:id', async (id) => {
  if (needStaff()) return;
  const d = await orgData(['depts', 'positions', 'employees', 'courses', 'enrollments', 'modules', 'lessons', 'progress', 'certs', 'attempts', 'paths', 'levels', 'reqs']);
  const e = d.employees.find((x) => x.id === id);
  if (!e) return empty(t('Not found'), '');
  const req = requiredByCourse(d.modules, d.lessons), pi = progressIndex(d.progress), co = d.by('courses');
  const hist = await q(sb.from('ac_employee_history').select('*').eq('employee_id', id).order('valid_from', { ascending: false }));
  const dep = d.by('depts'), pos = d.by('positions'), les = d.by('lessons');
  const enr = d.enrollments.filter((x) => x.employee_id === id);
  const sp = careerSpot(e, d.paths, d.levels, d.reqs, d.enrollments, d.certs);
  const failed = {};
  for (const a of d.attempts.filter((a) => a.employee_id === id)) (failed[a.lesson_id] ||= []).push(a);
  const canEdit = isAdmin() && writable() && (e.role !== 'owner' || S.m.role === 'owner');
  let h = `<a class="back" href="#/employees">${ic('left')}${t('Employees')}</a>` + head(`${esc(e.full_name)}`, `${esc(e.email)} · ${esc(roleName(e.role))} · ${statusTag(e.status)}`,
    `${e.status === 'invited' && isAdmin() ? `<button class="btn btn-ghost btn-sm" id="re-inv">${t('New invitation link')}</button>` : ''}${canEdit ? `<button class="btn btn-primary btn-sm" id="ed-emp">${ic('edit')}${t('Edit')}</button>` : ''}`);
  h += `<div class="kpis k4"><div class="kpi"><small>${t('Department')}</small><b style="font-size:18px">${esc(dep[e.department_id]?.name || '—')}</b></div>
    <div class="kpi"><small>${t('Position')}</small><b style="font-size:18px">${esc(pos[e.position_id]?.title || '—')}</b></div>
    <div class="kpi"><small>${t('Courses completed')}</small><b>${enr.filter((x) => x.status === 'completed').length}/${enr.length}</b></div>
    <div class="kpi"><small>${t('Next level')}</small><b>${sp?.next ? sp.progress + '%' : '—'}</b>${sp?.next ? `<em>${esc(sp.next.title)}</em>` : ''}</div></div>`;
  h += `<div class="panel"><h2>${t('Training')}</h2>${enr.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Course')}</th><th>${t('Due')}</th><th>${t('Status')}</th><th>${t('Progress')}</th><th>${t('Assessments')}</th></tr></thead><tbody>
    ${enr.map((x) => { const quizzes = (req[x.course_id] || []).filter((l) => l.kind === 'quiz');
      return `<tr><td><b>${esc(co[x.course_id]?.title)}</b></td><td>${fmtDate(x.due_date)}</td><td>${enrTag(x)}</td><td>${mini(enrollmentPct(x, req, pi))}</td>
      <td>${quizzes.map((l) => { const at = failed[l.id] || []; const passed = at.some((a) => a.passed); const best = at.length ? Math.max(...at.map((a) => a.score)) : null;
        return `<div style="font-size:13px">${esc(les[l.id]?.title)}: ${passed ? tag(best + '%', 'tag-green') : at.length ? tag(t('{n} tries · best {s}%', { n: at.length, s: best }), 'tag-red') + (isAdmin() ? ` <button class="linkbtn" data-reset="${l.id}">${t('Allow retry')}</button>` : '') : `<span class="muted">${t('not taken')}</span>`}</div>`; }).join('') || '<span class="muted">—</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : empty(t('No training assigned'), '', `<a class="btn btn-primary btn-sm" href="#/assignments">${t('Assign training')}</a>`)}</div>`;
  const ce = d.certs.filter((c) => c.employee_id === id);
  h += `<div class="cols even"><div class="panel"><h2>${t('Certificates')}</h2>${ce.length ? `<ul class="list">${ce.map((c) => `<li>${ic('cert')}<div class="grow"><b>${esc(c.title)}</b><small class="mono">${esc(c.number)} · ${fmtDate(c.issued_at)}${c.expires_at ? ' → ' + fmtDate(c.expires_at) : ''}</small></div>${certValid(c) ? tag(t('Active'), 'tag-green') : tag(c.revoked_at ? t('Revoked') : t('Expired'), 'tag-red')}</li>`).join('')}</ul>` : `<p class="muted">${t('No certificates yet.')}</p>`}</div>
    <div class="panel"><h2>${t('Position history')}</h2><ul class="list">${hist.map((x) => `<li><div class="grow"><b>${esc(pos[x.position_id]?.title || '—')}</b> · ${esc(dep[x.department_id]?.name || '—')}<small>${fmtDate(x.valid_from)} → ${x.valid_to ? fmtDate(x.valid_to) : t('today')}</small></div></li>`).join('') || `<li class="muted">—</li>`}</ul>
    <p class="muted" style="margin-top:8px">${t('Changing department or position never deletes training history.')}</p></div></div>`;
  return h;
}, { after: (id) => {
  $('#ed-emp')?.addEventListener('click', () => editEmployee(id));
  $('#re-inv')?.addEventListener('click', async () => {
    try { const e = await q(sb.from('ac_employees').select('*').eq('id', id).single());
      const tok = await q(sb.rpc('ac_invite', { p_org: S.m.org_id, p_name: e.full_name, p_email: e.email, p_role: e.role, p_dept: e.department_id, p_pos: e.position_id }));
      showInvite(e.full_name, e.email, tok); } catch (x) { fail(x); }
  });
  $$('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
    try { await q(sb.rpc('ac_reset_attempts', { p_employee: id, p_lesson: b.dataset.reset })); toast(t('The employee can try again')); go(location.hash); } catch (x) { fail(x); }
  }));
} });

async function editEmployee(id) {
  const d = await orgData(['depts', 'positions', 'employees']);
  const e = d.employees.find((x) => x.id === id);
  dialog({ title: t('Edit employee'), submit: t('Save'),
    body: `<label class="f"><span>${t('Full name')}</span><input class="in" name="full_name" value="${esc(e.full_name)}" required></label>
      <div class="row2"><label class="f"><span>${t('Department')}</span><select class="in" name="department_id">${opts(d.depts.map((x) => ({ id: x.id, label: x.name })), e.department_id, '—')}</select></label>
      <label class="f"><span>${t('Position')}</span><select class="in" name="position_id">${opts(d.positions.map((x) => ({ id: x.id, label: x.title })), e.position_id, '—')}</select></label></div>
      ${e.role === 'owner' ? `<p class="muted">${t('The owner always keeps full access to the company.')}</p>` : `<div class="row2"><label class="f"><span>${t('Role')}</span><select class="in" name="role">${['employee', 'manager', 'admin'].map((r) => `<option value="${r}"${r === e.role ? ' selected' : ''}>${roleName(r)}</option>`).join('')}</select></label>
      <label class="f"><span>${t('Status')}</span><select class="in" name="status">${(e.status === 'invited' ? ['invited', 'inactive'] : ['active', 'inactive']).map((s) => `<option value="${s}"${s === e.status ? ' selected' : ''}>${t(s[0].toUpperCase() + s.slice(1))}</option>`).join('')}</select></label></div>
      <p class="muted">${t('Inactive employees lose access and free a seat. Their history is kept.')}</p>`}`,
    onSubmit: async (f) => {
      const v = Object.fromEntries(new FormData(f));
      v.department_id ||= null; v.position_id ||= null;
      if (e.role === 'owner') { delete v.role; delete v.status; }
      await q(sb.from('ac_employees').update(v).eq('id', id));
      if (e.id === S.m.employee_id) { S.m.full_name = v.full_name; }
      toast(t('Saved')); go(location.hash); return true;
    } });
}

/* =================== Departamentos y puestos =================== */
on('/structure', async () => {
  if (needAdmin()) return;
  const d = await orgData(['depts', 'positions', 'employees', 'courses', 'programs']);
  const co = d.by('courses');
  let h = head(t('Departments & positions'), t('Positions can have a training program that is assigned automatically to new people in that position.'),
    `<button class="btn btn-ghost btn-sm" id="add-pos">${ic('plus')}${t('New position')}</button><button class="btn btn-primary btn-sm" id="add-dep">${ic('plus')}${t('New department')}</button>`);
  if (S.plan?.max_departments) h += `<p class="muted" style="margin:-10px 0 14px">${t('Your plan allows up to {n} departments.', { n: S.plan.max_departments })}</p>`;
  const groups = [...d.depts.map((x) => ({ ...x })), { id: '', name: t('No department') }];
  h += `<div class="cols even">${groups.map((dp) => { const ps = d.positions.filter((p) => (p.department_id || '') === dp.id);
    if (!dp.id && !ps.length) return '';
    return `<div class="panel"><h2>${ic('dept')}${esc(dp.name)}<span class="tag">${t('{n} people', { n: d.employees.filter((e) => (e.department_id || '') === dp.id && e.status !== 'inactive').length })}</span>
      ${dp.id ? `<span class="r"><button class="icon-btn" data-edep="${dp.id}" aria-label="${t('Edit')}">${ic('edit')}</button><button class="icon-btn" data-ddep="${dp.id}" aria-label="${t('Delete')}">${ic('trash')}</button></span>` : ''}</h2>
      ${ps.length ? `<ul class="list">${ps.map((p) => { const prog = d.programs.filter((x) => x.position_id === p.id);
        return `<li>${tag('L' + p.level, 'tag-blue')}<div class="grow"><b>${esc(p.title)}</b><small>${prog.length ? t('Training program') + ': ' + prog.map((x) => esc(co[x.course_id]?.title)).join(', ') : t('No training program')}</small></div>
        <button class="icon-btn" data-epos="${p.id}" aria-label="${t('Edit')}">${ic('edit')}</button></li>`; }).join('')}</ul>` : `<p class="muted">${t('No positions yet.')}</p>`}</div>`; }).join('')}</div>`;
  return h;
}, { after: () => {
  $('#add-dep').onclick = () => depDlg();
  $('#add-pos').onclick = () => posDlg();
  $$('[data-edep]').forEach((b) => (b.onclick = () => depDlg(b.dataset.edep)));
  $$('[data-epos]').forEach((b) => (b.onclick = () => posDlg(b.dataset.epos)));
  $$('[data-ddep]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmDlg(t('Delete department'), t('People and positions in it stay, without department.'), t('Delete')))) return;
    try { await q(sb.from('ac_departments').delete().eq('id', b.dataset.ddep)); go('#/structure'); } catch (x) { fail(x); }
  }));
} });
async function depDlg(id) {
  const cur = id ? await q(sb.from('ac_departments').select('*').eq('id', id).single()) : null;
  dialog({ title: id ? t('Edit department') : t('New department'), submit: t('Save'),
    body: `<label class="f"><span>${t('Name')}</span><input class="in" name="name" value="${esc(cur?.name || '')}" required maxlength="80"></label>`,
    onSubmit: async (f) => { const name = new FormData(f).get('name').trim();
      if (id) await q(sb.from('ac_departments').update({ name }).eq('id', id)); else await q(sb.from('ac_departments').insert({ org_id: S.m.org_id, name }));
      go('#/structure'); } });
}
async function posDlg(id) {
  const d = await orgData(['depts', 'positions', 'courses', 'programs']);
  const cur = id ? d.positions.find((p) => p.id === id) : null;
  const prog = d.programs.filter((x) => x.position_id === id);
  const pub = d.courses.filter((c) => c.status === 'published');
  dialog({ title: id ? t('Edit position') : t('New position'), submit: t('Save'), wide: true,
    body: `<div class="row3"><label class="f" style="grid-column:span 2"><span>${t('Title')}</span><input class="in" name="title" value="${esc(cur?.title || '')}" required maxlength="80"></label>
      <label class="f"><span>${t('Level')}</span><input class="in" name="level" type="number" min="1" max="20" value="${cur?.level || 1}"></label></div>
      <label class="f"><span>${t('Department')}</span><select class="in" name="department_id">${opts(d.depts.map((x) => ({ id: x.id, label: x.name })), cur?.department_id, '—')}</select></label>
      <div class="f"><span>${t('Training program for this position')}</span><small>${t('Checked courses are assigned automatically when someone joins or moves into this position.')}</small>
      ${pub.length ? pub.map((c) => { const p = prog.find((x) => x.course_id === c.id); return `<div class="chk" style="justify-content:space-between;flex-wrap:wrap"><label class="chk"><input type="checkbox" name="prog" value="${c.id}"${p ? ' checked' : ''}>${esc(c.title)}</label>
        <label class="muted" style="display:flex;gap:6px;align-items:center">${t('Due in')} <input class="in" style="width:80px;min-height:36px;padding:4px 8px" type="number" min="1" name="days_${c.id}" value="${p?.due_days || 30}"> ${t('days')}</label></div>`; }).join('') : `<p class="muted">${t('Publish a course to add it to a training program.')}</p>`}</div>
      ${id ? `<button type="button" class="btn btn-danger btn-sm" id="del-pos">${ic('trash')}${t('Delete position')}</button>` : ''}`,
    onOpen: (dl) => { const b = dl.querySelector('#del-pos'); if (b) b.onclick = async () => {
      if (!(await confirmDlg(t('Delete position'), t('People in it keep their history, without position.'), t('Delete')))) return;
      try { await q(sb.from('ac_positions').delete().eq('id', id)); dl.close(); go('#/structure'); } catch (x) { fail(x); } }; },
    onSubmit: async (f) => {
      const fd = new FormData(f);
      const row = { title: fd.get('title').trim(), level: Number(fd.get('level')) || 1, department_id: fd.get('department_id') || null };
      let pid = id;
      if (id) await q(sb.from('ac_positions').update(row).eq('id', id));
      else pid = (await q(sb.from('ac_positions').insert({ ...row, org_id: S.m.org_id }).select('id').single())).id;
      const want = fd.getAll('prog');
      await q(sb.from('ac_position_programs').delete().eq('position_id', pid));
      if (want.length) await q(sb.from('ac_position_programs').insert(want.map((c) => ({ org_id: S.m.org_id, position_id: pid, course_id: c, due_days: Number(fd.get('days_' + c)) || 30 }))));
      go('#/structure');
    } });
}

/* =================== Asignaciones =================== */
on('/assignments', async () => {
  if (needStaff()) return;
  const d = await orgData(['depts', 'positions', 'employees', 'courses', 'enrollments', 'modules', 'lessons', 'progress']);
  const req = requiredByCourse(d.modules, d.lessons), pi = progressIndex(d.progress);
  const pub = d.courses.filter((c) => c.status === 'published');
  let h = head(t('Training assignments'), t('Assign by person, department, position or the whole company, with a due date.'),
    `<button class="btn btn-primary btn-sm" id="asg"${pub.length && writable() ? '' : ' disabled'}>${ic('plus')}${t('Assign course')}</button>`);
  if (!pub.length) h += `<div class="panel">${empty(t('No published courses yet'), t('Build and publish a course first.'), isAdmin() ? `<a class="btn btn-primary btn-sm" href="#/courses">${t('Go to Course Builder')}</a>` : '')}</div>`;
  const byCourse = pub.map((c) => { const en = d.enrollments.filter((e) => e.course_id === c.id);
    return { c, en, done: en.filter((e) => e.status === 'completed').length, od: en.filter(isOverdue).length, avg: en.length ? Math.round(en.reduce((s, e) => s + enrollmentPct(e, req, pi), 0) / en.length) : 0 }; });
  if (pub.length) h += `<div class="panel"><div class="tw"><table class="t"><thead><tr><th>${t('Course')}</th><th>${t('Assigned')}</th><th>${t('Completed')}</th><th>${t('Average progress')}</th><th>${t('Overdue')}</th></tr></thead><tbody>
    ${byCourse.map((r) => `<tr class="click" data-href="#/assignments/${r.c.id}"><td><b>${esc(r.c.title)}</b></td><td class="num">${r.en.length}</td><td class="num">${r.done}</td><td>${mini(r.avg)}</td><td>${r.od ? tag(r.od, 'tag-red') : tag('0', 'tag-green')}</td></tr>`).join('')}</tbody></table></div></div>`;
  if (isAdmin()) h += `<div class="panel"><h2>${t('Reminders')}</h2><p class="muted">${t('Reminders are sent automatically: {b} days before the due date, then every {e} days while overdue (maximum {m}).', { b: S.org.settings?.reminder_days_before ?? 7, e: S.org.settings?.overdue_every_days ?? 3, m: S.org.settings?.overdue_max ?? 3 })} <a href="#/settings">${t('Change')}</a></p></div>`;
  return h;
}, { after: () => { const b = $('#asg'); if (b) b.onclick = () => assignDlg(); } });

on('/assignments/:course', async (cid) => {
  if (needStaff()) return;
  const d = await orgData(['employees', 'courses', 'enrollments', 'modules', 'lessons', 'progress']);
  const c = d.courses.find((x) => x.id === cid); if (!c) return empty(t('Not found'), '');
  const req = requiredByCourse(d.modules, d.lessons), pi = progressIndex(d.progress), em = d.by('employees');
  const en = d.enrollments.filter((e) => e.course_id === cid);
  return `<a class="back" href="#/assignments">${ic('left')}${t('Training assignments')}</a>` + head(esc(c.title), t('{n} people assigned', { n: en.length }),
    `<button class="btn btn-primary btn-sm" id="asg2"${writable() ? '' : ' disabled'}>${ic('plus')}${t('Assign to more people')}</button>`) +
    `<div class="panel"><div class="tw"><table class="t"><thead><tr><th>${t('Employee')}</th><th>${t('Due')}</th><th>${t('Status')}</th><th>${t('Progress')}</th><th></th></tr></thead><tbody>
    ${en.map((e) => `<tr><td><div class="who">${av(em[e.employee_id]?.full_name)}<a href="#/employee/${e.employee_id}">${esc(em[e.employee_id]?.full_name)}</a></div></td><td>${fmtDate(e.due_date)}</td><td>${enrTag(e)}</td><td>${mini(enrollmentPct(e, req, pi))}</td>
      <td>${e.status !== 'completed' && writable() ? `<button class="linkbtn" data-unassign="${e.id}">${t('Remove')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
}, { after: (cid) => {
  $('#asg2').onclick = () => assignDlg(cid);
  $$('[data-unassign]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmDlg(t('Remove assignment'), t('The person will no longer see this course as assigned. Their progress is deleted.'), t('Remove')))) return;
    try { await q(sb.from('ac_enrollments').delete().eq('id', b.dataset.unassign)); go(location.hash); } catch (x) { fail(x); }
  }));
} });

export async function assignDlg(courseId) {
  const d = await orgData(['depts', 'positions', 'employees', 'courses']);
  const pub = d.courses.filter((c) => c.status === 'published');
  const due = new Date(Date.now() + 14 * 864e5);
  const emps = d.employees.filter((e) => e.status !== 'inactive');
  const dl = dialog({ title: t('Assign course'), submit: t('Assign'), wide: true,
    body: `<div class="row2"><label class="f"><span>${t('Course')}</span><select class="in" name="course" required>${opts(pub.map((c) => ({ id: c.id, label: c.title })), courseId)}</select></label>
      <label class="f"><span>${t('Due date')}</span><input class="in" type="date" name="due" value="${isoDay(due)}" min="${isoDay(today())}"></label></div>
      <div class="f"><span>${t('Assign to')}</span><div class="pill-tabs" id="tg">${['employees', 'department', 'position', 'all'].map((k, i) => `<button type="button" data-t="${k}" aria-pressed="${i === 0}">${{ employees: t('People'), department: t('Department'), position: t('Position'), all: t('Everyone') }[k]}</button>`).join('')}</div></div>
      <input type="hidden" name="target" value="employees">
      <div data-pane="employees" style="max-height:280px;overflow:auto;border:1px solid var(--border);border-radius:10px;padding:6px 12px">${emps.map((e) => `<label class="chk"><input type="checkbox" name="ids" value="${e.id}">${esc(e.full_name)} <span class="muted">· ${esc(e.email)}</span></label>`).join('') || `<p class="muted">${t('No employees yet.')}</p>`}</div>
      <div data-pane="department" hidden>${d.depts.map((x) => `<label class="chk"><input type="checkbox" name="ids" value="${x.id}">${esc(x.name)}</label>`).join('')}</div>
      <div data-pane="position" hidden>${d.positions.map((x) => `<label class="chk"><input type="checkbox" name="ids" value="${x.id}">${esc(x.title)}</label>`).join('') || `<p class="muted">${t('No positions yet.')}</p>`}</div>
      <div data-pane="all" hidden><p>${t('All {n} active and invited employees.', { n: emps.length })}</p></div>`,
    onSubmit: async (f) => {
      const fd = new FormData(f), target = fd.get('target');
      const ids = $$(`[data-pane="${target}"] input[name=ids]:checked`, f).map((x) => x.value);
      if (target !== 'all' && !ids.length) throw new Error(t('Choose at least one.'));
      const n = await q(sb.rpc('ac_assign', { p_org: S.m.org_id, p_course: fd.get('course'), p_target: target, p_ids: ids, p_due: fd.get('due') || null }));
      toast(t('Assigned to {n} people', { n })); refreshUnread(); go(location.hash);
    } });
  dl.querySelector('#tg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    $$('#tg button', dl).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $$('[data-pane]', dl).forEach((p) => (p.hidden = p.dataset.pane !== b.dataset.t));
    dl.querySelector('[name=target]').value = b.dataset.t;
  });
}

/* =================== Certificaciones =================== */
on('/certifications', async () => {
  if (needStaff()) return;
  const d = await orgData(['employees', 'certs']);
  const em = d.by('employees'), soon = new Date(Date.now() + 30 * 864e5);
  const act = d.certs.filter(certValid);
  let h = head(t('Certifications'), t('Issued automatically when every required lesson is completed and every assessment is passed.'),
    `<button class="btn btn-ghost btn-sm" id="exp-c">${ic('download')}${t('Export CSV')}</button>`);
  h += `<div class="kpis k4"><div class="kpi"><small>${t('Active')}</small><b>${act.length}</b></div><div class="kpi"><small>${t('Expiring in 30 days')}</small><b>${act.filter((c) => c.expires_at && new Date(c.expires_at) < soon).length}</b></div>
    <div class="kpi"><small>${t('Expired or revoked')}</small><b>${d.certs.length - act.length}</b></div><div class="kpi"><small>${t('Issued this month')}</small><b>${d.certs.filter((c) => new Date(c.issued_at) > new Date(new Date().getFullYear(), new Date().getMonth(), 1)).length}</b></div></div>`;
  h += `<div class="panel">${d.certs.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Number')}</th><th>${t('Employee')}</th><th>${t('Course')}</th><th>${t('Issued')}</th><th>${t('Expires')}</th><th>${t('Status')}</th><th></th></tr></thead><tbody>
    ${d.certs.map((c) => `<tr><td class="mono" style="font-size:13px">${esc(c.number)}</td><td>${esc(em[c.employee_id]?.full_name)}</td><td>${esc(c.title)}</td><td>${fmtDate(c.issued_at)}</td><td>${c.expires_at ? fmtDate(c.expires_at) : '—'}</td>
      <td>${certValid(c) ? (c.expires_at && new Date(c.expires_at) < soon ? tag(t('Expiring'), 'tag-amber') : tag(t('Active'), 'tag-green')) : tag(c.revoked_at ? t('Revoked') : t('Expired'), 'tag-red')}</td>
      <td><a class="linkbtn" href="#/certificate/${c.id}">${t('View')}</a>${isAdmin() && !c.revoked_at ? ` · <button class="linkbtn" data-revoke="${c.id}">${t('Revoke')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : empty(t('No certificates yet'), t('They appear here as soon as someone completes a course.'))}</div>`;
  return h;
}, { after: () => {
  $('#exp-c').onclick = async () => { const d = await orgData(['employees', 'certs']); const em = d.by('employees');
    download(`certificates-${isoDay(new Date())}.csv`, csv([['Number', 'Employee', 'Email', 'Course', 'Issued', 'Expires', 'Status'], ...d.certs.map((c) => [c.number, em[c.employee_id]?.full_name, em[c.employee_id]?.email, c.title, c.issued_at.slice(0, 10), (c.expires_at || '').slice(0, 10), certValid(c) ? 'active' : c.revoked_at ? 'revoked' : 'expired'])])); };
  $$('[data-revoke]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmDlg(t('Revoke certificate'), t('The certificate will show as revoked when verified.'), t('Revoke')))) return;
    try { await q(sb.from('ac_certificates').update({ revoked_at: new Date().toISOString() }).eq('id', b.dataset.revoke)); go('#/certifications'); } catch (x) { fail(x); }
  }));
} });

/* =================== Career Blueprint =================== */
on('/career', async () => {
  if (needStaff()) return;
  const d = await orgData(['depts', 'positions', 'employees', 'courses', 'enrollments', 'certs', 'paths', 'levels', 'reqs']);
  const co = d.by('courses'), pos = d.by('positions'), dep = d.by('depts');
  let h = head(t('Career Blueprint'), t('Define the levels of each career path and what is required to reach each one. Employees see exactly what they need for the next level.'),
    isAdmin() ? `<button class="btn btn-primary btn-sm" id="new-path"${writable() ? '' : ' disabled'}>${ic('plus')}${t('New career path')}</button>` : '');
  if (S.plan?.features?.career === 'basic') h += `<p class="muted" style="margin:-10px 0 14px">${t('Your plan includes 1 career path.')}</p>`;
  if (!d.paths.length) return h + `<div class="panel">${empty(t('No career paths yet'), t('Example: Junior Sales Rep → Sales Rep → Senior Sales Rep → Team Leader, each with its required courses and certifications.'), isAdmin() ? `<button class="btn btn-primary btn-sm" data-newpath>${t('Create the first path')}</button>` : '')}</div>`;
  for (const p of d.paths) {
    const lv = d.levels.filter((l) => l.path_id === p.id).sort((a, b) => a.rank - b.rank);
    h += `<div class="panel"><h2>${ic('career')}${esc(p.name)}${p.department_id ? tag(dep[p.department_id]?.name) : ''}
      ${isAdmin() ? `<span class="r"><button class="btn btn-ghost btn-sm" data-addlvl="${p.id}">${ic('plus')}${t('Add level')}</button><button class="icon-btn" data-epath="${p.id}" aria-label="${t('Edit')}">${ic('edit')}</button></span>` : ''}</h2>
      ${lv.length ? `<div class="path">${lv.map((l, i) => { const rs = d.reqs.filter((r) => r.level_id === l.id);
        return `<div class="lvl"><span class="rank">${t('LEVEL')} ${i + 1}</span><h3>${esc(l.title)}</h3><p class="muted" style="margin:-6px 0 8px;font-size:13px">${t('Position')}: ${esc(pos[l.position_id]?.title || '—')}</p>
          <ul>${rs.map((r) => `<li>${tag(r.kind === 'course' ? t('Course') : t('Certification'), r.kind === 'course' ? 'tag-blue' : 'tag-gold')}<span>${esc(co[r.course_id]?.title)}</span></li>`).join('') || `<li class="muted">${t('No requirements')}</li>`}</ul>
          ${isAdmin() ? `<div class="tools"><button class="btn btn-ghost btn-sm" data-elvl="${l.id}">${ic('edit')}${t('Edit')}</button></div>` : ''}</div>`; }).join('')}</div>` : `<p class="muted">${t('Add the first level of this path.')}</p>`}`;
    const people = d.employees.filter((e) => e.status !== 'inactive' && lv.some((l) => l.position_id && l.position_id === e.position_id));
    h += people.length ? `<h3 style="font-size:15px;margin:18px 0 6px">${t('People on this path')}</h3><div class="tw"><table class="t"><thead><tr><th>${t('Employee')}</th><th>${t('Current level')}</th><th>${t('Toward next level')}</th><th></th></tr></thead><tbody>
      ${people.map((e) => { const sp = careerSpot(e, [p], d.levels, d.reqs, d.enrollments, d.certs);
        return `<tr class="click" data-href="#/employee/${e.id}"><td><div class="who">${av(e.full_name)}<b>${esc(e.full_name)}</b></div></td><td>${esc(sp.current.title)}</td><td>${sp.next ? mini(sp.progress) : `<span class="muted">${t('Top level')}</span>`}</td>
        <td>${sp.next && sp.progress === 100 && sp.nextReqs.length ? tag(t('Eligible for review'), 'tag-green') : sp.next ? tag(t('In progress'), 'tag-blue') : ''}</td></tr>`; }).join('')}</tbody></table></div>
      <p class="muted" style="margin-top:8px">${t('The percentage shows completed requirements, not a promise of promotion. Promotion decisions stay with the company.')}</p>`
      : `<p class="muted" style="margin-top:12px">${t('People appear here when their position is linked to a level.')}</p>`;
    h += '</div>';
  }
  return h;
}, { after: () => {
  $$('#new-path, [data-newpath]').forEach((b) => (b.onclick = () => pathDlg()));
  $$('[data-epath]').forEach((b) => (b.onclick = () => pathDlg(b.dataset.epath)));
  $$('[data-addlvl]').forEach((b) => (b.onclick = () => levelDlg(b.dataset.addlvl)));
  $$('[data-elvl]').forEach((b) => (b.onclick = () => levelDlg(null, b.dataset.elvl)));
} });
async function pathDlg(id) {
  const d = await orgData(['depts', 'paths']);
  const cur = id ? d.paths.find((p) => p.id === id) : null;
  dialog({ title: id ? t('Edit career path') : t('New career path'), submit: t('Save'),
    body: `<label class="f"><span>${t('Name')}</span><input class="in" name="name" value="${esc(cur?.name || '')}" placeholder="${t('e.g. Sales career')}" required></label>
      <label class="f"><span>${t('Department')}</span><select class="in" name="department_id">${opts(d.depts.map((x) => ({ id: x.id, label: x.name })), cur?.department_id, '—')}</select></label>
      ${id ? `<button type="button" class="btn btn-danger btn-sm" id="del-path">${ic('trash')}${t('Delete path')}</button>` : ''}`,
    onOpen: (dl) => { const b = dl.querySelector('#del-path'); if (b) b.onclick = async () => {
      if (!(await confirmDlg(t('Delete path'), t('Its levels and requirements are deleted. Training history is kept.'), t('Delete')))) return;
      try { await q(sb.from('ac_career_paths').delete().eq('id', id)); dl.close(); go('#/career'); } catch (x) { fail(x); } }; },
    onSubmit: async (f) => { const v = Object.fromEntries(new FormData(f)); v.department_id ||= null;
      if (id) await q(sb.from('ac_career_paths').update(v).eq('id', id)); else await q(sb.from('ac_career_paths').insert({ ...v, org_id: S.m.org_id }));
      go('#/career'); } });
}
async function levelDlg(pathId, id) {
  const d = await orgData(['positions', 'courses', 'levels', 'reqs']);
  const cur = id ? d.levels.find((l) => l.id === id) : null;
  pathId ||= cur.path_id;
  const rs = id ? d.reqs.filter((r) => r.level_id === id) : [];
  const nextRank = (Math.max(0, ...d.levels.filter((l) => l.path_id === pathId).map((l) => l.rank)) + 1);
  const cs = d.courses.filter((c) => c.status !== 'archived');
  dialog({ title: id ? t('Edit level') : t('Add level'), submit: t('Save'), wide: true,
    body: `<div class="row3"><label class="f" style="grid-column:span 2"><span>${t('Level title')}</span><input class="in" name="title" value="${esc(cur?.title || '')}" placeholder="${t('e.g. Senior Sales Representative')}" required></label>
      <label class="f"><span>${t('Order')}</span><input class="in" name="rank" type="number" min="1" value="${cur?.rank || nextRank}"></label></div>
      <label class="f"><span>${t('Linked position')}</span><select class="in" name="position_id">${opts(d.positions.map((x) => ({ id: x.id, label: x.title })), cur?.position_id, '—')}</select><small>${t('People in this position are placed at this level.')}</small></label>
      <div class="f"><span>${t('Requirements to reach this level')}</span>
      ${cs.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Course')}</th><th>${t('Not required')}</th><th>${t('Complete course')}</th><th>${t('Hold certificate')}</th></tr></thead><tbody>
      ${cs.map((c) => { const r = rs.find((x) => x.course_id === c.id); const v = r ? r.kind : '';
        return `<tr><td>${esc(c.title)}</td>${['', 'course', 'certification'].map((k) => `<td><input type="radio" name="r_${c.id}" value="${k}"${v === k ? ' checked' : ''} aria-label="${esc(c.title)} ${k || 'none'}" style="width:18px;height:18px"></td>`).join('')}</tr>`; }).join('')}</tbody></table></div>` : `<p class="muted">${t('Create courses first to use them as requirements.')}</p>`}</div>
      ${id ? `<button type="button" class="btn btn-danger btn-sm" id="del-lvl">${ic('trash')}${t('Delete level')}</button>` : ''}`,
    onOpen: (dl) => { const b = dl.querySelector('#del-lvl'); if (b) b.onclick = async () => {
      if (!(await confirmDlg(t('Delete level'), t('Its requirements are deleted.'), t('Delete')))) return;
      try { await q(sb.from('ac_career_levels').delete().eq('id', id)); dl.close(); go('#/career'); } catch (x) { fail(x); } }; },
    onSubmit: async (f) => {
      const fd = new FormData(f);
      const row = { title: fd.get('title').trim(), rank: Number(fd.get('rank')) || nextRank, position_id: fd.get('position_id') || null };
      let lid = id;
      if (id) await q(sb.from('ac_career_levels').update(row).eq('id', id));
      else lid = (await q(sb.from('ac_career_levels').insert({ ...row, org_id: S.m.org_id, path_id: pathId }).select('id').single())).id;
      await q(sb.from('ac_career_reqs').delete().eq('level_id', lid));
      const ins = cs.map((c) => ({ c, k: fd.get('r_' + c.id) })).filter((x) => x.k).map((x) => ({ org_id: S.m.org_id, level_id: lid, kind: x.k, course_id: x.c.id }));
      if (ins.length) await q(sb.from('ac_career_reqs').insert(ins));
      go('#/career');
    } });
}

/* =================== Reportes =================== */
on('/reports', async () => {
  if (needStaff()) return;
  const [st, d] = await Promise.all([q(sb.rpc('ac_org_stats', { p_org: S.m.org_id })), orgData(['depts', 'employees', 'courses', 'enrollments', 'modules', 'lessons', 'progress', 'certs', 'attempts', 'paths', 'levels', 'reqs'])]);
  const { per, req, pi } = perEmployee(d);
  const inProg = d.enrollments.filter((e) => e.status === 'in_progress').length;
  const quizLessons = d.lessons.filter((l) => l.kind === 'quiz').length;
  let h = head(t('Reports'), t('Export any report to CSV. Your company owns its data.'),
    `<button class="btn btn-ghost btn-sm" id="exp-prog">${ic('download')}${t('Progress CSV')}</button><button class="btn btn-ghost btn-sm" id="exp-att">${ic('download')}${t('Assessments CSV')}</button>`);
  h += `<div class="kpis k4"><div class="kpi"><small>${t('Completion rate')}</small><b>${pct(st.completed, st.enrollments)}%</b></div><div class="kpi"><small>${t('Average assessment score')}</small><b>${st.avg_score ?? '—'}</b></div>
    <div class="kpi"><small>${t('Assignments in progress')}</small><b>${inProg}</b></div><div class="kpi"><small>${t('Assessment pass rate')}</small><b>${pct(st.quiz_passed, st.quiz_attempts)}%</b><em>${st.quiz_attempts} ${t('attempts')}</em></div></div>`;
  const reqCount = d.enrollments.reduce((s, e) => s + (req[e.course_id] || []).length, 0);
  const viewed = d.progress.filter((p) => { const l = d.lessons.find((x) => x.id === p.lesson_id); return l && l.kind !== 'quiz'; }).length;
  const passed = d.progress.filter((p) => p.state === 'passed').length;
  const reqContent = d.enrollments.reduce((s, e) => s + (req[e.course_id] || []).filter((l) => l.kind !== 'quiz').length, 0);
  const reqQuiz = d.enrollments.reduce((s, e) => s + (req[e.course_id] || []).filter((l) => l.kind === 'quiz').length, 0);
  h += `<div class="cols even"><div class="panel"><h2>${t('Department comparison')}</h2>${deptBars(d, per)}</div>
    <div class="panel"><h2>${t('Content consumed vs. knowledge evaluated')}</h2><div class="hbars">
      <div class="row"><span>${t('Lessons viewed')}</span><div class="bar"><i style="width:${pct(viewed, reqContent)}%;background:var(--sky)"></i></div><span>${pct(viewed, reqContent)}%</span></div>
      <div class="row"><span>${t('Assessments passed')}</span><div class="bar green"><i style="width:${pct(passed, reqQuiz)}%"></i></div><span>${pct(passed, reqQuiz)}%</span></div></div>
      <p class="muted" style="margin-top:8px">${t('Watching a video is not proof of knowledge: both are measured separately.')} ${reqCount ? '' : t('No data yet.')} ${quizLessons ? '' : ''}</p></div></div>`;
  const byCourse = d.courses.filter((c) => c.status !== 'draft').map((c) => { const en = d.enrollments.filter((e) => e.course_id === c.id); const at = d.attempts.filter((a) => d.lessons.find((l) => l.id === a.lesson_id && d.modules.find((m) => m.id === l.module_id)?.course_id === c.id));
    return [c.title, en.length, en.filter((e) => e.status === 'completed').length, at.length ? Math.round(at.reduce((s, a) => s + a.score, 0) / at.length) : '—', en.filter(isOverdue).length]; });
  h += `<div class="panel"><h2>${t('By course')}</h2>${byCourse.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Course')}</th><th>${t('Assigned')}</th><th>${t('Completed')}</th><th>${t('Average score')}</th><th>${t('Overdue')}</th></tr></thead><tbody>
    ${byCourse.map((r) => `<tr><td><b>${esc(r[0])}</b></td><td class="num">${r[1]}</td><td class="num">${r[2]}</td><td class="num">${r[3]}</td><td class="num">${r[4]}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${t('No data yet.')}</p>`}</div>`;
  const elig = d.employees.map((e) => ({ e, sp: careerSpot(e, d.paths, d.levels, d.reqs, d.enrollments, d.certs) })).filter((x) => x.sp?.next);
  h += `<div class="panel"><h2>${t('Career development progress')}</h2>${elig.length ? `<div class="tw"><table class="t"><thead><tr><th>${t('Employee')}</th><th>${t('Path')}</th><th>${t('Next level')}</th><th>${t('Progress')}</th></tr></thead><tbody>
    ${elig.map((x) => `<tr><td>${esc(x.e.full_name)}</td><td>${esc(x.sp.path.name)}</td><td>${esc(x.sp.next.title)}</td><td>${mini(x.sp.progress)}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${t('Link positions to career levels to see this report.')}</p>`}</div>`;
  return h;
}, { after: () => {
  $('#exp-prog').onclick = async () => {
    const d = await orgData(['depts', 'employees', 'courses', 'enrollments', 'modules', 'lessons', 'progress']);
    const req = requiredByCourse(d.modules, d.lessons), pi = progressIndex(d.progress), em = d.by('employees'), co = d.by('courses'), dep = d.by('depts');
    download(`training-progress-${isoDay(new Date())}.csv`, csv([['Employee', 'Email', 'Department', 'Course', 'Assigned', 'Due', 'Status', 'Progress %', 'Completed at'],
      ...d.enrollments.map((e) => [em[e.employee_id]?.full_name, em[e.employee_id]?.email, dep[em[e.employee_id]?.department_id]?.name, co[e.course_id]?.title, e.created_at.slice(0, 10), e.due_date || '', isOverdue(e) ? 'overdue' : e.status, enrollmentPct(e, req, pi), (e.completed_at || '').slice(0, 10)])]));
  };
  $('#exp-att').onclick = async () => {
    const d = await orgData(['employees', 'lessons', 'attempts']); const em = d.by('employees'), le = d.by('lessons');
    download(`assessments-${isoDay(new Date())}.csv`, csv([['Employee', 'Assessment', 'Score', 'Passed', 'Date'], ...d.attempts.map((a) => [em[a.employee_id]?.full_name, le[a.lesson_id]?.title, a.score, a.passed ? 'yes' : 'no', a.created_at.slice(0, 16).replace('T', ' ')])]));
  };
} });

/* =================== Ajustes de la empresa =================== */
on('/settings', async () => {
  if (needAdmin()) return;
  const [audit, plans, cnt] = await Promise.all([
    q(sb.from('ac_audit').select('*').eq('org_id', S.m.org_id).order('created_at', { ascending: false }).limit(30)),
    q(sb.from('ac_plans').select('*').order('position')),
    sb.from('ac_employees').select('id', { count: 'exact', head: true }).eq('org_id', S.m.org_id).neq('status', 'inactive')]);
  const s = S.org.settings || {};
  const stName = { trialing: t('Free trial'), active: t('Active'), past_due: t('Payment pending'), restricted: t('Read-only'), canceled: t('Canceled') }[S.org.status];
  let h = head(t('Company settings'));
  h += `<div class="cols even"><div class="panel"><h2>${t('Company')}</h2><form id="f-org" novalidate><div class="err" hidden></div>
      <label class="f"><span>${t('Company name')}</span><input class="in" name="name" value="${esc(S.org.name)}" required></label>
      <label class="f"><span>${t('Industry')}</span><input class="in" name="industry" value="${esc(S.org.industry || '')}"></label>
      <h2 style="font-size:16px;margin:18px 0 10px">${t('Reminders')}</h2>
      <div class="row3"><label class="f"><span>${t('Days before due date')}</span><input class="in" type="number" min="0" max="60" name="reminder_days_before" value="${s.reminder_days_before ?? 7}"></label>
      <label class="f"><span>${t('Every N days when overdue')}</span><input class="in" type="number" min="1" max="30" name="overdue_every_days" value="${s.overdue_every_days ?? 3}"></label>
      <label class="f"><span>${t('Maximum overdue reminders')}</span><input class="in" type="number" min="0" max="10" name="overdue_max" value="${s.overdue_max ?? 3}"></label></div>
      <button class="btn btn-primary" type="submit"${writable() ? '' : ' disabled'}>${t('Save')}</button></form></div>
    <div class="panel"><h2>${t('Subscription')}</h2><ul class="list">
      <li><div class="grow">${t('Plan')}</div><b>${esc(S.plan.name)}</b></li>
      <li><div class="grow">${t('Status')}</div>${tag(stName, S.org.status === 'active' ? 'tag-green' : S.org.status === 'trialing' ? 'tag-blue' : 'tag-red')}</li>
      ${S.org.status === 'trialing' ? `<li><div class="grow">${t('Trial ends')}</div><b>${fmtDate(S.org.trial_ends_at)}</b></li>` : ''}
      ${S.org.period_end ? `<li><div class="grow">${t('Current period ends')}</div><b>${fmtDate(S.org.period_end)}</b></li>` : ''}
      <li><div class="grow">${t('Seats')}</div><b>${cnt?.count ?? 0} / ${S.plan.max_employees + (S.org.extra_employees || 0)}</b></li></ul>
      <h2 style="font-size:16px;margin:18px 0 8px">${t('Available plans')}</h2>
      <div class="tw"><table class="t"><thead><tr><th>${t('Plan')}</th><th>${t('Employees')}</th><th>${t('Monthly')}</th><th>${t('Yearly')}</th></tr></thead><tbody>
      ${plans.map((p) => `<tr><td><b>${esc(p.name)}</b>${p.id === S.plan.id ? ' ' + tag(t('Current'), 'tag-blue') : ''}</td><td class="num">${p.max_employees}</td><td class="num">${money(p.price_monthly)}</td><td class="num">${money(p.price_yearly)}</td></tr>`).join('')}</tbody></table></div>
      <p style="margin-top:12px"><a class="btn btn-ghost btn-sm" href="mailto:info@moyacompany.com?subject=${encodeURIComponent('M.O.Y.A. Academy — ' + S.org.name)}">${t('Change plan or pay')}</a></p>
      <p class="muted" style="margin-top:8px">${t('Plan changes and payments are handled by Moya & Co.')}</p></div></div>`;
  h += `<div class="cols even"><div class="panel"><h2>${t('Your data')}</h2><p class="muted" style="margin-bottom:12px">${t('Download everything your company has in the academy: people, structure, courses, progress, assessments and certificates.')}</p>
      <button class="btn btn-ghost" id="exp-all">${ic('download')}${t('Export all data (JSON)')}</button>
      <h2 style="margin-top:20px">${t('Support access')}</h2><p class="muted">${t('Moya & Co. cannot see your employees’ data. Support only sees company-level information (plan, number of people, courses).')}</p></div>
    <div class="panel"><h2>${t('Activity log')}</h2><ul class="list">${audit.map((a) => `<li><div class="grow"><b>${esc(a.action)}</b><small>${fmtDate(a.created_at)} ${new Date(a.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div></li>`).join('') || `<li class="muted">—</li>`}</ul></div></div>`;
  return h;
}, { after: () => {
  const f = $('#f-org');
  f.onsubmit = async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f));
    try { await q(sb.from('ac_orgs').update({ name: v.name.trim(), industry: v.industry.trim() || null,
        settings: { ...(S.org.settings || {}), reminder_days_before: +v.reminder_days_before, overdue_every_days: Math.max(1, +v.overdue_every_days), overdue_max: +v.overdue_max } }).eq('id', S.m.org_id));
      S.m.org_name = v.name.trim(); await loadOrg(); toast(t('Saved')); go('#/settings'); } catch (x) { fail(x); } };
  $('#exp-all').onclick = async () => {
    try { const d = await orgData(['depts', 'positions', 'employees', 'courses', 'modules', 'lessons', 'enrollments', 'progress', 'attempts', 'certs', 'paths', 'levels', 'reqs', 'programs']);
      const qs = await q(sb.from('ac_questions').select('*').eq('org_id', S.m.org_id));
      delete d.by; d.questions = qs; d.company = S.org; d.exported_at = new Date().toISOString();
      download(`academy-export-${isoDay(new Date())}.json`, JSON.stringify(d, null, 2), 'application/json'); } catch (x) { fail(x); }
  };
} });

document.addEventListener('click', (e) => {
  const r = e.target.closest('tr[data-href]');
  if (r && !e.target.closest('a,button,input')) go(r.dataset.href);
});
