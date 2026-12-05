/* Acceso: entrar, registrar empresa, recuperar contraseña, invitaciones, verificación pública */
import { sb, S, t, esc, ic, on, go, $, FN, errMsg, loadContext, langSwitch, fmtDate, appUrl, resetShell, q } from './core.js';

const INDUSTRIES = ['Restaurants & hospitality', 'Construction', 'Healthcare', 'Retail', 'Real estate', 'Professional services',
  'Cleaning & maintenance', 'Transportation & logistics', 'Manufacturing', 'Beauty & wellness', 'Education', 'Technology', 'Other'];

function frame(inner) {
  resetShell();
  return `<div class="auth"><section class="auth-side">
    <div class="brand"><img src="../assets/img/moya-mark-sm.png" alt="">M.O.Y.A. Academy</div>
    <div><h1>${t('Train your team. Measure what they learn. Grow your people.')}</h1>
      <p>${t('Your company’s own academy: courses, assessments, certifications and career paths for every employee.')}</p>
      <ul><li>${ic('book')}${t('Build courses with video, documents and quizzes')}</li><li>${ic('cert')}${t('Automatic certificates when requirements are met')}</li>
      <li>${ic('career')}${t('Career Blueprint: what each person needs for the next level')}</li><li>${ic('shield')}${t('Your data is private to your company')}</li></ul></div>
    <div style="display:grid;gap:12px">${langSwitch()}<small>Moya &amp; Co., LLC · <a href="../" style="color:inherit">moyacompany.com/academy</a></small></div>
  </section><section class="auth-main"><div class="auth-card">${inner}</div></section></div>`;
}
async function afterLogin() {
  await loadContext();
  const next = sessionStorage.getItem('moya-academy-after'); sessionStorage.removeItem('moya-academy-after');
  go(next && !/login|signup/.test(next) ? next : '#/');
}
function bindForm(id, fn) {
  const f = $(id); if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = f.querySelector('.err'), btn = f.querySelector('[type=submit]');
    err.hidden = true; btn.disabled = true;
    try { await fn(new FormData(f), f); }
    catch (ex) { err.textContent = errMsg(ex); err.hidden = false; }
    finally { btn.disabled = false; }
  });
}
async function callFn(body) {
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: window.MOYA_SUPABASE.anonKey }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Error'); e.code = j.code; e.email = j.email; throw e; }
  return j;
}

/* ---------- Entrar ---------- */
on('/login', async () => {
  if (S.user) { go('#/'); return; }
  return frame(`<h2>${t('Sign in')}</h2><p>${t('Welcome back to your academy.')}</p>
    <form id="f-login" novalidate><div class="err" hidden></div>
      <label class="f"><span>${t('Email')}</span><input class="in" name="email" type="email" autocomplete="email" required></label>
      <label class="f"><span>${t('Password')}</span><input class="in" name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn btn-primary btn-block" type="submit">${t('Sign in')}</button></form>
    <div class="auth-links"><a href="#/forgot">${t('Forgot your password?')}</a><a href="#/signup">${t('Create your company academy')}</a></div>
    <p class="muted" style="margin-top:22px">${t('Employees: use the invitation link your company sent you.')} · <a href="#/verify">${t('Verify a certificate')}</a></p>`);
}, { public: true, after: () => bindForm('#f-login', async (fd) => {
  await q(sb.auth.signInWithPassword({ email: String(fd.get('email')).trim(), password: fd.get('password') }));
  await afterLogin();
}) });

