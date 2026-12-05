/* Course Builder: cursos → módulos → lecciones (video, texto, documento, evaluación) */
import { sb, S, t, esc, ic, on, go, $, $$, q, head, empty, dialog, confirmDlg, toast, fail, tag, fmtDate, isAdmin, writable } from './core.js';
import { orgData, courseTree, upload, signed, embedOf } from './data.js';
import { assignDlg } from './admin.js';

const KIND = () => ({ video: t('Video'), text: t('Text'), document: t('Document'), quiz: t('Assessment') });
const KIND_TAG = { video: 'tag-blue', text: '', document: 'tag-amber', quiz: 'tag-gold' };
const ST = () => ({ draft: [t('Draft'), ''], published: [t('Published'), 'tag-green'], archived: [t('Archived'), 'tag-red'] });

/* ---------- Lista de cursos ---------- */
on('/courses', async () => {
  if (!isAdmin()) { go('#/'); return; }
  const d = await orgData(['courses', 'modules', 'lessons', 'enrollments']);
  const max = S.plan?.max_courses;
  let h = head(t('Course Builder'), max ? t('{u} of {l} courses on your plan', { u: d.courses.length, l: max }) : t('Create training for your team: modules, lessons, documents, videos and assessments.'),
    `<button class="btn btn-primary btn-sm" id="new-c"${writable() ? '' : ' disabled'}>${ic('plus')}${t('New course')}</button>`);
  if (!d.courses.length) return h + `<div class="panel">${empty(t('No courses yet'), t('Example: “Food Safety Basics” with a video, the safety manual (PDF) and a final assessment.'), `<button class="btn btn-primary btn-sm" data-newc>${t('Create the first course')}</button>`)}</div>`;
  h += `<div class="panel"><div class="tw"><table class="t"><thead><tr><th>${t('Course')}</th><th>${t('Status')}</th><th>${t('Modules')}</th><th>${t('Lessons')}</th><th>${t('Assessments')}</th><th>${t('Assigned')}</th><th>${t('Passing score')}</th></tr></thead><tbody>
    ${d.courses.map((c) => { const ms = d.modules.filter((m) => m.course_id === c.id); const ls = d.lessons.filter((l) => ms.some((m) => m.id === l.module_id)); const st = ST()[c.status];
      return `<tr class="click" data-href="#/course-edit/${c.id}"><td><b>${esc(c.title)}</b>${c.category ? `<small class="muted" style="display:block">${esc(c.category)}</small>` : ''}</td><td>${tag(st[0], st[1])}</td>
      <td class="num">${ms.length}</td><td class="num">${ls.length}</td><td class="num">${ls.filter((l) => l.kind === 'quiz').length}</td><td class="num">${d.enrollments.filter((e) => e.course_id === c.id).length}</td><td class="num">${c.passing_score}%</td></tr>`; }).join('')}</tbody></table></div></div>`;
  return h;
}, { after: () => { $$('#new-c, [data-newc]').forEach((b) => (b.onclick = () => courseDlg())); } });
on('/courses\\?new', async () => { go('#/courses'); setTimeout(() => isAdmin() && writable() && courseDlg(), 400); });

