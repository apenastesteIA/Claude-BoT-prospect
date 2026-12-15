import { createHash } from 'node:crypto';
import { db, fail } from '../../../../../lib/db.js';

const snapshot = (campaign, recipients) => createHash('sha256')
  .update(JSON.stringify({
    name: campaign.name,
    template_name: campaign.template_name,
    language_code: campaign.language_code,
    recipients: recipients.map(r => ({ business_id: r.business_id, phone: r.phone, consent_id: r.consent_id }))
      .sort((a,b) => a.business_id.localeCompare(b.business_id)),
  }))
  .digest('hex');

export async function POST(req, { params }) {
  try {
    const { data: campaign, error: cErr } = await db.from('whatsapp_campaigns')
      .select('*').eq('id', params.id).single();
    if (cErr) throw cErr;
    if (campaign.status !== 'review') return fail(new Error('Somente campanhas em revisão podem ser aprovadas.'), 409);
    const { data: recipients, error: rErr } = await db.from('whatsapp_campaign_recipients')
      .select('business_id,phone,consent_id').eq('campaign_id', campaign.id).order('business_id');
    if (rErr) throw rErr;
    const actualHash = snapshot(campaign, recipients || []);
    if (!campaign.approval_snapshot_hash || actualHash !== campaign.approval_snapshot_hash) {
      return fail(new Error('A campanha foi alterada. Gere uma nova revisão antes de aprovar.'), 409);
    }
    if (!recipients?.length) return fail(new Error('Não há contatos com consentimento válido para aprovar.'), 400);

    const { error } = await db.from('whatsapp_campaigns').update({
      status: 'approved', approved_at: new Date().toISOString(),
      approved_by: 'admin', updated_at: new Date().toISOString(),
    }).eq('id', campaign.id).eq('status', 'review');
    if (error) throw error;
    return Response.json({ ok: true, status: 'approved', message: 'Aprovação registrada. O envio ainda não está habilitado nesta etapa.' });
  } catch (e) { return fail(e); }
}
