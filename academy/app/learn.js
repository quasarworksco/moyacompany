/* Portal del empleado: mi academia, reproductor de cursos, certificados, carrera y avisos */
import { sb, S, t, esc, ic, on, go, $, $$, q, head, empty, toast, fail, tag, fmtDate, isStaff, refreshUnread, colorOf, mini, errMsg } from './core.js';
import { orgData, courseTree, requiredByCourse, enrollmentPct, progressIndex, isOverdue, certValid, careerSpot, reqMet, signed, embedOf, prose } from './data.js';

const me = () => S.m.employee_id;
async function myData() {
  const o = S.m.org_id, e = me();
  const [courses, enrollments, certs, modules, lessons, emp] = await Promise.all([
    q(sb.from('ac_courses').select('*').eq('org_id', o).eq('status', 'published').order('title')),
    q(sb.from('ac_enrollments').select('*').eq('employee_id', e)),
    q(sb.from('ac_certificates').select('*').eq('employee_id', e).order('issued_at', { ascending: false })),
    q(sb.from('ac_modules').select('id, course_id, title, position').eq('org_id', o)),
    q(sb.from('ac_lessons').select('id, module_id, kind, is_required, title, position').eq('org_id', o)),
    q(sb.from('ac_employees').select('*').eq('id', e).single())]);
  const ids = enrollments.map((x) => x.id);
  const progress = ids.length ? await q(sb.from('ac_lesson_progress').select('*').in('enrollment_id', ids)) : [];
  return { courses, enrollments, certs, modules, lessons, progress, emp };
}
const statusOf = (e) => isOverdue(e) ? [t('Overdue'), 'tag-red'] : e.status === 'completed' ? [t('Completed'), 'tag-green'] : e.status === 'in_progress' ? [t('In progress'), 'tag-blue'] : [t('Not started'), ''];

/* ---------- Inicio del empleado ---------- */
export async function learnHome() {
  const d = await myData();
  const req = requiredByCourse(d.modules, d.lessons), pi = progressIndex(d.progress);
  const co = Object.fromEntries(d.courses.map((c) => [c.id, c]));
  const mine = d.enrollments.filter((e) => co[e.course_id]).sort((a, b) => (a.status === 'completed') - (b.status === 'completed') || String(a.due_date || '9').localeCompare(String(b.due_date || '9')));
  const open = mine.filter((e) => e.status !== 'completed');
  const cur = open.find((e) => e.status === 'in_progress') || open[0];
  const first = (d.emp.full_name || '').split(' ')[0];
  let h = '';
  if (isStaff()) h += head(t('My Academy'), t('Your own training as an employee of {c}.', { c: esc(S.org.name) }));
  h += `<section class="welcome"><div><h1>${t('Hi, {n}', { n: esc(first) })}</h1><p>${open.length ? t('You have {n} courses to complete.', { n: open.length }) : mine.length ? t('You are up to date with your training. Great work!') : t('No training assigned yet. Explore the catalog below.')}</p></div>
    ${cur ? `<div class="cont"><small>${t('Continue where you left off')}</small><b>${esc(co[cur.course_id].title)}</b>${mini(enrollmentPct(cur, req, pi))}
      <a class="btn btn-w btn-sm" href="#/course/${cur.course_id}">${ic('play')}${t('Continue')}</a></div>` : ''}</section>`;
  h += `<div class="kpis k4"><div class="kpi"><small>${t('Assigned')}</small><b>${mine.length}</b></div><div class="kpi"><small>${t('Completed')}</small><b>${mine.filter((e) => e.status === 'completed').length}</b></div>
    <div class="kpi"><small>${t('Overdue')}</small><b>${mine.filter(isOverdue).length}</b></div><div class="kpi"><small>${t('Certificates')}</small><b>${d.certs.filter(certValid).length}</b></div></div>`;
  h += `<div class="panel"><h2>${t('My courses')}</h2>${mine.length ? `<div class="courses">${mine.map((e) => card(co[e.course_id], e, enrollmentPct(e, req, pi))).join('')}</div>` : `<p class="muted">${t('When your company assigns you training, it appears here with its due date.')}</p>`}</div>`;
  const other = d.courses.filter((c) => !d.enrollments.some((e) => e.course_id === c.id));
  if (other.length) h += `<div class="panel"><h2>${t('Course catalog')}<span class="tag">${other.length}</span></h2><p class="muted" style="margin:-4px 0 12px">${t('Optional courses from your company. Start any of them whenever you want.')}</p><div class="courses">${other.map((c) => card(c, null, 0)).join('')}</div></div>`;
  return h;
}
function card(c, e, p) {
  const st = e ? statusOf(e) : null;
  return `<a class="ccard" href="#/course/${c.id}"><div class="cover" style="background:linear-gradient(120deg, ${colorOf(c.title)}, #0b1d55)">${c.category ? `<span class="tag" style="background:rgba(255,255,255,.9)">${esc(c.category)}</span>` : ''}</div>
    <div class="body"><h3>${esc(c.title)}</h3>${c.description ? `<p>${esc(c.description.slice(0, 110))}${c.description.length > 110 ? '…' : ''}</p>` : ''}
    <div style="margin-top:auto;display:grid;gap:8px">${e ? `${mini(p)}<div style="display:flex;gap:6px;flex-wrap:wrap">${tag(st[0], st[1])}${e.due_date ? `<span class="muted" style="font-size:13px">${t('Due')} ${fmtDate(e.due_date)}</span>` : ''}</div>` : `<span class="tag">${t('Optional')}</span>`}</div></div></a>`;
}
on('/learn', learnHome);

