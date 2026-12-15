import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, normPhone } from '../../../../lib/db.js';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const url = new URL(req.url);
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  if (mode === 'subscribe' && process.env.WA_VERIFY_TOKEN && token === process.env.WA_VERIFY_TOKEN && challenge) {
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new Response('Forbidden', { status: 403 });
}

const validSignature = (raw, signature) => {
  const secret = process.env.WA_APP_SECRET;
  if (!secret || !signature?.startsWith('sha256=')) return false;
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export async function POST(req) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-hub-signature-256'))) {
    return new Response('Invalid signature', { status: 401 });
  }
  let payload;
  try { payload = JSON.parse(raw); } catch { return new Response('Invalid JSON', { status: 400 }); }

  try {
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        for (const msg of value.messages || []) {
          const phone = normPhone(msg.from);
          const text = msg.text?.body || msg.button?.text || msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '';
          const key = msg.id || `in:${phone}:${msg.timestamp || ''}`;
          const { data: event, error: eventError } = await db.from('whatsapp_webhook_events')
            .upsert({ event_key: key, payload: { kind: 'message', message: msg, metadata: value.metadata || {} } }, { onConflict: 'event_key', ignoreDuplicates: true })
            .select('id').maybeSingle();
          if (eventError) throw eventError;
          if (!event) continue;
          const { data: business } = await db.from('businesses').select('id').eq('phone', phone).limit(1).maybeSingle();
          const { error } = await db.from('whatsapp_messages').insert({
            business_id: business?.id || null, phone, wa_message_id: msg.id || null,
            direction: 'inbound', message_type: msg.type || 'unknown', message_text: text,
            status: 'received', occurred_at: msg.timestamp ? new Date(Number(msg.timestamp) * 1000).toISOString() : new Date().toISOString(),
          });
          if (error && error.code !== '23505') throw error;
          await db.from('whatsapp_webhook_events').update({ processed_at: new Date().toISOString() }).eq('id', event.id);
          if (/^(sair|parar|cancelar|stop|unsubscribe)$/i.test(text.trim())) {
            await db.from('suppressions').upsert({ phone });
            await db.from('whatsapp_consents').update({ status: 'revoked', revoked_at: new Date().toISOString() })
              .eq('phone', phone).eq('status', 'granted');
            await db.from('businesses').update({ status: 'optout', approved: false }).eq('phone', phone);
          }
        }

        for (const status of value.statuses || []) {
          const key = status.id ? `status:${status.id}:${status.status}` : null;
          if (key) {
            const { error: eventError } = await db.from('whatsapp_webhook_events')
              .upsert({ event_key: key, payload: { kind: 'status', status } }, { onConflict: 'event_key', ignoreDuplicates: true });
            if (eventError) throw eventError;
          }
          if (status.id) {
            await db.from('whatsapp_messages').update({ status: status.status }).eq('wa_message_id', status.id);
            await db.from('whatsapp_campaign_recipients').update({ status: status.status }).eq('wa_message_id', status.id);
          }
        }
      }
    }
    return new Response('EVENT_RECEIVED', { status: 200 });
  } catch (error) {
    return Response.json({ error: 'Webhook processing failed' }, { status: 500 });
  }
}
