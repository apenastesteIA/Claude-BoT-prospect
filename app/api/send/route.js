import { db, fail, normPhone } from '../../../lib/db.js';
export async function POST(req) {
  try {
    const { id } = await req.json();
    const { data: b } = await db.from('businesses').select('*').eq('id', id).single();
    const ph = normPhone(b?.phone);
    if (!b?.approved) return fail(new Error('Falta a aprovação humana'), 403);
    if (!b.opt_in_basis?.trim()) return fail(new Error('Registre a base legal/autorização do contato antes de enviar'), 403);
    if (!ph) return fail(new Error('Lead sem telefone'), 400);
    const { data: sup } = await db.from('suppressions').select('phone').eq('phone', ph).maybeSingle();
    if (sup) return fail(new Error('Contato na lista de supressão (opt-out)'), 403);
    const { WA_TOKEN, WA_PHONE_ID, WA_TEMPLATE } = process.env;
    if (!WA_TOKEN || !WA_PHONE_ID || !WA_TEMPLATE) return fail(new Error('WhatsApp Business Platform não configurada'), 400);
    const r = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + WA_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: ph, type: 'template', template: { name: WA_TEMPLATE, language: { code: 'pt_BR' }, components: [{ type: 'body', parameters: [{ type: 'text', text: b.name }] }] } }),
    });
    const j = await r.json();
    await db.from('message_logs').insert({ business_id: id, phone: ph, wa_message_id: j.messages?.[0]?.id, status: r.ok ? 'enviado' : 'erro', error: r.ok ? null : j.error?.message });
    if (!r.ok) return fail(new Error(j.error?.message || 'Falha no envio'), 502);
    await db.from('businesses').update({ status: 'contatado' }).eq('id', id);
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}