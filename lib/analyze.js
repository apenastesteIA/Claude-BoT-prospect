import dns from 'dns/promises';
const priv = (ip) => /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|f[cd]|fe80)/i.test(ip);
async function safeGet(u) {
  for (let i = 0; i < 4; i++) {
    const x = new URL(u);
    if (!/^https?:$/.test(x.protocol)) throw new Error('Protocolo inválido');
    const { address } = await dns.lookup(x.hostname);
    if (priv(address)) throw new Error('Endereço bloqueado');
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'ProspectBot/1.0 (uso interno)' } });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { u = new URL(loc, u).href; continue; }
    return { r, u };
  }
  throw new Error('Redirecionamentos demais');
}
export async function analyzeSite(url) {
  const t0 = Date.now();
  const { r, u } = await safeGet(url);
  const ms = Date.now() - t0;
  const html = (await r.text()).slice(0, 500000);
  const signals = {
    agendamento: /agend(e|ar|amento)|calendly|booking|reserv(a|ar)|simplybook|doctoralia/i.test(html),
    formulario: /<form[\s>]/i.test(html),
    chatbot: /tawk\.to|jivochat|zendesk|intercom|tidio|crisp\.chat|drift\.com|manychat|botpress|livechat/i.test(html),
    whatsapp: /wa\.me|api\.whatsapp\.com|web\.whatsapp\.com/i.test(html),
    social: [...new Set((html.match(/https?:\/\/(www\.)?(instagram|facebook)\.com\/[\w.\-/]+/gi) || []).slice(0, 4))],
  };
  let pagespeed = null;
  try {
    const q = `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&url=${encodeURIComponent(u)}` + (process.env.PAGESPEED_KEY ? `&key=${process.env.PAGESPEED_KEY}` : '');
    const j = await (await fetch(q, { signal: AbortSignal.timeout(25000) })).json();
    const s = j.lighthouseResult?.categories?.performance?.score;
    if (s != null) pagespeed = Math.round(s * 100);
  } catch {}
  const n = (v, t) => (v ? `${t}: identificado` : `${t}: não localizado na página inicial`);
  return {
    checked_at: new Date().toISOString(), url: u, reachable: r.ok, status: r.status, https: u.startsWith('https://'), ms, pagespeed, signals,
    evidence: [`Site acessado em ${u} (HTTP ${r.status}, ${ms} ms)`, `HTTPS: ${u.startsWith('https://') ? 'sim' : 'não'}`,
      pagespeed != null ? `PageSpeed mobile: ${pagespeed}/100` : 'PageSpeed: não obtido',
      n(signals.agendamento, 'Agendamento online'), n(signals.formulario, 'Formulário de contato'), n(signals.chatbot, 'Chatbot'), n(signals.whatsapp, 'Link de WhatsApp'),
      signals.social.length ? 'Redes sociais: ' + signals.social.join(', ') : 'Redes sociais: não localizadas'],
  };
}