function courseDlg(c) {
  dialog({ title: c ? t('Course settings') : t('New course'), submit: c ? t('Save') : t('Create course'), wide: true,
    body: `<label class="f"><span>${t('Title')}</span><input class="in" name="title" value="${esc(c?.title || '')}" required maxlength="140" placeholder="${t('e.g. Customer Service Excellence')}"></label>
      <label class="f"><span>${t('Description')}</span><textarea class="in" name="description" style="min-height:90px" maxlength="1200">${esc(c?.description || '')}</textarea></label>
      <div class="row3"><label class="f"><span>${t('Category')}</span><input class="in" name="category" value="${esc(c?.category || '')}" placeholder="${t('e.g. Safety')}"></label>
      <label class="f"><span>${t('Passing score (%)')}</span><input class="in" type="number" name="passing_score" min="1" max="100" value="${c?.passing_score ?? 80}" required></label>
      <label class="f"><span>${t('Attempts per assessment')}</span><input class="in" type="number" name="max_attempts" min="1" max="20" value="${c ? c.max_attempts ?? '' : 3}" placeholder="${t('Unlimited')}"></label></div>
      <label class="chk"><input type="checkbox" name="issues_certificate"${!c || c.issues_certificate ? ' checked' : ''}>${t('Issue a certificate automatically when completed')}</label>
      <label class="f" style="margin-top:8px"><span>${t('Certificate valid for (months)')}</span><input class="in" type="number" name="cert_valid_months" min="1" max="120" value="${c?.cert_valid_months ?? ''}" placeholder="${t('Never expires')}"><small>${t('Use it for certifications that must be renewed (e.g. food handling every 12 months).')}</small></label>`,
    onSubmit: async (f) => {
      const fd = new FormData(f);
      const row = { title: fd.get('title').trim(), description: fd.get('description').trim() || null, category: fd.get('category').trim() || null,
        passing_score: Math.min(100, Math.max(1, Number(fd.get('passing_score')) || 80)), max_attempts: fd.get('max_attempts') ? Number(fd.get('max_attempts')) : null,
        issues_certificate: !!fd.get('issues_certificate'), cert_valid_months: fd.get('cert_valid_months') ? Number(fd.get('cert_valid_months')) : null, updated_at: new Date().toISOString() };
      if (c) { await q(sb.from('ac_courses').update(row).eq('id', c.id)); go(location.hash); }
      else { const n = await q(sb.from('ac_courses').insert({ ...row, org_id: S.m.org_id }).select('id').single());
        await q(sb.from('ac_modules').insert({ org_id: S.m.org_id, course_id: n.id, title: t('Module 1'), position: 1 }));
        go('#/course-edit/' + n.id); }
    } });
}

