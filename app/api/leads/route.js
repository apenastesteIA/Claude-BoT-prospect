import { db, fail } from '../../../lib/db.js';
export const dynamic = 'force-dynamic';
export async function GET(req) {
  const id = new URL(req.url).searchParams.get('search_id');
  let q = db.from('businesses').select('*').order('score', { ascending: false, nullsFirst: false }).limit(1000);
  if (id) q = q.eq('search_id', id);
  const { data, error } = await q;
  return error ? fail(error) : Response.json({ leads: data });
}
export async function PATCH(req) {
  try {
    const { id, ...b } = await req.json();
    const patch = {};
    for (const k of ['status', 'notes', 'message', 'approved', 'opt_in_basis']) if (k in b) patch[k] = b[k];
    const { error } = await db.from('businesses').update(patch).eq('id', id);
    if (error) throw error;
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