/* ---------- Reproductor del curso ---------- */
on('/course/:id', async (id) => playerView(id, null), { after: (id) => playerAfter(id, null) });
on('/course/:id/:lesson', async (id, l) => playerView(id, l), { after: (id, l) => playerAfter(id, l) });

let P = null; // estado del reproductor
async function playerView(id, lessonId) {
  const tree = await courseTree(id).catch(() => null);
  if (!tree || !tree.course) return empty(t('Course not available'), t('It may have been archived or unpublished.'));
  const { course: c, modules, lessons } = tree;
  const enr = (await q(sb.from('ac_enrollments').select('*').eq('employee_id', me()).eq('course_id', id)))[0] || null;
  const prog = enr ? await q(sb.from('ac_lesson_progress').select('*').eq('enrollment_id', enr.id)) : [];
  const pm = Object.fromEntries(prog.map((p) => [p.lesson_id, p.state]));
  const preview = c.status !== 'published';
  if (!lessons.length) return `<a class="back" href="#/">${ic('left')}${t('My Academy')}</a>` + empty(t('This course has no lessons yet'), '');
  let cur = lessons.find((l) => l.id === lessonId);
  if (!cur) cur = lessons.find((l) => l.id === enr?.last_lesson_id && !(l.kind === 'quiz' ? pm[l.id] === 'passed' : pm[l.id])) || lessons.find((l) => !(l.kind === 'quiz' ? pm[l.id] === 'passed' : pm[l.id])) || lessons[0];
  const idx = lessons.indexOf(cur);
  const req = lessons.filter((l) => l.is_required);
  const done = req.filter((l) => (l.kind === 'quiz' ? pm[l.id] === 'passed' : pm[l.id])).length;
  const pctv = enr?.status === 'completed' ? 100 : req.length ? Math.round((done / req.length) * 100) : 0;
  P = { c, cur, enr, pm, lessons, idx, preview };
  const stCls = (l) => (pm[l.id] === 'passed' || (pm[l.id] && l.kind !== 'quiz') ? 'passed' : '');
  let h = `<a class="back" href="#${isStaff() && preview ? '/course-edit/' + c.id : '/'}">${ic('left')}${preview ? t('Back to the editor') : t('My Academy')}</a>`;
  if (preview) h += `<div class="banner warn">${t('Preview: this course is not published, so progress is not saved.')}</div>`;
  h += `<div class="ph"><div><h1>${esc(c.title)}</h1><p>${enr ? `${t('Progress')}: <b>${pctv}%</b>${enr.due_date ? ` · ${t('Due')} ${fmtDate(enr.due_date)}` : ''}${isOverdue(enr) ? ' ' + tag(t('Overdue'), 'tag-red') : ''}` : t('Passing score: {p}%', { p: c.passing_score })}</p></div>
    ${enr?.status === 'completed' ? `<div class="act">${tag(t('Completed'), 'tag-green')}<a class="btn btn-ghost btn-sm" href="#/my/certificates">${ic('cert')}${t('My certifications')}</a></div>` : ''}</div>`;
  h += `<div class="player"><nav class="outline" aria-label="${t('Course content')}">${modules.map((m, i) => `<div class="m">${t('Module')} ${i + 1} · ${esc(m.title)}</div>
    ${m.lessons.map((l) => `<a href="#/course/${c.id}/${l.id}"${l.id === cur.id ? ' aria-current="true"' : ''}><span class="st ${stCls(l)}" aria-hidden="true">${stCls(l) ? '✓' : ''}</span><span style="flex:1">${esc(l.title)}</span>${l.kind === 'quiz' ? tag(t('Quiz'), 'tag-gold') : ''}</a>`).join('')}`).join('')}</nav>
    <article class="stage" id="stage">${tag({ video: t('Video'), text: t('Reading'), document: t('Document'), quiz: t('Assessment') }[cur.kind])}${cur.is_required ? '' : ' ' + tag(t('Optional'))}<h2>${esc(cur.title)}</h2>
    <div id="lesson-body"><div class="spin" style="margin:30px auto"></div></div>
    <div class="navrow"><span>${idx > 0 ? `<a class="btn btn-ghost btn-sm" href="#/course/${c.id}/${lessons[idx - 1].id}">${ic('left')}${t('Previous')}</a>` : ''}</span>
      <span id="lesson-actions"></span></div></article></div>`;
  return h;
}

