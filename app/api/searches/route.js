import { db, fail } from '../../../lib/db.js';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const { data, error } = await db.from('searches').select('id,prompt,plan,created_at').order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    const searches = await Promise.all(data.map(async (s) => {
      const { count } = await db.from('businesses').select('id', { count: 'exact', head: true }).eq('search_id', s.id);
      return { ...s, total: count ?? 0 };
    }));
    return Response.json({ searches });
  } catch (e) { return fail(e); }
}
