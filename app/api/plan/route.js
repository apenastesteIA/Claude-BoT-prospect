import { planSearch } from '../../../lib/ai.js';
import { fail } from '../../../lib/db.js';
import { siteFilter } from '../../../lib/filter.js';
export async function POST(req) {
  try {
    const { prompt } = await req.json();
    if (!prompt?.trim()) return fail(new Error('Descreva a pesquisa'), 400);
    const p = await planSearch(prompt);
    let f = siteFilter(prompt);
    if (f === 'qualquer') f = siteFilter([].concat(p.criteria || []).map(String).join(' '));
    p.website_filter = f;
    return Response.json(p);
  } catch (e) { return fail(e); }
}