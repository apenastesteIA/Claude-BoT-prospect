// Score determinístico e auditável (tabela do PDF, máx. 100).
// Quando o pedido é priorizar negócios sem site, o negócio sem site no Google Maps recebe o fator "sem_site".
export function scoreLead(b, a, segment, filter = 'qualquer') {
  const ok = a && a.reachable, s = ok ? a.signals : null, f = {};
  const words = String(segment || '').toLowerCase().split(/\s+/).filter((w) => w.length > 3);
  f.aderencia = words.some((w) => String(b.category || '').toLowerCase().includes(w)) ? 20 : 10;
  f.oportunidade = ok ? Math.min(25, (!s.chatbot ? 10 : 0) + (!s.whatsapp ? 5 : 0) + (!s.agendamento ? 10 : 0)) : 0;
  f.sem_agendamento = ok && !s.agendamento ? 15 : 0;
  f.sem_canal = ok && !s.formulario && !s.chatbot && !s.whatsapp ? 15 : 0;
  f.tecnico = a ? Math.min(15, (!ok ? 5 : 0) + (ok && !a.https ? 5 : 0) + (ok && a.pagespeed != null && a.pagespeed < 50 ? 5 : 0) + (ok && a.ms > 3000 ? 5 : 0)) : 0;
  f.dados = (b.phone ? 4 : 0) + (b.address ? 3 : 0) + (b.website ? 3 : 0);
  if (filter === 'sem_site' && !b.website) f.sem_site = 60;
  const score = Object.values(f).reduce((x, y) => x + y, 0);
  return { score, factors: f, priority: score >= 70 ? 'Alta' : score >= 45 ? 'Média' : 'Baixa', confidence: ok ? 'alta' : f.sem_site ? 'média' : 'baixa' };
}