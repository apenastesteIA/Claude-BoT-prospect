import { db, fail, normPhone } from '../../../../lib/db.js';

export const dynamic = 'force-dynamic';

// Este endpoint só registra opt-in depois que um administrador confirma
// que a evidência real foi conferida e arquivada fora do formulário de campanha.
export async function POST(req) {
  try {
    const admin = req.headers.get('x-authenticated-admin');
    if (!admin) return fail(new Error('Autenticação administrativa obrigatória.'), 401);

    const body = await req.json();
    const business_id = String(body.business_id || '').trim();
    const source = String(body.source || '').trim();
    const consent_text = String(body.consent_text || '').trim();
    const scope = String(body.scope || '').trim();
    const proof_reference = String(body.proof_reference || '').trim();
    const captured_at = body.captured_at ? new Date(body.captured_at) : new Date();

    if (!business_id || !source || !consent_text || !scope || !proof_reference) {
      return fail(new Error('Informe estabelecimento, canal de captura, texto aceito, escopo e referência verificável da evidência.'), 400);
    }
    if (proof_reference.length < 8 || proof_reference.length > 1000) {
      return fail(new Error('A referência da evidência deve identificar um registro arquivado e ter até 1000 caracteres.'), 400);
    }
    if (Number.isNaN(captured_at.getTime()) || captured_at.getTime() > Date.now() + 5 * 60 * 1000) {
      return fail(new Error('Data/hora de consentimento inválida.'), 400);
    }

    const { data: business, error: bErr } = await db.from('businesses')
      .select('id,phone').eq('id', business_id).single();
    if (bErr) throw bErr;
    const phone = normPhone(business.phone);
    if (!phone) return fail(new Error('O estabelecimento não possui telefone válido.'), 400);

    const { data, error } = await db.from('whatsapp_consents').insert({
      business_id, phone, status: 'granted', source, consent_text, scope,
      proof_reference, captured_at: captured_at.toISOString(), verified_by: admin,
    }).select('id,business_id,phone,status,source,scope,proof_reference,captured_at,verified_by').single();
    if (error) throw error;
    return Response.json({ consent: data, warning: 'Registro auditado. Guarde a evidência original e respeite imediatamente qualquer pedido de saída.' }, { status: 201 });
  } catch (e) { return fail(e); }
}
