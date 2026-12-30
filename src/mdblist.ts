const MDBLIST_BASE = "https://mdblist.com/api";

export interface MDBListHit {
  id?: number;
  title: string;
  originalTitle?: string;
  year?: number;
  imdbid?: string;
  tmdbid?: number;
  tvdbid?: number;
  type?: string;
}

const mdblistCache = new Map<string, { hit: MDBListHit | null; at: number }>();
const TTL_MS = 60 * 60 * 1000;

export async function testMDBListKey(
  apiKey: string,
): Promise<{ valid: boolean; error?: string }> {
  if (!apiKey || !apiKey.trim()) {
    return { valid: false, error: "Missing MDBList API key" };
  }
  try {
    const url = `${MDBLIST_BASE}/?apikey=${encodeURIComponent(apiKey.trim())}&s=Dune&m=movie`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!res.ok) {
      return { valid: false, error: `MDBList HTTP ${res.status}` };
    }
    const data = (await res.json()) as any;
    if (data.response === "False" || data.error) {
      return { valid: false, error: data.error || "Invalid MDBList key" };
    }
    return { valid: true };
  } catch (err: any) {
    return { valid: false, error: err.message || "Network error" };
  }
}

/**
 * Exact lookup on MDBList by IMDb ID (?i=tt...) or TMDB ID (?tm=...&m=movie|show).
 * Returns title, original_title, year, and cross-mapped IMDb/TMDB IDs.
 */
export async function getMDBListById(
  apiKey: string,
  type: "movie" | "series",
  ids: { imdbId?: string; tmdbId?: string },
): Promise<MDBListHit | null> {
  const cleanKey = apiKey?.trim();
  if (!cleanKey || (!ids.imdbId && !ids.tmdbId)) return null;

  const mType = type === "series" ? "show" : "movie";
  const cacheKey = `id:${mType}:${ids.imdbId ?? ""}:${ids.tmdbId ?? ""}`;
  const cached = mdblistCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return cached.hit;
  }

  try {
    const url = ids.imdbId
      ? `${MDBLIST_BASE}/?apikey=${encodeURIComponent(cleanKey)}&i=${encodeURIComponent(ids.imdbId)}`
      : `${MDBLIST_BASE}/?apikey=${encodeURIComponent(cleanKey)}&tm=${encodeURIComponent(ids.tmdbId!)}&m=${mType}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(4_500) });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      response?: boolean | string;
      error?: string;
      title?: string;
      original_title?: string;
      year?: number;
      imdbid?: string;
      tmdbid?: number;
      tvdbid?: number;
      type?: string;
    };

    if (data.response === false || data.response === "False" || data.error || !data.title) {
      mdblistCache.set(cacheKey, { hit: null, at: Date.now() });
      return null;
    }

    const hit: MDBListHit = {
      title: data.title,
      originalTitle: data.original_title || undefined,
      year: data.year,
      imdbid: data.imdbid,
      tmdbid: data.tmdbid,
      tvdbid: data.tvdbid,
      type: data.type,
    };

    mdblistCache.set(cacheKey, { hit, at: Date.now() });
    return hit;
  } catch {
    return null;
  }
}

export async function searchMDBList(
  apiKey: string,
  type: "movie" | "series",
  title: string,
  year?: number,
): Promise<MDBListHit | null> {
  const cleanKey = apiKey?.trim();
  if (!cleanKey) return null;

  // Redirect accidental ID queries to the proper exact ID endpoint
  if (/^tt\d+$/i.test(title.trim())) {
    return getMDBListById(cleanKey, type, { imdbId: title.trim() });
  }

  const mType = type === "series" ? "show" : "movie";
  const cacheKey = `${mType}:${title}:${year ?? ""}`;
  const cached = mdblistCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return cached.hit;
  }

  try {
    let url = `${MDBLIST_BASE}/?apikey=${encodeURIComponent(cleanKey)}&s=${encodeURIComponent(title)}&m=${mType}`;
    if (year) {
      url += `&y=${year}`;
    }

    const res = await fetch(url, { signal: AbortSignal.timeout(4_500) });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      response?: string;
      error?: string;
      search?: Array<{
        title: string;
        year?: number;
        imdbid?: string;
        tmdbid?: number;
        tvdbid?: number;
        type?: string;
      }>;
    };

    if (data.response === "False" || data.error) {
      return null;
    }

    const items = data.search ?? [];
    if (items.length === 0) {
      mdblistCache.set(cacheKey, { hit: null, at: Date.now() });
      return null;
    }

    let pick = items[0];
    if (year) {
      const byYear = items.find((i) => i.year === year || (i.year && Math.abs(i.year - year) <= 1));
      if (byYear) pick = byYear;
    }

    const hit: MDBListHit = {
      title: pick.title,
      year: pick.year,
      imdbid: pick.imdbid,
      tmdbid: pick.tmdbid,
      tvdbid: pick.tvdbid,
      type: pick.type,
    };

    mdblistCache.set(cacheKey, { hit, at: Date.now() });
    return hit;
  } catch (err) {
    console.error("MDBList error:", err);
    return null;
  }
}
