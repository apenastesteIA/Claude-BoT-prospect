import { db, fail, normPhone } from '../../../lib/db.js';
export async function POST(req) {
  try {
    const { id } = await req.json();
    if (!id) return fail(new Error('Informe o estabelecimento.'), 400);
    const { data: b, error: bErr } = await db.from('businesses').select('id,phone').eq('id', id).single();
    if (bErr) throw bErr;
    const ph = normPhone(b?.phone);
    if (ph) {
      const { error: supErr } = await db.from('suppressions').upsert({ phone: ph });
      if (supErr) throw supErr;
      const { error: consentErr } = await db.from('whatsapp_consents')
        .update({ status: 'revoked', revoked_at: new Date().toISOString() })
        .eq('business_id', id).eq('phone', ph).eq('status', 'granted');
      if (consentErr && !String(consentErr.message || '').includes('whatsapp_consents')) throw consentErr;
    }
    const { error } = await db.from('businesses').update({ status: 'optout', approved: false }).eq('id', id);
    if (error) throw error;
    return Response.json({ ok: true, message: 'Contato incluído na lista de supressão.' });
  } catch (e) { return fail(e); }
}
