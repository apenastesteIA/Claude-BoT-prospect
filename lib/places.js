const FM = 'places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.primaryTypeDisplayName,nextPageToken';
const KEEP = { sem_site: (p) => !p.websiteUri, com_site: (p) => !!p.websiteUri, qualquer: () => true };
// Retorna só os estabelecimentos que passam no filtro de site, até o limite, e quantos foram examinados.
export async function searchPlaces(queries, limit, filter = 'qualquer') {
  const keep = KEEP[filter] || KEEP.qualquer;
  const out = new Map(), seen = new Set();
  let examined = 0;
  for (const q of queries) {
    let tok;
    for (let i = 0; i < 3 && out.size < limit; i++) {
      const r = await fetch('https://places.googleapis.com/v1/places:searchText', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': process.env.GOOGLE_PLACES_KEY, 'X-Goog-FieldMask': FM },
        body: JSON.stringify({ textQuery: q, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 20, ...(tok && { pageToken: tok }) }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || 'Erro no Google Places');
      for (const p of j.places || []) {
        if (seen.has(p.id)) continue;
        seen.add(p.id); examined++;
        if (out.size < limit && keep(p)) out.set(p.id, p);
      }
      tok = j.nextPageToken;
      if (!tok) break;
    }
    if (out.size >= limit) break;
  }
  return { places: [...out.values()], examined };
}