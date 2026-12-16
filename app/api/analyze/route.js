import { db, fail } from '../../../lib/db.js';
import { analyzeSite } from '../../../lib/analyze.js';
import { scoreLead } from '../../../lib/score.js';
import { explainLead } from '../../../lib/ai.js';
export const maxDuration = 60;
const noSite = () => ({ checked_at: new Date().toISOString(), no_website_listed: true, evidence: ['Nenhum site listado no perfil do Google Maps (isso não confirma que o negócio não tenha site)'] });
export async function POST(req) {
  try {
    const { ids } = await req.json();
    const { data: bs, error } = await db.from('businesses').select('*').in('id', (ids || []).slice(0, 5));
    if (error) throw error;
    if (!bs.length) return Response.json({ ok: true });
    const { data: s } = await db.from('searches').select('plan').eq('id', bs[0].search_id).maybeSingle();
    const filter = s?.plan?.website_filter || 'qualquer';
    await Promise.all(bs.map(async (b) => {
      let a = null;
      if (b.website) {
        try { a = await analyzeSite(b.website); }
        catch (e) { a = { checked_at: new Date().toISOString(), url: b.website, reachable: false, error: e.message, evidence: [`Site não acessível na verificação (${e.message}); pode ser bloqueio ou falha temporária`] }; }
      }
      const sc = scoreLead(b, a, s?.plan?.segment, filter);
      const shown = a || noSite();
      let ai; try { ai = await explainLead(b, shown, sc); } catch (e) { ai = { erro: e.message }; }
      await db.from('ai_tool_logs').insert({ search_id: b.search_id, tool: 'inspect_website+calculate_lead_score', params: { id: b.id, url: b.website }, output: sc });
      await db.from('businesses').update({ site_analysis: shown, score: sc.score, factors: sc.factors, priority: sc.priority, confidence: sc.confidence, ai, message: ai?.message || null }).eq('id', b.id);
    }));
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}