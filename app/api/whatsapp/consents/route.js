import { db, fail, normPhone } from '../../../../lib/db.js';

export async function POST(req) {
  try {
    const body = await req.json();
    const business_id = String(body.business_id || '');
    const source = String(body.source || '').trim();
    const consent_text = String(body.consent_text || '').trim();
    const scope = String(body.scope || '').trim();
    const proof_reference = String(body.proof_reference || '').trim();
    if (!business_id || !source || !consent_text || !scope || !proof_reference) {
      return fail(new Error('Para registrar consentimento, informe estabelecimento, origem, texto aceito, escopo e referência da evidência.'), 400);
    }
    const { data: business, error: bErr } = await db.from('businesses')
      .select('id,phone').eq('id', business_id).single();
    if (bErr) throw bErr;
    const phone = normPhone(business.phone);
    if (!phone) return fail(new Error('O estabelecimento não possui telefone válido.'), 400);
    const { data, error } = await db.from('whatsapp_consents').insert({
      business_id, phone, status: 'granted', source, consent_text, scope, proof_reference,
      captured_at: body.captured_at || new Date().toISOString(),
    }).select('id,business_id,phone,status,source,scope,captured_at').single();
    if (error) throw error;
    return Response.json({ consent: data }, { status: 201 });
  } catch (e) { return fail(e); }
}
