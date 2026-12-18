import { createHash } from 'node:crypto';
import { db, fail, normPhone } from '../../../../../../lib/db.js';

const snapshot = (campaign, recipients) => createHash('sha256')
  .update(JSON.stringify({
    name: campaign.name,
    message_preview: campaign.message_preview,
    recipients: recipients.map(r => ({ business_id: r.business_id, phone: r.phone, consent_id: r.consent_id }))
      .sort((a,b) => String(a.business_id).localeCompare(String(b.business_id))),
  }))
  .digest('hex');

export async function POST(req, { params }) {
  try {
    const admin = req.headers.get('x-authenticated-admin');
    if (!admin) return fail(new Error('Autenticação administrativa obrigatória.'), 401);

    const { data: campaign, error: campaignError } = await db.from('whatsapp_campaigns')
      .select('*').eq('id', params.id).single();
    if (campaignError) throw campaignError;
    if (campaign.status !== 'review') return fail(new Error('Somente campanhas em revisão podem ser aprovadas.'), 409);

    const { data: recipients, error: recipientsError } = await db.from('whatsapp_campaign_recipients')
      .select('business_id,phone,consent_id').eq('campaign_id', campaign.id).order('business_id');
    if (recipientsError) throw recipientsError;

    const actualHash = snapshot(campaign, recipients || []);
    if (!campaign.approval_snapshot_hash || actualHash !== campaign.approval_snapshot_hash) {
      return fail(new Error('A campanha ou a mensagem foi alterada. Gere uma nova revisão antes de aprovar.'), 409);
    }
    if (!recipients?.length) return fail(new Error('Não há contatos com consentimento válido para aprovar.'), 400);

    const businessIds = recipients.map(r => r.business_id);
    const phones = recipients.map(r => normPhone(r.phone));
    const [{ data: consents, error: consentError }, { data: suppressions, error: suppressionError }] = await Promise.all([
      db.from('whatsapp_consents').select('id,business_id,phone,status,captured_at')
        .in('business_id', businessIds).order('captured_at', { ascending: false }),
      db.from('suppressions').select('phone').in('phone', phones),
    ]);
    if (consentError) throw consentError;
    if (suppressionError) throw suppressionError;

    const suppressed = new Set((suppressions || []).map(item => normPhone(item.phone)));
    const latest = new Map();
    for (const consent of consents || []) {
      const key = consent.business_id + ':' + normPhone(consent.phone);
      if (!latest.has(key)) latest.set(key, consent);
    }
    for (const recipient of recipients) {
      const phone = normPhone(recipient.phone);
      const current = latest.get(recipient.business_id + ':' + phone);
      if (suppressed.has(phone) || !current || current.status !== 'granted' || current.id !== recipient.consent_id) {
        return fail(new Error('Um destinatário perdeu a autorização ou entrou na lista de bloqueio. Crie uma nova revisão da campanha.'), 409);
      }
    }

    const { data: updated, error } = await db.from('whatsapp_campaigns').update({
      status: 'approved', approved_at: new Date().toISOString(),
      approved_by: admin, updated_at: new Date().toISOString(),
    }).eq('id', campaign.id).eq('status', 'review').select('id').maybeSingle();
    if (error) throw error;
    if (!updated) return fail(new Error('A campanha mudou durante a aprovação. Atualize e tente novamente.'), 409);

    return Response.json({
      ok: true, status: 'approved', approved_by: admin,
      message: 'Aprovação registrada. O envio permanece manual e depende do acionamento pelo painel.',
    });
  } catch (error) { return fail(error); }
}
