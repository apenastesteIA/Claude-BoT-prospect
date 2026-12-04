import { db, fail } from '../../../lib/db.js';
import { searchPlaces } from '../../../lib/places.js';
export const maxDuration = 60;
export async function POST(req) {
  try {
    const { plan, prompt } = await req.json();
    const limit = Math.min(Math.max(+plan.limit || 20, 1), 100);
    const queries = (plan.queries || []).slice(0, 4).map(String);
    if (!queries.length) return fail(new Error('Plano sem buscas'), 400);
    const places = await searchPlaces(queries, limit);
    if (!places.length) return Response.json({ ids: [], duplicates: 0 });
    const { data: ex } = await db.from('businesses').select('place_id').in('place_id', places.map((p) => p.id));
    const seen = new Set((ex || []).map((x) => x.place_id));
    const fresh = places.filter((p) => !seen.has(p.id));
    const { data: s, error: e1 } = await db.from('searches').insert({ prompt, plan }).select().single();
    if (e1) throw e1;
    await db.from('ai_tool_logs').insert({ search_id: s.id, tool: 'search_local_businesses', params: { queries, limit }, output: { encontrados: places.length, novos: fresh.length } });
    const rows = fresh.map((p) => ({ search_id: s.id, place_id: p.id, name: p.displayName?.text, category: p.primaryTypeDisplayName?.text, address: p.formattedAddress, phone: p.nationalPhoneNumber, website: p.websiteUri, rating: p.rating, reviews: p.userRatingCount }));
    let ids = [];
    if (rows.length) { const { data, error } = await db.from('businesses').insert(rows).select('id'); if (error) throw error; ids = data.map((x) => x.id); }
    return Response.json({ search_id: s.id, ids, duplicates: places.length - fresh.length });
  } catch (e) { return fail(e); }
}