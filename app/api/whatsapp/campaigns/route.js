import { createHash } from 'node:crypto';
import { db, fail, normPhone } from '../../../../lib/db.js';

export const dynamic = 'force-dynamic';

const snapshot = (campaign, recipients) => createHash('sha256')
  .update(JSON.stringify({
    name: campaign.name,
    message_preview: campaign.message_preview,
    recipients: recipients.map(r => ({ business_id: r.business_id, phone: r.phone, consent_id: r.consent_id }))
      .sort((a,b) => String(a.business_id).localeCompare(String(b.business_id))),
  }))
  .digest('hex');

export async function GET() {
  try {
    const { data, error } = await db.from('whatsapp_campaigns')
      .select('id,name,status,message_preview,recipient_count,eligible_count,created_at,approved_at')
      .order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    return Response.json({ campaigns: data || [] });
  } catch (e) { return fail(e); }
}

export async function POST(req) {
  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    const message = String(body.message || body.message_preview || '').trim();
    const businessIds = [...new Set((Array.isArray(body.business_ids) ? body.business_ids : []).filter(x => typeof x === 'string'))];
    if (!name || !message || !businessIds.length) {
      return fail(new Error('Informe nome, texto da mensagem e ao menos um estabelecimento.'), 400);
    }
    if (message.length > 4096) return fail(new Error('A mensagem ultrapassa o limite de 4096 caracteres.'), 400);
    if (businessIds.length > 500) return fail(new Error('Uma campanha pode conter no máximo 500 contatos.'), 400);

    const { data: businesses, error: bErr } = await db.from('businesses')
      .select('id,name,phone,status').in('id', businessIds);
    if (bErr) throw bErr;
    if (!businesses?.length) return fail(new Error('Nenhum estabelecimento válido foi encontrado.'), 404);

    const phones = businesses.map(b => normPhone(b.phone)).filter(Boolean);
    const [{ data: consents, error: cErr }, { data: suppressions, error: sErr }] = await Promise.all([
      db.from('whatsapp_consents').select('id,business_id,phone,status,captured_at,scope')
        .in('business_id', businesses.map(b => b.id)).order('captured_at', { ascending: false }),
      phones.length ? db.from('suppressions').select('phone').in('phone', phones) : Promise.resolve({ data: [], error: null }),
    ]);
    if (cErr) throw cErr;
    if (sErr) throw sErr;
    const suppressed = new Set((suppressions || []).map(x => normPhone(x.phone)));
    const latestConsent = new Map();
    for (const c of consents || []) {
      const key = c.business_id + ':' + normPhone(c.phone);
      if (!latestConsent.has(key)) latestConsent.set(key, c);
    }

    const eligible = [];
    for (const business of businesses) {
      const phone = normPhone(business.phone);
      if (!phone || suppressed.has(phone)) continue;
      const consent = latestConsent.get(business.id + ':' + phone);
      if (!consent || consent.status !== 'granted' || !consent.scope) continue;
      eligible.push({ business_id: business.id, consent_id: consent.id, phone, status: 'pending' });
    }

    const campaignInsert = await db.from('whatsapp_campaigns').insert({
      name,
      // Mantém as colunas antigas do banco sem exigir migração: este valor legado
      // não é mais usado para chamar a Meta; o texto real fica em message_preview.
      template_name: 'evolution_text',
      language_code: 'pt_BR',
      status: 'review',
      recipient_count: businesses.length,
      eligible_count: eligible.length,
      message_preview: message,
    }).select('*').single();
    if (campaignInsert.error) throw campaignInsert.error;
    const campaign = campaignInsert.data;

    if (eligible.length) {
      const { error } = await db.from('whatsapp_campaign_recipients')
        .insert(eligible.map(recipient => ({ ...recipient, campaign_id: campaign.id })));
      if (error) {
        await db.from('whatsapp_campaigns').delete().eq('id', campaign.id);
        throw error;
      }
    }

    const hash = snapshot(campaign, eligible);
    const { error: updateError } = await db.from('whatsapp_campaigns')
      .update({ approval_snapshot_hash: hash, updated_at: new Date().toISOString() }).eq('id', campaign.id);
    if (updateError) throw updateError;

    return Response.json({
      campaign: { ...campaign, approval_snapshot_hash: hash, eligible_count: eligible.length },
      excluded_count: businesses.length - eligible.length,
      warning: 'Campanha criada para revisão. Nenhuma mensagem foi enviada.',
    }, { status: 201 });
  } catch (e) { return fail(e); }
}
