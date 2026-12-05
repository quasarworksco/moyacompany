// M.O.Y.A. Academy — registro de empresas y aceptación de invitaciones.
// Crea la cuenta ya confirmada (sin depender del correo de confirmación) y deja
// a la persona lista para entrar. Todo lo demás lo hace la app directo contra la
// base, protegida por RLS.
//
// POST JSON { action, ... }
//   signup  { company, industry, full_name, email, password }  → crea cuenta + empresa (prueba gratis)
//   accept  { token, password, full_name? }                    → crea cuenta del empleado invitado y lo activa
import { createClient } from 'npm:@supabase/supabase-js@2.49.8';

const ORIGENES = ['https://moyacompany.com', 'https://www.moyacompany.com'];
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false }
});

function cors(req: Request) {
  const origin = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(origin) ? origin : ORIGENES[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  };
}
const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v: unknown, max = 120) => String(v ?? '').trim().slice(0, max);

async function userByEmail(email: string) {
  // Busca en páginas (la cuenta de Moya tiene pocos usuarios)
  for (let page = 1; page < 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => (x.email || '').toLowerCase() === email);
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'POST only' });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, 400, { error: 'Invalid JSON' }); }

  try {
    if (b.action === 'signup') {
      const company = clean(b.company), name = clean(b.full_name), industry = clean(b.industry, 60);
      const email = clean(b.email, 200).toLowerCase(), password = String(b.password ?? '');
      if (!company || !name) return json(req, 400, { error: 'Company and your name are required.', code: 'MISSING' });
      if (!EMAIL.test(email)) return json(req, 400, { error: 'Enter a valid email.', code: 'EMAIL' });
      if (password.length < 8) return json(req, 400, { error: 'Password must be at least 8 characters.', code: 'PASSWORD' });
      if (await userByEmail(email)) {
        return json(req, 409, { error: 'An account with this email already exists. Sign in instead.', code: 'EXISTS' });
      }
      const { data, error } = await db.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name: name, source: 'academy' }
      });
      if (error || !data.user) return json(req, 400, { error: error?.message || 'Could not create the account.' });
      const { data: org, error: e2 } = await db.rpc('ac_bootstrap_org', {
        p_user: data.user.id, p_email: email, p_name: name, p_company: company, p_industry: industry || null
      });
      if (e2) {
        await db.auth.admin.deleteUser(data.user.id);
        return json(req, 400, { error: e2.message });
      }
      return json(req, 200, { ok: true, org_id: org });
    }

    if (b.action === 'accept') {
      const token = clean(b.token, 64), password = String(b.password ?? '');
      if (password.length < 8) return json(req, 400, { error: 'Password must be at least 8 characters.', code: 'PASSWORD' });
      const { data: inv } = await db.from('ac_invitations')
        .select('token, email, accepted_at, expires_at, employee_id').eq('token', token).maybeSingle();
      if (!inv || inv.accepted_at || new Date(inv.expires_at) < new Date()) {
        return json(req, 400, { error: 'This invitation is no longer valid. Ask your administrator for a new one.', code: 'INVALID' });
      }
      if (await userByEmail(inv.email)) {
        return json(req, 409, { error: 'You already have an account. Sign in to accept the invitation.', code: 'EXISTS', email: inv.email });
      }
      const name = clean(b.full_name);
      if (name) await db.from('ac_employees').update({ full_name: name }).eq('id', inv.employee_id);
      const { data, error } = await db.auth.admin.createUser({
        email: inv.email, password, email_confirm: true, user_metadata: { full_name: name, source: 'academy' }
      });
      if (error || !data.user) return json(req, 400, { error: error?.message || 'Could not create the account.' });
      const { error: e2 } = await db.rpc('ac_accept_invite_for', { p_token: token, p_user: data.user.id });
      if (e2) {
        await db.auth.admin.deleteUser(data.user.id);
        return json(req, 400, { error: e2.message });
      }
      return json(req, 200, { ok: true, email: inv.email });
    }

    return json(req, 400, { error: 'Unknown action' });
  } catch (e) {
    return json(req, 500, { error: (e as Error).message || 'Server error' });
  }
});
