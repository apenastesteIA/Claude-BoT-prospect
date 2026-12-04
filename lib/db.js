import { createClient } from '@supabase/supabase-js';
// Cliente criado só no primeiro uso, para o build não falhar sem variáveis de ambiente.
let client;
export const db = new Proxy({}, {
  get(_, k) {
    client ??= createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    const v = client[k];
    return typeof v === 'function' ? v.bind(client) : v;
  },
});
export const fail = (e, s = 500) => Response.json({ error: e.message || String(e) }, { status: s });
export const normPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 && d.length <= 11 ? '55' + d : d; };