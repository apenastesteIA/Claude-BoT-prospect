// Camada AIProvider: para trocar de provedor, altere apenas chat().
async function chat(system, user) {
  const r = await fetch((process.env.AI_BASE_URL || 'https://api.openai.com/v1') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.MODEL_API_KEY },
    body: JSON.stringify({ model: process.env.OPENROUTER_MODEL || 'gpt-4o-mini', response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || 'Erro na IA');
  return JSON.parse(j.choices[0].message.content);
}
export async function planSearch(prompt) {
  const p = await chat('Você interpreta pedidos de prospecção comercial B2B. Responda somente JSON: {"segment":string,"location":string,"limit":number (máx 100, padrão 20),"queries":[até 4 buscas de Google Maps em pt-BR, variações por bairros ou termos],"criteria":[string],"missing":[perguntas curtas se faltar segmento ou localização; senão []]}', prompt);
  p.limit = Math.min(Math.max(+p.limit || 20, 1), 100);
  p.queries = (p.queries || []).slice(0, 4).map(String);
  if (!p.queries.length && p.segment && p.location) p.queries = [`${p.segment} em ${p.location}`];
  p.missing = p.missing || [];
  return p;
}
export async function explainLead(b, a, sc) {
  const sys = `Você é analista comercial de ${process.env.COMPANY_NAME || 'uma empresa'} que vende automação (chatbots, WhatsApp, agendamento, integrações, automação de vendas e tarefas). Use SOMENTE os dados fornecidos. Nunca invente fatos. "Não localizado" não significa "não existe". Responda JSON: {"justification":"Priorizei este comércio porque...","facts":[fatos confirmados],"hypotheses":[hipóteses marcadas como tal],"services":[serviços recomendados],"approach":"abordagem sugerida","message":"mensagem inicial curta em pt-BR que identifica a empresa remetente, usa só fatos confirmados e informa como parar de receber mensagens"}`;
  return chat(sys, JSON.stringify({ negocio: { nome: b.name, categoria: b.category, endereco: b.address, site: b.website, avaliacao: b.rating, avaliacoes: b.reviews }, analise: a, pontuacao: sc }));
}