async function playerAfter() {
  if (!P) return;
  const { c, cur, pm, preview } = P;
  const body = $('#lesson-body');
  if (!preview) sb.rpc('ac_touch', { p_lesson: cur.id }).then(() => {});
  let html = '';
  try {
    if (cur.kind === 'video') {
      const src = cur.file_path ? { type: 'video', src: await signed(cur.file_path, 4 * 3600) } : embedOf(cur.video_url);
      html = !src ? `<p class="muted">${t('This video has not been added yet.')}</p>` : src.type === 'iframe' ? `<iframe class="media" src="${esc(src.src)}" title="${esc(cur.title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>`
        : src.type === 'video' ? `<video class="media" src="${esc(src.src)}" controls playsinline preload="metadata"></video>` : `<a class="btn btn-ghost" href="${esc(src.src)}" target="_blank" rel="noopener">${ic('play')}${t('Open video')}</a>`;
      if (cur.body) html += `<div class="prose" style="margin-top:16px">${prose(cur.body, esc)}</div>`;
    } else if (cur.kind === 'text') {
      html = `<div class="prose">${prose(cur.body, esc) || `<p class="muted">${t('No content yet.')}</p>`}</div>`;
    } else if (cur.kind === 'document') {
      if (cur.body) html += `<div class="prose">${prose(cur.body, esc)}</div>`;
      if (cur.file_path) {
        const url = await signed(cur.file_path, 4 * 3600);
        const isPdf = /\.pdf$/i.test(cur.file_name || cur.file_path), isImg = /\.(png|jpe?g)$/i.test(cur.file_name || '');
        html += isPdf ? `<iframe class="docframe" src="${esc(url)}" title="${esc(cur.file_name)}"></iframe>` : isImg ? `<img src="${esc(url)}" alt="${esc(cur.title)}" style="max-width:100%;border-radius:12px">` : '';
        html += `<p style="margin-top:12px"><a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">${ic('download')}${t('Open / download')} ${esc(cur.file_name || '')}</a></p>`;
      } else html += `<p class="muted">${t('The document has not been uploaded yet.')}</p>`;
    } else if (cur.kind === 'quiz') { html = await quizHtml(); }
  } catch (x) { html = `<div class="err">${esc(x.message || x)}</div>`; }
  if (!document.contains(body)) return;
  body.innerHTML = html;
  actions();
  if (cur.kind === 'quiz') bindQuiz();
}
function nextHref() { const n = P.lessons[P.idx + 1]; return n ? `#/course/${P.c.id}/${n.id}` : null; }
function actions() {
  const { cur, pm, preview } = P;
  const box = $('#lesson-actions'); if (!box) return; const nx = nextHref();
  if (cur.kind === 'quiz') { box.innerHTML = nx && pm[cur.id] === 'passed' ? `<a class="btn btn-primary btn-sm" href="${nx}">${t('Next')} →</a>` : nx ? `<a class="btn btn-ghost btn-sm" href="${nx}">${t('Skip for now')} →</a>` : ''; return; }
  if (pm[cur.id] || preview) { box.innerHTML = `${pm[cur.id] ? `<span class="tag tag-green" style="margin-right:8px">${t('Completed')}</span>` : ''}${nx ? `<a class="btn btn-primary btn-sm" href="${nx}">${t('Next')} →</a>` : ''}`; return; }
  box.innerHTML = `<button class="btn btn-primary btn-sm" id="mark">${ic('check')}${t('Mark as completed')}${nx ? ' · ' + t('Next') : ''}</button>`;
  $('#mark').onclick = async (e) => {
    e.target.disabled = true;
    try { const r = await q(sb.rpc('ac_mark_viewed', { p_lesson: cur.id }));
      if (r.completed) return finished();
      go(nx || location.hash); } catch (x) { fail(x); e.target.disabled = false; }
  };
}
function finished() {
  toast(t('Course completed!'));
  refreshUnread();
  go(`#/course/${P.c.id}/${P.cur.id}`);
  setTimeout(() => { const s = $('#stage'); if (s) s.insertAdjacentHTML('afterbegin', `<div class="result pass" style="margin:0 0 14px">${t('Congratulations! You completed this course.')} ${P.c.issues_certificate ? `<a href="#/my/certificates">${t('See your certificate')}</a>` : ''}</div>`); }, 600);
}

