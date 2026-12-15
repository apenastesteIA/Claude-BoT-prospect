import { fail } from '../../../lib/db.js';

// Segurança temporária: o endpoint legado aceitava opt_in_basis como prova suficiente
// e enviava diretamente. O novo fluxo exige consentimento estruturado e aprovação
// de campanha; nenhum envio individual é permitido enquanto ele não estiver pronto.
export async function POST() {
  return fail(new Error('Envio individual temporariamente desativado. Use o fluxo de campanhas após a configuração oficial do WhatsApp Business Platform.'), 410);
}
