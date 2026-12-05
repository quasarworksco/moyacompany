/* M.O.Y.A. Academy — arranque */
import { sb, S, t, on, go, route, loadContext, empty, head, ic, esc } from './core.js';
import './auth.js';
import { dashboard } from './admin.js';
import './builder.js';
import './learn.js';
import { platformHome, bindHome } from './platform.js';

on('/', async () => {
  if (S.m) return dashboard();
  if (S.ctx?.platform) return platformHome();
  return head(t('Welcome')) + `<div class="panel">${empty(t('Your account is not linked to any company yet'),
    t('If your company invited you, open the invitation link you received. If you want an academy for your company, create one.'),
    `<a class="btn btn-primary btn-sm" href="#/signup">${t('Create your company academy')}</a>`)}</div>`;
}, { after: () => { if (!S.m && S.ctx?.platform) bindHome(); } });

on('__404__', async () => head(t('Page not found')) + `<div class="panel">${empty(t('This page does not exist'), '', `<a class="btn btn-primary btn-sm" href="#/">${ic('home')}${t('Go to start')}</a>`)}</div>`, { notFound: true });

sb.auth.onAuthStateChange((ev) => {
  if (ev === 'PASSWORD_RECOVERY') setTimeout(async () => { await loadContext(); go('#/reset'); }, 0);
  if (ev === 'SIGNED_OUT') { S.user = null; S.ctx = null; S.m = null; }
});

(async () => {
  try { await loadContext(); } catch (e) { console.error(e); }
  if (/type=recovery/.test(location.hash)) return; // Supabase procesa el enlace y dispara PASSWORD_RECOVERY
  if (/access_token/.test(location.hash)) { history.replaceState(null, '', location.pathname + '#/'); }
  route();
})();
