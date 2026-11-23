// 구성원 로그인 계정 생성 — 관리자(super)만 호출 가능. 계정 생성 후 user_accounts 연결, 실패 시 계정 롤백.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    const { data: caller } = await admin.auth.getUser(token);
    if (!caller?.user) return json({ error: '로그인이 필요합니다' }, 401);
    const { data: me } = await admin.from('user_accounts').select('role').eq('auth_uid', caller.user.id).maybeSingle();
    if (me?.role !== 'super') return json({ error: '관리자만 계정을 만들 수 있습니다' }, 403);

    const { name, email } = await req.json();
    if (!name || !email) return json({ error: '이름과 이메일을 입력하세요' }, 400);
    if (!/^[^@\s]+@cirs-group\.com$/i.test(email)) return json({ error: '@cirs-group.com 이메일만 사용할 수 있습니다' }, 400);

    const { data: created, error: cErr } = await admin.auth.admin.createUser({
      email, password: 'cirs2026!', email_confirm: true,
    });
    if (cErr || !created?.user) return json({ error: '계정 생성 실패: ' + (cErr?.message || '알 수 없음') }, 400);

    const { error: uErr } = await admin.from('user_accounts').insert({
      auth_uid: created.user.id, name, role: 'member', pw_changed: false,
    });
    if (uErr) {
      await admin.auth.admin.deleteUser(created.user.id);   // 연결 실패 시 계정 롤백
      return json({ error: '계정 연결 실패: ' + uErr.message }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
