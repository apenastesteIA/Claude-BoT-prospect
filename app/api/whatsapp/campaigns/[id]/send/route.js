import { db, fail } from '../../../../../../lib/db.js';
import { sendEvolutionText } from '../../../../../../lib/evolution.js';

export const dynamic = 'force-dynamic';

const json = (value, status = 200) => Response.json(value, { status });

export async function POST(req, { params }) {
  try {
    if (!req.headers.get('x-authenticated-admin')) {
      return json({ error: 'Autenticação administrativa obrigatória.' }, 401);
    }

    // Pré-validação antes de reservar destinatários: uma configuração ausente
    // nunca deve consumir a cota diária nem deixar contatos presos em "sending".
    if (!process.env.EVOLUTION_API_URL || !process.env.EVOLUTION_INSTANCE_NAME || !process.env.EVOLUTION_API_KEY) {
      return json({ error: 'Evolution API não configurada. Defina EVOLUTION_API_URL, EVOLUTION_INSTANCE_NAME e EVOLUTION_API_KEY no Vercel Preview.' }, 503);
    }

    const { data: settings, error: settingsError } = await db.from('whatsapp_settings')
      .select('sending_enabled,daily_send_limit').eq('id', true).single();
    if (settingsError) throw settingsError;
    if (!settings?.sending_enabled) {
      return json({ error: 'Envio bloqueado. Mantenha sending_enabled desativado até testar a conexão e revisar os destinatários.' }, 423);
    }

    const { data: campaign, error: campaignError } = await db.from('whatsapp_campaigns')
      .select('id,name,status,message_preview,eligible_count')
      .eq('id', params.id).single();
    if (campaignError) throw campaignError;
    if (!['approved', 'sending'].includes(campaign.status)) {
      return json({ error: 'A campanha precisa estar aprovada antes do envio.' }, 409);
    }

    const message = String(campaign.message_preview || '').trim();
    if (!message) return json({ error: 'A campanha não possui texto de mensagem.' }, 400);
    if (message.length > 4096) return json({ error: 'A mensagem ultrapassa o limite de 4096 caracteres.' }, 400);

    const batchSize = Math.min(20, Math.max(1, Number(settings.daily_send_limit || 20)));
    const { data: recipients, error: claimError } = await db.rpc('claim_whatsapp_campaign_recipients', {
      p_campaign_id: campaign.id,
      p_batch_size: batchSize,
    });
    if (claimError) return json({ error: claimError.message || 'Não foi possível reservar destinatários para envio.' }, 409);

    if (!recipients?.length) {
      const { count: sentCount, error: countError } = await db.from('whatsapp_campaign_recipients')
        .select('id', { count: 'exact', head: true }).eq('campaign_id', campaign.id)
        .in('status', ['sent', 'delivered', 'read']);
      if (countError) throw countError;
      const finalStatus = sentCount ? 'completed' : 'failed';
      const { error: finishError } = await db.from('whatsapp_campaigns').update({
        status: finalStatus, completed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', campaign.id).in('status', ['approved', 'sending']);
      if (finishError) throw finishError;
      return json({ ok: true, sent: 0, failed: 0, message: sentCount
        ? 'Não há destinatários pendentes. Campanha concluída.'
        : 'Nenhum destinatário elegível foi reservado. Nenhuma mensagem foi enviada.' });
    }

    let sent = 0;
    let failed = 0;
    let needsReconciliation = 0;
    const results = [];

    for (const recipient of recipients) {
      let delivery;
      try {
        delivery = await sendEvolutionText({ number: recipient.phone, text: message });
      } catch (error) {
        const ambiguous = error?.code === 'EVOLUTION_TIMEOUT' || error?.name === 'AbortError' ||
          /network|fetch failed|socket|timeout|tempo limite/i.test(String(error?.message || ''));
        const errorText = String(error?.message || 'Falha no envio pela Evolution API.').slice(0, 500);
        if (ambiguous) {
          // O servidor pode ter recebido o POST mesmo sem a resposta chegar.
          // Mantemos "sending" para conferência e nunca reenviamos automaticamente.
          const { error: updateError } = await db.from('whatsapp_campaign_recipients')
            .update({ last_error: 'Resultado indeterminado. Confira a conversa no WhatsApp antes de qualquer reenvio: ' + errorText })
            .eq('id', recipient.id).eq('status', 'sending');
          if (updateError) throw updateError;
          needsReconciliation += 1;
          results.push({ recipient_id: recipient.id, status: 'needs_reconciliation' });
        } else {
          const { error: updateError } = await db.from('whatsapp_campaign_recipients')
            .update({ status: 'failed', last_error: errorText })
            .eq('id', recipient.id).eq('status', 'sending');
          if (updateError) throw updateError;
          failed += 1;
          results.push({ recipient_id: recipient.id, status: 'failed', error: errorText });
        }
        continue;
      }

      // A Evolution confirmou HTTP 2xx. Falhas no banco após esse ponto deixam
      // o destinatário em "sending", exigindo reconciliação e evitando duplicatas.
      const sentAt = new Date().toISOString();
      const { error: messageError } = await db.from('whatsapp_messages').insert({
        business_id: recipient.business_id,
        campaign_id: campaign.id,
        phone: delivery.number,
        wa_message_id: delivery.messageId,
        direction: 'outbound',
        message_type: 'text',
        message_text: message,
        status: 'sent',
        occurred_at: sentAt,
      });
      if (messageError && messageError.code !== '23505') throw messageError;

      const { error: updateError } = await db.from('whatsapp_campaign_recipients')
        .update({ status: 'sent', wa_message_id: delivery.messageId, sent_at: sentAt, last_error: null })
        .eq('id', recipient.id).eq('status', 'sending');
      if (updateError) throw updateError;
      sent += 1;
      results.push({ recipient_id: recipient.id, status: 'sent' });
    }

    const { count: remaining, error: countError } = await db.from('whatsapp_campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaign.id).in('status', ['pending', 'sending']);
    if (countError) throw countError;

    if (!remaining) {
      const { error: finishError } = await db.from('whatsapp_campaigns').update({
        status: failed && !sent ? 'failed' : 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', campaign.id).eq('status', 'sending');
      if (finishError) throw finishError;
    }

    return json({
      ok: true, sent, failed, needs_reconciliation: needsReconciliation, pending: remaining || 0, results,
      message: `Lote concluído: ${sent} aceitas pela Evolution API, ${failed} falharam, ${needsReconciliation} precisam de conferência manual. Pendentes: ${remaining || 0}.`,
    });
  } catch (error) {
    return fail(error);
  }
}