/* ---------- Evaluación ---------- */
async function quizHtml() {
  const { cur, c, pm, preview } = P;
  const qs = await q(sb.from('ac_questions').select('id, prompt, options, position').eq('lesson_id', cur.id).order('position'));
  const at = await q(sb.from('ac_attempts').select('score, passed, created_at').eq('lesson_id', cur.id).eq('employee_id', me()).order('created_at', { ascending: false }));
  P.qs = qs;
  const left = c.max_attempts == null ? null : Math.max(0, c.max_attempts - at.length);
  let h = cur.body ? `<div class="prose">${prose(cur.body, esc)}</div>` : '';
  h += `<p class="muted" style="margin-bottom:14px">${t('{n} questions · Passing score {p}%', { n: qs.length, p: c.passing_score })}${left !== null ? ' · ' + t('Attempts left: {n}', { n: left }) : ''}</p>`;
  if (at.length) h += `<p class="muted" style="margin:-8px 0 14px">${t('Your attempts')}: ${at.map((a) => tag(a.score + '%', a.passed ? 'tag-green' : 'tag-red')).join(' ')}</p>`;
  if (!qs.length) return h + `<p class="muted">${t('This assessment has no questions yet.')}</p>`;
  if (pm[cur.id] === 'passed') return h + `<div class="result pass">${t('You passed this assessment with {s}%.', { s: Math.max(...at.map((a) => a.score)) })}</div>`;
  if (left === 0 && !preview) return h + `<div class="result fail">${t('No attempts left. Your administrator can grant you another attempt.')}</div>`;
  h += `<form id="quiz" novalidate>${qs.map((x, i) => `<fieldset class="q" data-q="${x.id}" style="margin:0 0 10px"><legend style="padding:0"><p style="font-weight:600;color:var(--navy);margin-bottom:8px">${i + 1}. ${esc(x.prompt)}</p></legend>
    ${(x.options || []).map((o, j) => `<label><input type="radio" name="${x.id}" value="${j}" required>${esc(o)}</label>`).join('')}</fieldset>`).join('')}
    <div class="err" hidden></div><div id="quiz-res"></div>
    ${preview ? `<p class="muted">${t('Preview: answers are not submitted.')}</p>` : `<button class="btn btn-primary" type="submit">${t('Submit answers')}</button>`}</form>`;
  return h;
}
function bindQuiz() {
  const f = $('#quiz'); if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const err = f.querySelector('.err'); err.hidden = true;
    const ans = {};
    for (const x of P.qs) { const v = f.querySelector(`input[name="${x.id}"]:checked`); if (!v) { err.textContent = t('Answer every question before submitting.'); err.hidden = false; f.querySelector(`[data-q="${x.id}"]`).scrollIntoView({ block: 'center' }); return; } ans[x.id] = +v.value; }
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      const r = await q(sb.rpc('ac_submit_quiz', { p_lesson: P.cur.id, p_answers: ans }));
      for (const [qid, ok] of Object.entries(r.detail || {})) f.querySelector(`[data-q="${qid}"]`)?.classList.add(ok ? 'right' : 'wrong');
      $$('input', f).forEach((i) => (i.disabled = true));
      const nx = nextHref();
      $('#quiz-res').innerHTML = r.passed
        ? `<div class="result pass">${t('Passed with {s}%. Well done!', { s: r.score })}</div>`
        : `<div class="result fail">${t('Score {s}% — you need {p}% to pass.', { s: r.score, p: r.passing })} ${r.attempts_left === 0 ? t('No attempts left. Your administrator can grant you another attempt.') : r.attempts_left != null ? t('Attempts left: {n}', { n: r.attempts_left }) : ''}</div>
          ${r.attempts_left !== 0 ? `<button type="button" class="btn btn-ghost btn-sm" style="margin-top:10px" onclick="location.reload()">${t('Try again')}</button>` : ''}`;
      btn.remove();
      if (r.completed) finished();
      else if (r.passed) { P.pm[P.cur.id] = 'passed'; actions(); if (nx) $('#quiz-res').insertAdjacentHTML('beforeend', `<a class="btn btn-primary btn-sm" style="margin-top:10px" href="${nx}">${t('Next')} →</a>`); }
    } catch (x) { err.textContent = errMsg(x); err.hidden = false; btn.disabled = false; }
  };
}

