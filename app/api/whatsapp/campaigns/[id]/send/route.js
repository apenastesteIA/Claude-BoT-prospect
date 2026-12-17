import { db, fail } from '../../../../../../lib/db.js';

export const dynamic = 'force-dynamic';

const json = (value, status = 200) => Response.json(value, { status });

export async function POST(req, { params }) {
  try {
    const { data: campaign, error: campaignError } = await db.from('whatsapp_campaigns')
      .select('id,name,status,template_name,language_code')
      .eq('id', params.id).single();
    if (campaignError) throw campaignError;
    if (!['approved', 'sending'].includes(campaign.status)) {
      return json({ error: 'A campanha precisa estar aprovada antes do envio.' }, 409);
    }

    const accessToken = process.env.WA_ACCESS_TOKEN;
    const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
    const apiVersion = process.env.WA_API_VERSION;
    if (!accessToken || !phoneNumberId || !apiVersion) {
      return json({ error: 'Integração incompleta: configure WA_ACCESS_TOKEN, WA_PHONE_NUMBER_ID e WA_API_VERSION no Vercel Preview.' }, 503);
    }

    const batchSize = Math.min(20, Math.max(1, Number(process.env.WA_DAILY_LIMIT || 20)));
    const { data: recipients, error: claimError } = await db.rpc('claim_whatsapp_campaign_recipients', {
      p_campaign_id: campaign.id,
      p_batch_size: batchSize,
    });
    if (claimError) return json({ error: claimError.message || 'Não foi possível reservar destinatários para envio.' }, 409);
    if (!recipients?.length) {
      await db.from('whatsapp_campaigns').update({
        status: 'completed', completed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', campaign.id).eq('status', 'sending');
      return json({ ok: true, sent: 0, failed: 0, message: 'Não há destinatários elegíveis pendentes nesta campanha.' });
    }

    let sent = 0;
    let failed = 0;
    const results = [];

    for (const recipient of recipients) {
      const payload = {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient.phone,
        type: 'template',
        template: {
          name: campaign.template_name,
          language: { code: campaign.language_code || 'pt_BR' },
        },
      };

      let response;
      let data;
      try {
        response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          cache: 'no-store',
        });
        data = await response.json();
      } catch {
        data = { error: { message: 'Falha de rede ao conectar à API da Meta.' } };
      }

      if (response?.ok && data?.messages?.[0]?.id) {
        const waMessageId = data.messages[0].id;
        const sentAt = new Date().toISOString();
        const { error: updateError } = await db.from('whatsapp_campaign_recipients')
          .update({ status: 'sent', wa_message_id: waMessageId, sent_at: sentAt, last_error: null })
          .eq('id', recipient.id).eq('status', 'sending');
        if (updateError) throw updateError;

        const { error: messageError } = await db.from('whatsapp_messages').insert({
          business_id: recipient.business_id,
          campaign_id: campaign.id,
          phone: recipient.phone,
          wa_message_id: waMessageId,
          direction: 'outbound',
          message_type: 'template',
          message_text: campaign.template_name,
          status: 'sent',
          occurred_at: sentAt,
        });
        if (messageError) throw messageError;
        sent += 1;
        results.push({ recipient_id: recipient.id, status: 'sent' });
      } else {
        const errorText = String(data?.error?.message || 'A Meta recusou o envio.').slice(0, 500);
        await db.from('whatsapp_campaign_recipients')
          .update({ status: 'failed', last_error: errorText })
          .eq('id', recipient.id).eq('status', 'sending');
        failed += 1;
        results.push({ recipient_id: recipient.id, status: 'failed', error: errorText });
      }
    }

    const { count: remaining, error: countError } = await db.from('whatsapp_campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaign.id).in('status', ['pending', 'sending']);
    if (countError) throw countError;

    if (!remaining) {
      await db.from('whatsapp_campaigns').update({
        status: failed && !sent ? 'failed' : 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', campaign.id);
    }

    return json({
      ok: true,
      sent,
      failed,
      pending: remaining || 0,
      results,
      message: `Lote concluído: ${sent} aceitas pela Meta, ${failed} falharam. Pendentes: ${remaining || 0}.`,
    });
  } catch (error) {
    return fail(error);
  }
}
