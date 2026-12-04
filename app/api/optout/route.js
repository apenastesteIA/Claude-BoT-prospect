import { db, fail, normPhone } from '../../../lib/db.js';
export async function POST(req) {
  try {
    const { id } = await req.json();
    const { data: b } = await db.from('businesses').select('phone').eq('id', id).single();
    const ph = normPhone(b?.phone);
    if (ph) await db.from('suppressions').upsert({ phone: ph });
    await db.from('businesses').update({ status: 'optout', approved: false }).eq('id', id);
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}