/* ---------- Mis certificados ---------- */
on('/my/certificates', async () => {
  const cs = await q(sb.from('ac_certificates').select('*').eq('employee_id', me()).order('issued_at', { ascending: false }));
  let h = head(t('My certifications'), t('Earned automatically when you complete a course.'));
  h += `<div class="panel">${cs.length ? `<ul class="list">${cs.map((c) => `<li>${ic('cert')}<div class="grow"><b>${esc(c.title)}</b><small class="mono">${esc(c.number)} · ${t('Issued')} ${fmtDate(c.issued_at)}${c.expires_at ? ' · ' + t('Expires') + ' ' + fmtDate(c.expires_at) : ''}</small></div>
    ${certValid(c) ? tag(t('Active'), 'tag-green') : tag(c.revoked_at ? t('Revoked') : t('Expired'), 'tag-red')}<a class="btn btn-ghost btn-sm" href="#/certificate/${c.id}">${t('View')}</a></li>`).join('')}</ul>`
    : empty(t('No certificates yet'), t('Complete your assigned courses to earn them.'), `<a class="btn btn-primary btn-sm" href="#/">${t('Go to my courses')}</a>`)}</div>`;
  return h;
});
on('/certificate/:id', async (id) => {
  const c = await q(sb.from('ac_certificates').select('*').eq('id', id).single());
  const e = await q(sb.from('ac_employees').select('full_name').eq('id', c.employee_id).single());
  const verify = location.origin + location.pathname + '#/verify/' + encodeURIComponent(c.number);
  return `<div class="no-print" style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap"><a class="back" style="margin:0" href="#${c.employee_id === me() ? '/my/certificates' : '/certifications'}">${ic('left')}${t('Back')}</a>
      <button class="btn btn-primary btn-sm" onclick="window.print()" style="margin-left:auto">${ic('print')}${t('Print / save as PDF')}</button></div>
    <div class="cert"><img src="../assets/img/moya-mark.png" alt=""><div class="k">${t('Certificate of completion')}</div>
      <h1>${esc(c.title)}</h1><p>${t('This certifies that')}</p><div class="name">${esc(e.full_name)}</div>
      <p>${t('successfully completed the required training and assessments of {c}.', { c: `<b>${esc(S.org.name)}</b>` })}</p>
      <div class="meta"><div><b>${fmtDate(c.issued_at)}</b>${t('Issued')}</div>${c.expires_at ? `<div><b>${fmtDate(c.expires_at)}</b>${t('Valid until')}</div>` : ''}<div><b class="num">${esc(c.number)}</b>${t('Certificate number')}</div></div>
      ${!certValid(c) ? `<p style="margin-top:18px">${tag(c.revoked_at ? t('Revoked') : t('Expired'), 'tag-red')}</p>` : ''}
      <p class="muted" style="margin-top:24px;font-size:12.5px">${t('Verify at')} ${esc(verify)}<br>M.O.Y.A. Academy · Moya &amp; Co., LLC</p></div>`;
});