/* ---------- Registrar empresa ---------- */
on('/signup', async () => frame(`<h2>${t('Create your company academy')}</h2><p>${t('14-day free trial. No credit card required.')}</p>
  <form id="f-signup" novalidate><div class="err" hidden></div>
    <label class="f"><span>${t('Company name')}</span><input class="in" name="company" required maxlength="120" autocomplete="organization"></label>
    <label class="f"><span>${t('Industry')}</span><select class="in" name="industry">${INDUSTRIES.map((i) => `<option value="${esc(i)}">${esc(t(i))}</option>`).join('')}</select></label>
    <label class="f"><span>${t('Your full name')}</span><input class="in" name="full_name" required maxlength="120" autocomplete="name"></label>
    <label class="f"><span>${t('Work email')}</span><input class="in" name="email" type="email" required autocomplete="email"></label>
    <label class="f"><span>${t('Password')}</span><input class="in" name="password" type="password" minlength="8" required autocomplete="new-password"><small>${t('At least 8 characters.')}</small></label>
    <button class="btn btn-primary btn-block" type="submit">${t('Create my academy')}</button>
    <p class="muted" style="margin-top:12px">${t('By creating an account you agree that your company owns its data and can export it at any time.')}</p></form>
  <div class="auth-links"><a href="#/login">${t('I already have an account')}</a></div>`),
{ public: true, after: () => bindForm('#f-signup', async (fd) => {
  const body = Object.fromEntries(fd); body.action = 'signup';
  try { await callFn(body); }
  catch (e) { if (e.code === 'EXISTS') throw new Error(t('An account with this email already exists. Sign in instead.')); throw new Error(t(e.message)); }
  await q(sb.auth.signInWithPassword({ email: String(body.email).trim().toLowerCase(), password: body.password }));
  sessionStorage.setItem('moya-academy-after', '#/');
  await afterLogin();
}) });

/* ---------- Recuperar contraseña ---------- */
on('/forgot', async () => frame(`<h2>${t('Reset your password')}</h2><p>${t('We will email you a link to choose a new password.')}</p>
  <form id="f-forgot" novalidate><div class="err" hidden></div><div class="ok-box" hidden></div>
    <label class="f"><span>${t('Email')}</span><input class="in" name="email" type="email" required autocomplete="email"></label>
    <button class="btn btn-primary btn-block" type="submit">${t('Send link')}</button></form>
  <div class="auth-links"><a href="#/login">${t('Back to sign in')}</a></div>`),
{ public: true, after: () => bindForm('#f-forgot', async (fd, f) => {
  await q(sb.auth.resetPasswordForEmail(String(fd.get('email')).trim(), { redirectTo: appUrl() }));
  const ok = f.querySelector('.ok-box'); ok.textContent = t('If the email has an account, the link is on its way. Check your inbox and spam folder.'); ok.hidden = false;
}) });

on('/reset', async () => {
  if (!S.user) { go('#/forgot'); return; }
  return frame(`<h2>${t('Choose a new password')}</h2><p>${esc(S.user.email)}</p>
  <form id="f-reset" novalidate><div class="err" hidden></div>
    <label class="f"><span>${t('New password')}</span><input class="in" name="password" type="password" minlength="8" required autocomplete="new-password"><small>${t('At least 8 characters.')}</small></label>
    <button class="btn btn-primary btn-block" type="submit">${t('Save password')}</button></form>`);
}, { public: true, after: () => bindForm('#f-reset', async (fd) => {
  const p = String(fd.get('password'));
  if (p.length < 8) throw new Error(t('At least 8 characters.'));
  await q(sb.auth.updateUser({ password: p }));
  await afterLogin();
}) });

