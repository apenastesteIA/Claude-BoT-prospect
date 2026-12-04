const FM = 'places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.primaryTypeDisplayName,nextPageToken';
export async function searchPlaces(queries, limit) {
  const out = new Map();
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
      (j.places || []).forEach((p) => out.size < limit && out.set(p.id, p));
      tok = j.nextPageToken;
      if (!tok) break;
    }
    if (out.size >= limit) break;
  }
  return [...out.values()];
}