/* ---------- Mi carrera ---------- */
on('/my/career', async () => {
  const o = S.m.org_id;
  const [emp, paths, levels, reqs, enrollments, certs, courses, positions] = await Promise.all([
    q(sb.from('ac_employees').select('*').eq('id', me()).single()), q(sb.from('ac_career_paths').select('*').eq('org_id', o)),
    q(sb.from('ac_career_levels').select('*').eq('org_id', o).order('rank')), q(sb.from('ac_career_reqs').select('*').eq('org_id', o)),
    q(sb.from('ac_enrollments').select('*').eq('employee_id', me())), q(sb.from('ac_certificates').select('*').eq('employee_id', me())),
    q(sb.from('ac_courses').select('id, title, status').eq('org_id', o)), q(sb.from('ac_positions').select('id, title').eq('org_id', o))]);
  const co = Object.fromEntries(courses.map((c) => [c.id, c]));
  const sp = careerSpot(emp, paths, levels, reqs, enrollments, certs);
  let h = head(t('My career path'), t('See what you need to reach the next level in the company.'));
  if (!sp) return h + `<div class="panel">${empty(t('No career path linked to your position yet'), t('Your company has not linked your position to a career path. Ask your manager.'))}</div>`;
  h += `<div class="kpis k3"><div class="kpi"><small>${t('Current level')}</small><b style="font-size:19px">${esc(sp.current.title)}</b></div>
    <div class="kpi"><small>${t('Next level')}</small><b style="font-size:19px">${sp.next ? esc(sp.next.title) : t('Top level')}</b></div>
    <div class="kpi"><small>${t('Requirements completed')}</small><b>${sp.next ? sp.progress + '%' : '—'}</b>${sp.next ? `<div class="bar${sp.progress >= 100 ? ' green' : ''}" style="margin-top:8px"><i style="width:${sp.progress}%"></i></div>` : ''}</div></div>`;
  h += `<div class="panel"><h2>${ic('career')}${esc(sp.path.name)}</h2><div class="path">${sp.levels.map((l, i) => {
    const rs = reqs.filter((r) => r.level_id === l.id); const cls = i < sp.index ? 'done' : i === sp.index ? 'current' : i === sp.index + 1 ? 'next' : '';
    return `<div class="lvl ${cls}">${i === sp.index ? `<span class="badge">${tag(t('You are here'), 'tag-blue')}</span>` : i === sp.index + 1 ? `<span class="badge">${tag(t('Next'), 'tag-gold')}</span>` : ''}
      <span class="rank">${t('LEVEL')} ${i + 1}</span><h3>${esc(l.title)}</h3>
      <ul>${rs.map((r) => { const ok = reqMet(r, enrollments, certs, me()); const c = co[r.course_id];
        return `<li class="${ok ? 'ok' : ''}"><span class="ck">${ok ? '✓' : ''}</span><span>${r.kind === 'certification' ? t('Certificate') + ': ' : ''}${c?.status === 'published' && i > sp.index && !ok ? `<a href="#/course/${c.id}">${esc(c.title)}</a>` : esc(c?.title || t('Course'))}</span></li>`; }).join('') || `<li class="muted">${t('No requirements')}</li>`}</ul></div>`; }).join('')}</div>
    <p class="muted" style="margin-top:14px">${sp.next && sp.progress === 100 ? t('You completed every requirement for the next level. Your manager will review your promotion.') : t('The percentage shows completed requirements. Promotion decisions are made by your company.')}</p></div>`;
  return h;
});