/* ---------- Editor de curso ---------- */
let ED = null;
on('/course-edit/:id', async (id) => {
  if (!isAdmin()) { go('#/'); return; }
  const { course: c, modules } = await courseTree(id);
  ED = { c, modules };
  const qIds = modules.flatMap((m) => m.lessons).filter((l) => l.kind === 'quiz').map((l) => l.id);
  const qs = qIds.length ? await q(sb.from('ac_questions').select('id, lesson_id').in('lesson_id', qIds)) : [];
  const ro = !writable();
  const st = ST()[c.status], K = KIND();
  const total = modules.reduce((s, m) => s + m.lessons.length, 0);
  let h = `<a class="back" href="#/courses">${ic('left')}${t('Course Builder')}</a>` + head(esc(c.title) + ' ' + tag(st[0], st[1]), esc(c.description || ''),
    `<a class="btn btn-ghost btn-sm" href="#/course/${c.id}">${ic('play')}${t('Preview')}</a>
     <button class="btn btn-ghost btn-sm" id="c-set"${ro ? ' disabled' : ''}>${ic('gear')}${t('Settings')}</button>
     ${c.status === 'published' ? `<button class="btn btn-ghost btn-sm" id="c-asg"${ro ? ' disabled' : ''}>${ic('assign')}${t('Assign')}</button><button class="btn btn-ghost btn-sm" data-status="draft"${ro ? ' disabled' : ''}>${t('Unpublish')}</button>`
      : `<button class="btn btn-primary btn-sm" data-status="published"${ro || !total ? ' disabled' : ''}>${ic('check')}${t('Publish')}</button>`}`);
  h += `<div class="builder"><div>`;
  modules.forEach((m, mi) => {
    h += `<section class="mod"><header><span class="tag">${t('Module')} ${mi + 1}</span><b>${esc(m.title)}</b>
      <button class="icon-btn" data-mup="${m.id}" aria-label="${t('Move up')}"${mi === 0 || ro ? ' disabled' : ''}>${ic('up')}</button>
      <button class="icon-btn" data-mdown="${m.id}" aria-label="${t('Move down')}"${mi === modules.length - 1 || ro ? ' disabled' : ''}>${ic('down')}</button>
      <button class="icon-btn" data-medit="${m.id}" aria-label="${t('Rename')}"${ro ? ' disabled' : ''}>${ic('edit')}</button>
      <button class="icon-btn" data-mdel="${m.id}" aria-label="${t('Delete')}"${ro ? ' disabled' : ''}>${ic('trash')}</button></header>
      ${m.lessons.map((l, li) => { const nq = qs.filter((x) => x.lesson_id === l.id).length;
        const warn = (l.kind === 'quiz' && !nq) || (l.kind === 'video' && !l.video_url && !l.file_path) || (l.kind === 'document' && !l.file_path) || (l.kind === 'text' && !l.body);
        return `<div class="les">${tag(K[l.kind], KIND_TAG[l.kind])}<div class="ttl"><b>${esc(l.title)}</b> <span class="opt">${l.is_required ? t('Required') : t('Optional')}${l.kind === 'quiz' ? ' · ' + t('{n} questions', { n: nq }) : ''}${l.file_name ? ' · ' + esc(l.file_name) : ''}</span>
          ${warn ? `<span class="tag tag-red" style="margin-left:6px">${t('No content yet')}</span>` : ''}</div>
          <button class="icon-btn" data-lup="${l.id}" aria-label="${t('Move up')}"${li === 0 || ro ? ' disabled' : ''}>${ic('up')}</button>
          <button class="icon-btn" data-ldown="${l.id}" aria-label="${t('Move down')}"${li === m.lessons.length - 1 || ro ? ' disabled' : ''}>${ic('down')}</button>
          <button class="btn btn-ghost btn-sm" data-ledit="${l.id}"${ro ? ' disabled' : ''}>${ic('edit')}${t('Edit')}</button></div>`; }).join('') || `<p class="muted" style="padding:12px 14px">${t('No lessons in this module yet.')}</p>`}
      ${ro ? '' : `<form class="add-les" data-addl="${m.id}"><input class="in" name="title" placeholder="${t('New lesson title')}" required maxlength="140" aria-label="${t('New lesson title')}">
        <select class="in" name="kind" aria-label="${t('Type')}">${Object.entries(K).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <button class="btn btn-dark btn-sm" type="submit">${ic('plus')}${t('Add lesson')}</button></form>`}</section>`;
  });
  if (!ro) h += `<form class="add-les panel" id="add-mod" style="border-radius:var(--r)"><input class="in" name="title" placeholder="${t('New module title')}" required maxlength="140" aria-label="${t('New module title')}"><button class="btn btn-ghost btn-sm" type="submit">${ic('plus')}${t('Add module')}</button></form>`;
  h += `</div><aside class="sticky"><div class="panel"><h2>${t('Rules')}</h2><ul class="list">
      <li><div class="grow">${t('Passing score')}</div><b>${c.passing_score}%</b></li>
      <li><div class="grow">${t('Attempts per assessment')}</div><b>${c.max_attempts ?? t('Unlimited')}</b></li>
      <li><div class="grow">${t('Certificate')}</div><b>${c.issues_certificate ? (c.cert_valid_months ? t('{n} months', { n: c.cert_valid_months }) : t('No expiry')) : t('No')}</b></li>
      <li><div class="grow">${t('Last update')}</div><b>${fmtDate(c.updated_at)}</b></li></ul></div>
    <div class="panel"><h2>${t('How completion works')}</h2><p class="muted">${t('Content lessons (video, text, document) count as viewed when the employee marks them as completed. Assessments only count when passed with the passing score. When every required lesson is done, the course is completed and the certificate is issued.')}</p></div>
    ${c.status !== 'archived' ? `<button class="btn btn-danger btn-sm" data-status="archived"${ro ? ' disabled' : ''}>${t('Archive course')}</button>` : `<button class="btn btn-ghost btn-sm" data-status="draft"${ro ? ' disabled' : ''}>${t('Restore as draft')}</button>`}
    <button class="btn btn-danger btn-sm" id="c-del" style="margin-left:6px"${ro ? ' disabled' : ''}>${ic('trash')}${t('Delete')}</button></aside></div>`;
  return h;
}, { after: () => {
  const { c, modules } = ED;
  const reload = () => go(location.hash);
  const all = modules.flatMap((m) => m.lessons);
  $('#c-set')?.addEventListener('click', () => courseDlg(c));
  $('#c-asg')?.addEventListener('click', () => assignDlg(c.id));
  $$('[data-status]').forEach((b) => (b.onclick = async () => {
    const s = b.dataset.status;
    if (s === 'archived' && !(await confirmDlg(t('Archive course'), t('Employees will no longer see it. History and certificates are kept.'), t('Archive')))) return;
    try { await q(sb.from('ac_courses').update({ status: s, updated_at: new Date().toISOString() }).eq('id', c.id)); toast(s === 'published' ? t('Course published') : t('Saved')); reload(); } catch (x) { fail(x); }
  }));
  $('#c-del')?.addEventListener('click', async () => {
    if (!(await confirmDlg(t('Delete course'), t('This deletes the course, its lessons, assignments and progress. Issued certificates are kept. To keep history, archive it instead.'), t('Delete')))) return;
    try { await q(sb.from('ac_courses').delete().eq('id', c.id)); go('#/courses'); } catch (x) { fail(x); }
  });
  $('#add-mod')?.addEventListener('submit', async (e) => { e.preventDefault();
    try { await q(sb.from('ac_modules').insert({ org_id: S.m.org_id, course_id: c.id, title: e.target.title.value.trim(), position: modules.length + 1 })); reload(); } catch (x) { fail(x); } });
  $$('[data-addl]').forEach((f) => f.addEventListener('submit', async (e) => { e.preventDefault();
    const m = modules.find((x) => x.id === f.dataset.addl);
    try { const n = await q(sb.from('ac_lessons').insert({ org_id: S.m.org_id, module_id: m.id, title: f.title.value.trim(), kind: f.kind.value, position: m.lessons.length + 1 }).select('*').single());
      lessonDlg(n, c); } catch (x) { fail(x); } }));
  const swap = async (table, list, idx, dir) => {
    const a = list[idx], b = list[idx + dir]; if (!b) return;
    try { await Promise.all(list.map((x, i) => { let p = i + 1; if (i === idx) p = idx + dir + 1; else if (i === idx + dir) p = idx + 1;
      return x.position === p ? null : q(sb.from(table).update({ position: p }).eq('id', x.id)); }).filter(Boolean)); reload(); } catch (x) { fail(x); }
  };
  $$('[data-mup],[data-mdown]').forEach((b) => (b.onclick = () => { const id2 = b.dataset.mup || b.dataset.mdown; swap('ac_modules', modules, modules.findIndex((m) => m.id === id2), b.dataset.mup ? -1 : 1); }));
  $$('[data-lup],[data-ldown]').forEach((b) => (b.onclick = () => { const id2 = b.dataset.lup || b.dataset.ldown; const m = modules.find((x) => x.lessons.some((l) => l.id === id2));
    swap('ac_lessons', m.lessons, m.lessons.findIndex((l) => l.id === id2), b.dataset.lup ? -1 : 1); }));
  $$('[data-medit]').forEach((b) => (b.onclick = () => { const m = modules.find((x) => x.id === b.dataset.medit);
    dialog({ title: t('Rename module'), submit: t('Save'), body: `<label class="f"><span>${t('Title')}</span><input class="in" name="title" value="${esc(m.title)}" required></label>`,
      onSubmit: async (f) => { await q(sb.from('ac_modules').update({ title: f.title.value.trim() }).eq('id', m.id)); reload(); } }); }));
  $$('[data-mdel]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmDlg(t('Delete module'), t('Its lessons and the progress on them are deleted.'), t('Delete')))) return;
    try { await q(sb.from('ac_modules').delete().eq('id', b.dataset.mdel)); reload(); } catch (x) { fail(x); } }));
  $$('[data-ledit]').forEach((b) => (b.onclick = () => lessonDlg(all.find((l) => l.id === b.dataset.ledit), c)));
} });

