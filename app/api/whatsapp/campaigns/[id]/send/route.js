import { db, fail } from '../../../../../../lib/db.js';

export const dynamic = 'force-dynamic';

const json = (value, status = 200) => Response.json(value, { status });

async function getApprovedTemplate({ accessToken, apiVersion, businessAccountId, name, language }) {
  const url = new URL(`https://graph.facebook.com/${apiVersion}/${businessAccountId}/message_templates`);
  url.searchParams.set('fields', 'name,status,language,components');
  url.searchParams.set('limit', '250');
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || 'Não foi possível consultar os modelos da Meta.');
  const template = (data.data || []).find(item => item.name === name && item.language === language);
  if (!template || template.status !== 'APPROVED') {
    throw new Error('O modelo não foi encontrado na Meta com esse idioma ou não está aprovado.');
  }
  const body = (template.components || []).find(component => component.type === 'BODY');
  if (body?.text && /{{\\s*\\d+\\s*}}/.test(body.text)) {
    throw new Error('Este modelo contém variáveis. Esta versão aceita somente templates sem variáveis; configure o mapeamento antes de usar.');
  }
  return template;
}

export async function POST(req, { params }) {
  try {
    if (!req.headers.get('x-authenticated-admin')) return json({ error: 'Autenticação administrativa obrigatória.' }, 401);
    const { data: settings, error: settingsError } = await db.from('whatsapp_settings')
      .select('sending_enabled,daily_send_limit').eq('id', true).single();
    if (settingsError) throw settingsError;
    if (!settings?.sending_enabled) {
      return json({ error: 'Envio bloqueado: ative sending_enabled somente depois de concluir os testes controlados e validar todos os requisitos.' }, 423);
    }

    const { data: campaign, error: campaignError } = await db.from('whatsapp_campaigns')
      .select('id,name,status,template_name,language_code,eligible_count')
      .eq('id', params.id).single();
    if (campaignError) throw campaignError;
    if (!['approved', 'sending'].includes(campaign.status)) {
      return json({ error: 'A campanha precisa estar aprovada antes do envio.' }, 409);
    }

    const accessToken = process.env.WA_ACCESS_TOKEN;
    const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
    const businessAccountId = process.env.WA_BUSINESS_ACCOUNT_ID;
    const apiVersion = process.env.WA_API_VERSION;
    if (!accessToken || !phoneNumberId || !businessAccountId || !apiVersion) {
      return json({ error: 'Integração incompleta: configure WA_ACCESS_TOKEN, WA_PHONE_NUMBER_ID, WA_BUSINESS_ACCOUNT_ID e WA_API_VERSION no Vercel Preview.' }, 503);
    }

    await getApprovedTemplate({
      accessToken, apiVersion, businessAccountId,
      name: campaign.template_name, language: campaign.language_code || 'pt_BR',
    });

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
      await db.from('whatsapp_campaigns').update({
        status: finalStatus, completed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', campaign.id).in('status', ['approved', 'sending']);
      return json({ ok: true, sent: 0, failed: 0, message: sentCount
        ? 'Não há destinatários pendentes. Campanha concluída.'
        : 'Nenhum destinatário elegível foi reservado. Nenhuma mensagem foi enviada.' });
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
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          cache: 'no-store',
        });
        data = await response.json();
      } catch {
        // Resultado de rede é ambíguo: mantém "sending" para reconciliação manual,
        // nunca recoloca automaticamente na fila para evitar duplicidade.
        await db.from('whatsapp_campaign_recipients').update({
          last_error: 'Resultado de rede indeterminado; verificar no WhatsApp Manager antes de qualquer reenvio.',
        }).eq('id', recipient.id).eq('status', 'sending');
        failed += 1;
        results.push({ recipient_id: recipient.id, status: 'needs_reconciliation' });
        continue;
      }

      if (response?.ok && data?.messages?.[0]?.id) {
        const waMessageId = data.messages[0].id;
        const sentAt = new Date().toISOString();
        const { error: messageError } = await db.from('whatsapp_messages').upsert({
          business_id: recipient.business_id, campaign_id: campaign.id, phone: recipient.phone,
          wa_message_id: waMessageId, direction: 'outbound', message_type: 'template',
          message_text: campaign.template_name, status: 'sent', occurred_at: sentAt,
        }, { onConflict: 'wa_message_id', ignoreDuplicates: true });
        if (messageError) throw messageError;
        const { error: updateError } = await db.from('whatsapp_campaign_recipients')
          .update({ status: 'sent', wa_message_id: waMessageId, sent_at: sentAt, last_error: null })
          .eq('id', recipient.id).eq('status', 'sending');
        if (updateError) throw updateError;
        sent += 1;
        results.push({ recipient_id: recipient.id, status: 'sent' });
      } else {
        const errorText = String(data?.error?.message || 'A Meta recusou o envio.').slice(0, 500);
        const { error: updateError } = await db.from('whatsapp_campaign_recipients')
          .update({ status: 'failed', last_error: errorText })
          .eq('id', recipient.id).eq('status', 'sending');
        if (updateError) throw updateError;
        failed += 1;
        results.push({ recipient_id: recipient.id, status: 'failed', error: errorText });
      }
    }

    const { count: remaining, error: countError } = await db.from('whatsapp_campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaign.id).in('status', ['pending', 'sending']);
    if (countError) throw countError;

    if (!remaining) {
      const { error: finishError } = await db.from('whatsapp_campaigns').update({
        status: failed && !sent ? 'failed' : 'completed',
        completed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq('id', campaign.id).eq('status', 'sending');
      if (finishError) throw finishError;
    }

    return json({
      ok: true, sent, failed, pending: remaining || 0, results,
      message: `Lote concluído: ${sent} aceitas pela Meta, ${failed} falharam ou precisam de reconciliação. Pendentes: ${remaining || 0}.`,
    });
  } catch (error) {
    return fail(error);
  }
}