/* ---------- Invitación ---------- */
on('/invite/:token', async (token) => {
  const info = await q(sb.rpc('ac_invitation_info', { p_token: token }));
  if (!info || !info.valid) return frame(`<h2>${t('Invitation not valid')}</h2><p>${t('This invitation is no longer valid. Ask your administrator for a new one.')}</p><a class="btn btn-ghost" href="#/login">${t('Sign in')}</a>`);
  const hi = `<h2>${t('Join {c}', { c: esc(info.org_name) })}</h2><p>${t('You were invited to the company academy as {e}.', { e: `<b>${esc(info.email)}</b>` })}</p>`;
  if (S.user && S.user.email.toLowerCase() === info.email) {
    return frame(hi + `<form id="f-join" novalidate><div class="err" hidden></div><button class="btn btn-primary btn-block" type="submit">${t('Accept invitation')}</button></form>`);
  }
  if (info.has_account) {
    return frame(hi + `<p class="muted" style="margin:-10px 0 16px">${t('You already have an account. Sign in to accept.')}</p>
      <form id="f-join-login" novalidate><div class="err" hidden></div>
      <label class="f"><span>${t('Email')}</span><input class="in" name="email" type="email" value="${esc(info.email)}" readonly></label>
      <label class="f"><span>${t('Password')}</span><input class="in" name="password" type="password" required autocomplete="current-password"></label>
      <button class="btn btn-primary btn-block" type="submit">${t('Sign in and accept')}</button></form>
      <div class="auth-links"><a href="#/forgot">${t('Forgot your password?')}</a></div>`);
  }
  return frame(hi + `<form id="f-accept" novalidate><div class="err" hidden></div>
    <label class="f"><span>${t('Your full name')}</span><input class="in" name="full_name" value="${esc(info.full_name)}" required autocomplete="name"></label>
    <label class="f"><span>${t('Create a password')}</span><input class="in" name="password" type="password" minlength="8" required autocomplete="new-password"><small>${t('At least 8 characters.')}</small></label>
    <button class="btn btn-primary btn-block" type="submit">${t('Join the academy')}</button></form>`);
}, { public: true, after: (token) => {
  bindForm('#f-join', async () => { await q(sb.rpc('ac_accept_invite', { p_token: token })); await afterLogin(); });
  bindForm('#f-join-login', async (fd) => {
    await q(sb.auth.signInWithPassword({ email: String(fd.get('email')), password: fd.get('password') }));
    await q(sb.rpc('ac_accept_invite', { p_token: token }));
    await afterLogin();
  });
  bindForm('#f-accept', async (fd) => {
    const r = await callFn({ action: 'accept', token, password: fd.get('password'), full_name: fd.get('full_name') }).catch((e) => { throw new Error(t(e.message)); });
    await q(sb.auth.signInWithPassword({ email: r.email, password: fd.get('password') }));
    sessionStorage.setItem('moya-academy-after', '#/');
    await afterLogin();
  });
} });

/* ---------- Verificación pública de certificados ---------- */
on('/verify', async () => verifyView(''), { public: true, after: bindVerify });
on('/verify/:num', async (n) => verifyView(n), { public: true, after: bindVerify });
async function verifyView(num) {
  let res = '';
  if (num) {
    const r = await q(sb.rpc('ac_verify_certificate', { p_number: num }));
    res = !r ? `<div class="err">${t('No certificate found with that number.')}</div>`
      : `<div class="${r.valid ? 'ok-box' : 'err'}"><b>${r.valid ? t('Valid certificate') : t('Certificate expired or revoked')}</b><br>
        ${esc(r.holder)} · ${esc(r.title)}<br>${esc(r.company)} · ${t('Issued')} ${fmtDate(r.issued_at)}${r.expires_at ? ' · ' + t('Expires') + ' ' + fmtDate(r.expires_at) : ''}</div>`;
  }
  return frame(`<h2>${t('Verify a certificate')}</h2><p>${t('Enter the number printed on the certificate.')}</p>${res}
    <form id="f-verify" novalidate><div class="err" hidden></div>
    <label class="f"><span>${t('Certificate number')}</span><input class="in mono" name="num" value="${esc(num)}" placeholder="MOYA-XXXX-XXXXXXXX" required></label>
    <button class="btn btn-primary btn-block" type="submit">${t('Verify')}</button></form>
    <div class="auth-links"><a href="#/login">${t('Sign in')}</a></div>`);
}
function bindVerify() { bindForm('#f-verify', async (fd) => go('#/verify/' + encodeURIComponent(String(fd.get('num')).trim()))); }
