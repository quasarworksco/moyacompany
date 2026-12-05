/* Carga de datos y cálculos de progreso (todo filtrado por RLS en la base) */
import { sb, S, q, today, parseDay } from './core.js';

/* Datos de la empresa para las pantallas de administración */
export async function orgData(parts = ['depts', 'positions', 'employees', 'courses', 'enrollments']) {
  const o = S.m.org_id, d = {};
  const jobs = {
    depts: () => sb.from('ac_departments').select('*').eq('org_id', o).order('name'),
    positions: () => sb.from('ac_positions').select('*').eq('org_id', o).order('level').order('title'),
    employees: () => sb.from('ac_employees').select('*').eq('org_id', o).order('full_name'),
    courses: () => sb.from('ac_courses').select('*').eq('org_id', o).order('created_at', { ascending: false }),
    enrollments: () => sb.from('ac_enrollments').select('*').eq('org_id', o),
    certs: () => sb.from('ac_certificates').select('*').eq('org_id', o).order('issued_at', { ascending: false }),
    lessons: () => sb.from('ac_lessons').select('id, module_id, kind, is_required, title').eq('org_id', o),
    modules: () => sb.from('ac_modules').select('id, course_id, title, position').eq('org_id', o),
    progress: () => sb.from('ac_lesson_progress').select('*').eq('org_id', o),
    paths: () => sb.from('ac_career_paths').select('*').eq('org_id', o).order('name'),
    levels: () => sb.from('ac_career_levels').select('*').eq('org_id', o).order('rank'),
    reqs: () => sb.from('ac_career_reqs').select('*').eq('org_id', o),
    programs: () => sb.from('ac_position_programs').select('*').eq('org_id', o),
    attempts: () => sb.from('ac_attempts').select('*').eq('org_id', o).order('created_at', { ascending: false })
  };
  const res = await Promise.all(parts.map((p) => q(jobs[p]())));
  parts.forEach((p, i) => (d[p] = res[i] || []));
  d.by = (list, key = 'id') => Object.fromEntries((d[list] || []).map((x) => [x[key], x]));
  return d;
}

/* Lecciones obligatorias por curso (para calcular avance) */
export function requiredByCourse(modules, lessons) {
  const modCourse = Object.fromEntries(modules.map((m) => [m.id, m.course_id]));
  const out = {};
  for (const l of lessons) if (l.is_required) (out[modCourse[l.module_id]] ||= []).push(l);
  return out;
}
/* Avance de una inscripción = lecciones obligatorias cumplidas (contenido visto; evaluación aprobada) */
export function enrollmentPct(enr, required, progressByEnr) {
  if (enr.status === 'completed') return 100;
  const req = required[enr.course_id] || [];
  if (!req.length) return 0;
  const pr = progressByEnr[enr.id] || {};
  const done = req.filter((l) => (l.kind === 'quiz' ? pr[l.id] === 'passed' : !!pr[l.id])).length;
  return Math.round((done / req.length) * 100);
}
export function progressIndex(progress) {
  const out = {};
  for (const p of progress) (out[p.enrollment_id] ||= {})[p.lesson_id] = p.state;
  return out;
}
export const isOverdue = (e) => e.status !== 'completed' && e.due_date && parseDay(e.due_date) < today();
export const certValid = (c) => !c.revoked_at && (!c.expires_at || new Date(c.expires_at) > new Date());

/* Árbol completo de un curso */
export async function courseTree(courseId) {
  const course = await q(sb.from('ac_courses').select('*').eq('id', courseId).single());
  const modules = await q(sb.from('ac_modules').select('*').eq('course_id', courseId).order('position').order('title'));
  const ids = modules.map((m) => m.id);
  const lessons = ids.length ? await q(sb.from('ac_lessons').select('*').in('module_id', ids).order('position')) : [];
  for (const m of modules) m.lessons = lessons.filter((l) => l.module_id === m.id);
  return { course, modules, lessons: modules.flatMap((m) => m.lessons) };
}

/* Carrera: requisitos cumplidos por un empleado (con sus inscripciones y certificados) */
export function reqMet(r, enrollments, certs, empId) {
  if (r.kind === 'course') return enrollments.some((e) => e.employee_id === empId && e.course_id === r.course_id && e.status === 'completed');
  return certs.some((c) => c.employee_id === empId && c.course_id === r.course_id && certValid(c));
}
/* Ubica al empleado en una ruta: nivel actual (por su puesto) y siguiente */
export function careerSpot(emp, paths, levels, reqs, enrollments, certs) {
  for (const p of paths) {
    const lv = levels.filter((l) => l.path_id === p.id).sort((a, b) => a.rank - b.rank);
    const i = lv.findIndex((l) => l.position_id && l.position_id === emp.position_id);
    if (i === -1) continue;
    const next = lv[i + 1] || null;
    let progress = null, nextReqs = [];
    if (next) {
      nextReqs = reqs.filter((r) => r.level_id === next.id);
      const met = nextReqs.filter((r) => reqMet(r, enrollments, certs, emp.id)).length;
      progress = nextReqs.length ? Math.round((met / nextReqs.length) * 100) : 0;
    }
    return { path: p, levels: lv, index: i, current: lv[i], next, progress, nextReqs };
  }
  return null;
}

/* Archivos privados: URL firmada de corta duración */
export async function signed(path, secs = 3600) {
  const { data, error } = await sb.storage.from('academy').createSignedUrl(path, secs);
  if (error) throw error;
  return data.signedUrl;
}
export async function upload(file, folder) {
  const safe = file.name.normalize('NFD').replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `${S.m.org_id}/${folder}/${Date.now()}_${safe}`;
  const { error } = await sb.storage.from('academy').upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return { path, name: file.name };
}

/* Video: YouTube / Vimeo / archivo directo */
export function embedOf(url) {
  if (!url) return null;
  let m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if (m) return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` };
  m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return { type: 'iframe', src: `https://player.vimeo.com/video/${m[1]}` };
  m = url.match(/loom\.com\/share\/(\w+)/);
  if (m) return { type: 'iframe', src: `https://www.loom.com/embed/${m[1]}` };
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return { type: 'video', src: url };
  return { type: 'link', src: url };
}

/* Texto de lección: párrafos, títulos (#) y listas (-) — siempre escapado */
export function prose(text, esc) {
  const lines = String(text || '').split(/\r?\n/);
  let html = '', list = false, para = [];
  const flush = () => { if (para.length) { html += `<p>${para.join('<br>')}</p>`; para = []; } };
  for (const raw of lines) {
    const l = raw.trim();
    if (/^[-*•]\s+/.test(l)) { flush(); if (!list) { html += '<ul>'; list = true; } html += `<li>${esc(l.replace(/^[-*•]\s+/, ''))}</li>`; continue; }
    if (list) { html += '</ul>'; list = false; }
    if (!l) { flush(); continue; }
    if (/^#+\s+/.test(l)) { flush(); html += `<h3>${esc(l.replace(/^#+\s+/, ''))}</h3>`; continue; }
    para.push(esc(l));
  }
  flush(); if (list) html += '</ul>';
  return html;
}