/* ---------- Notificaciones ---------- */
const NT = [['New training assigned: ', 'New training assigned: '], ['Due soon: ', 'Due soon: '], ['Overdue: ', 'Overdue: '], ['Certificate earned: ', 'Certificate earned: '], ['Certificate expiring: ', 'Certificate expiring: '], ['Due ', 'Due '], ['Expires ', 'Expires ']];
const tr = (s) => { if (!s) return ''; for (const [k] of NT) if (s.startsWith(k)) return t(k) + s.slice(k.length); return s; };
const linkOf = (l) => !l ? null : l.startsWith('course/') ? '#/' + l : l === 'certificates' ? '#/my/certificates' : '#/' + l;
on('/notifications', async () => {
  const ns = await q(sb.from('ac_notifications').select('*').eq('employee_id', me()).order('created_at', { ascending: false }).limit(100));
  const unread = ns.filter((n) => !n.read_at).length;
  let h = head(t('Notifications'), unread ? t('{n} unread', { n: unread }) : t('You are up to date.'), unread ? `<button class="btn btn-ghost btn-sm" id="read-all">${ic('check')}${t('Mark all as read')}</button>` : '');
  const icon = { assignment: 'assign', due_soon: 'bell', overdue: 'bell', certificate: 'cert', cert_expiring: 'cert' };
  h += `<div class="panel">${ns.length ? `<ul class="list">${ns.map((n) => `<li style="${n.read_at ? '' : 'background:var(--blue-soft);margin:0 -12px;padding:10px 12px;border-radius:10px'}">${ic(icon[n.kind] || 'bell')}<div class="grow">
      ${linkOf(n.link) ? `<a href="${linkOf(n.link)}" data-nid="${n.id}"><b>${esc(tr(n.title))}</b></a>` : `<b>${esc(tr(n.title))}</b>`}<small>${n.body ? esc(tr(n.body)) + ' · ' : ''}${fmtDate(n.created_at)}</small></div>
      ${n.kind === 'overdue' ? tag(t('Overdue'), 'tag-red') : ''}</li>`).join('')}</ul>` : empty(t('No notifications'), t('Assignments, reminders and certificates appear here.'))}</div>`;
  return h;
}, { after: () => {
  const mark = async (ids) => { if (!ids.length) return; await sb.from('ac_notifications').update({ read_at: new Date().toISOString() }).in('id', ids); refreshUnread(); };
  $('#read-all')?.addEventListener('click', async () => { const ns = await q(sb.from('ac_notifications').select('id').eq('employee_id', me()).is('read_at', null)); await mark(ns.map((n) => n.id)); go('#/notifications'); });
  $$('[data-nid]').forEach((a) => a.addEventListener('click', () => mark([a.dataset.nid])));
} });