/* ---------- Editor de lección ---------- */
async function lessonDlg(l, course) {
  const K = KIND();
  let questions = [];
  if (l.kind === 'quiz') {
    const qs = await q(sb.from('ac_questions').select('*').eq('lesson_id', l.id).order('position'));
    const keys = qs.length ? await q(sb.from('ac_answer_keys').select('*').in('question_id', qs.map((x) => x.id))) : [];
    questions = qs.map((x) => ({ id: x.id, prompt: x.prompt, options: x.options, correct: keys.find((k) => k.question_id === x.id)?.correct ?? 0 }));
  }
  let body = `<div class="row3"><label class="f" style="grid-column:span 2"><span>${t('Title')}</span><input class="in" name="title" value="${esc(l.title)}" required maxlength="140"></label>
    <label class="f"><span>${t('Type')}</span><input class="in" value="${esc(K[l.kind])}" readonly></label></div>
    <label class="chk"><input type="checkbox" name="is_required"${l.is_required ? ' checked' : ''}>${t('Required to complete the course')}</label>`;
  if (l.kind === 'video') body += `<label class="f" style="margin-top:10px"><span>${t('Video link')}</span><input class="in" name="video_url" value="${esc(l.video_url || '')}" placeholder="https://www.youtube.com/watch?v=…"><small>${t('YouTube, Vimeo, Loom or a direct .mp4 link. Or upload a video file below.')}</small></label>
    ${fileField(l, 'video/*', t('Upload video file'))}
    <label class="f"><span>${t('Notes for the employee (optional)')}</span><textarea class="in" name="body" style="min-height:90px">${esc(l.body || '')}</textarea></label>`;
  if (l.kind === 'document') body += `<div style="margin-top:10px">${fileField(l, '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg', t('Upload document (PDF recommended)'))}</div>
    <label class="f"><span>${t('Instructions (optional)')}</span><textarea class="in" name="body" style="min-height:90px">${esc(l.body || '')}</textarea></label>`;
  if (l.kind === 'text') body += `<label class="f" style="margin-top:10px"><span>${t('Content')}</span><textarea class="in" name="body" style="min-height:260px" placeholder="${t('# Heading\nWrite paragraphs separated by a blank line.\n- Use dashes for lists')}">${esc(l.body || '')}</textarea><small>${t('Use # for headings and - for lists.')}</small></label>`;
  if (l.kind === 'quiz') body += `<p class="muted" style="margin:10px 0">${t('Passing score: {p}% · Attempts: {a}. Correct answers are stored privately and never sent to employees.', { p: course.passing_score, a: course.max_attempts ?? t('Unlimited') })}</p>
    <label class="f"><span>${t('Instructions (optional)')}</span><textarea class="in" name="body" style="min-height:70px">${esc(l.body || '')}</textarea></label>
    <div id="qs"></div><button type="button" class="btn btn-ghost btn-sm" id="q-add">${ic('plus')}${t('Add question')}</button>`;
  body += `<hr style="border:0;border-top:1px solid var(--border);margin:16px 0"><button type="button" class="btn btn-danger btn-sm" id="l-del">${ic('trash')}${t('Delete lesson')}</button>`;

  const renderQs = (dl) => {
    const box = dl.querySelector('#qs'); if (!box) return;
    box.innerHTML = questions.map((x, i) => `<div class="qedit" data-i="${i}"><div style="display:flex;gap:8px;align-items:center"><b style="color:var(--navy)">${i + 1}.</b>
      <input class="in" data-p value="${esc(x.prompt)}" placeholder="${t('Question')}" aria-label="${t('Question')} ${i + 1}"><button type="button" class="icon-btn" data-qdel="${i}" aria-label="${t('Delete question')}">${ic('trash')}</button></div>
      ${x.options.map((o, j) => `<div class="opt-row"><input type="radio" name="c${i}" value="${j}"${x.correct === j ? ' checked' : ''} aria-label="${t('Correct answer')}" title="${t('Correct answer')}">
        <input class="in" data-o="${j}" value="${esc(o)}" placeholder="${t('Option')} ${j + 1}" style="min-height:38px;padding:6px 10px">${x.options.length > 2 ? `<button type="button" class="icon-btn" data-odel="${j}" aria-label="${t('Delete option')}">${ic('x')}</button>` : ''}</div>`).join('')}
      ${x.options.length < 6 ? `<button type="button" class="linkbtn" data-oadd style="margin-top:6px">+ ${t('Add option')}</button>` : ''}
      <small class="muted" style="display:block;margin-top:4px">${t('Mark the correct answer with the circle.')}</small></div>`).join('') || `<p class="muted">${t('No questions yet.')}</p>`;
  };
  const sync = (dl) => $$('.qedit', dl).forEach((el) => { const x = questions[+el.dataset.i];
    x.prompt = el.querySelector('[data-p]').value; x.options = $$('[data-o]', el).map((i) => i.value);
    const r = el.querySelector('input[type=radio]:checked'); x.correct = r ? +r.value : 0; });

  dialog({ title: t('Edit lesson'), submit: t('Save lesson'), wide: true, body,
    onOpen: (dl) => {
      renderQs(dl);
      dl.querySelector('#q-add')?.addEventListener('click', () => { sync(dl); questions.push({ prompt: '', options: ['', ''], correct: 0 }); renderQs(dl); $$('.qedit [data-p]', dl).pop()?.focus(); });
      dl.querySelector('#qs')?.addEventListener('click', (e) => {
        const qe = e.target.closest('.qedit'); if (!qe) return; const i = +qe.dataset.i;
        if (e.target.closest('[data-qdel]')) { sync(dl); questions.splice(i, 1); renderQs(dl); }
        else if (e.target.closest('[data-oadd]')) { sync(dl); questions[i].options.push(''); renderQs(dl); }
        else if (e.target.closest('[data-odel]')) { sync(dl); const j = +e.target.closest('[data-odel]').dataset.odel; questions[i].options.splice(j, 1); if (questions[i].correct >= questions[i].options.length) questions[i].correct = 0; renderQs(dl); }
      });
      dl.querySelector('#l-del').onclick = async () => {
        if (!(await confirmDlg(t('Delete lesson'), t('The lesson and the progress on it are deleted.'), t('Delete')))) return;
        try { await q(sb.from('ac_lessons').delete().eq('id', l.id)); if (l.file_path) sb.storage.from('academy').remove([l.file_path]); dl.close(); go(location.hash); } catch (x) { fail(x); }
      };
      const fi = dl.querySelector('input[type=file]');
      fi?.addEventListener('change', () => { const f = fi.files[0]; const lab = dl.querySelector('#file-cur');
        if (f && f.size > 50 * 1048576) { fi.value = ''; toast(t('The file is larger than 50 MB.'), true); return; }
        if (f && lab) lab.textContent = t('Selected: {f}', { f: f.name }); });
      dl.querySelector('#file-rm')?.addEventListener('click', (e) => { e.target.closest('.f').dataset.remove = '1'; dl.querySelector('#file-cur').textContent = t('The file will be removed when you save.'); });
    },
    onSubmit: async (f, dl) => {
      const fd = new FormData(f);
      const row = { title: fd.get('title').trim(), is_required: !!fd.get('is_required') };
      if (fd.has('body')) row.body = fd.get('body').trim() || null;
      if (fd.has('video_url')) row.video_url = fd.get('video_url').trim() || null;
      const fi = f.querySelector('input[type=file]');
      if (fi?.files[0]) {
        const sub = dl.querySelector('[type=submit]'); sub.textContent = t('Uploading…');
        const up = await upload(fi.files[0], 'courses/' + course.id);
        if (l.file_path) sb.storage.from('academy').remove([l.file_path]);
        row.file_path = up.path; row.file_name = up.name;
      } else if (fi?.closest('.f').dataset.remove) {
        if (l.file_path) sb.storage.from('academy').remove([l.file_path]);
        row.file_path = null; row.file_name = null;
      }
      if (l.kind === 'quiz') {
        sync(dl);
        for (const [i, x] of questions.entries()) {
          x.prompt = x.prompt.trim(); x.options = x.options.map((o) => o.trim());
          if (!x.prompt) throw new Error(t('Question {n} has no text.', { n: i + 1 }));
          if (x.options.filter(Boolean).length < 2 || x.options.some((o) => !o)) throw new Error(t('Question {n}: fill in every option (at least 2).', { n: i + 1 }));
        }
      }
      await q(sb.from('ac_lessons').update(row).eq('id', l.id));
      if (l.kind === 'quiz') await saveQuestions(l, questions);
      await q(sb.from('ac_courses').update({ updated_at: new Date().toISOString() }).eq('id', course.id));
      toast(t('Lesson saved')); go(location.hash);
    } });
}
function fileField(l, accept, label) {
  return `<div class="f"><span>${label}</span><input class="in" type="file" name="file" accept="${accept}" style="padding:8px">
    <small id="file-cur">${l.file_name ? t('Current file: {f}', { f: esc(l.file_name) }) + ` · <button type="button" class="linkbtn" id="file-rm">${t('Remove')}</button>` : t('Maximum 50 MB.')}</small></div>`;
}
async function saveQuestions(l, questions) {
  const old = await q(sb.from('ac_questions').select('id').eq('lesson_id', l.id));
  const keep = questions.filter((x) => x.id).map((x) => x.id);
  const gone = old.map((x) => x.id).filter((id) => !keep.includes(id));
  if (gone.length) await q(sb.from('ac_questions').delete().in('id', gone));
  for (const [i, x] of questions.entries()) {
    const row = { prompt: x.prompt, options: x.options, position: i + 1 };
    if (x.id) await q(sb.from('ac_questions').update(row).eq('id', x.id));
    else x.id = (await q(sb.from('ac_questions').insert({ ...row, org_id: S.m.org_id, lesson_id: l.id }).select('id').single())).id;
    await q(sb.from('ac_answer_keys').upsert({ question_id: x.id, org_id: S.m.org_id, correct: x.correct }));
  }
}

export { embedOf, signed };
