import { planSearch } from '../../../lib/ai.js';
import { fail } from '../../../lib/db.js';
export async function POST(req) {
  try {
    const { prompt } = await req.json();
    if (!prompt?.trim()) return fail(new Error('Descreva a pesquisa'), 400);
    return Response.json(await planSearch(prompt));
  } catch (e) { return fail(e); }
}