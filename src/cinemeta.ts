const CINEMETA_BASE = "https://v3-cinemeta.strem.io";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";

export interface CinemetaMeta {
  id: string;
  imdbId?: string;
  tmdbId?: string;
  name: string;
  aliases?: string[];
  year?: number;
  releaseInfo?: string;
  type?: string;
}

const metaCache = new Map<string, { meta: CinemetaMeta | null; at: number }>();
const aliasCache = new Map<string, { data: { title?: string; aliases: string[]; imdbId?: string; year?: number }; at: number }>();
const searchCache = new Map<string, { hit: CinemetaMeta | null; at: number }>();
const TTL_MS = 60 * 60 * 1000; // 1 hour memory cache
const ALIAS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hour alias cache

function pruneCinemetaCaches(): void {
  if (metaCache.size > 1000) metaCache.clear();
  if (aliasCache.size > 1000) aliasCache.clear();
  if (searchCache.size > 500) searchCache.clear();
}

export async function getCinemetaMeta(
  type: "movie" | "series",
  imdbId: string,
): Promise<CinemetaMeta | null> {
  const cacheKey = `${type}:${imdbId}`;
  const cached = metaCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return cached.meta;
  }

  try {
    const res = await fetch(`${CINEMETA_BASE}/meta/${type}/${imdbId}.json`, {
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      meta?: {
        id: string;
        name: string;
        year?: string;
        releaseInfo?: string;
        moviedb_id?: number;
        aliases?: string[];
      };
    };
    if (!data.meta) return null;

    const rawYear = data.meta.releaseInfo || data.meta.year;
    const yearMatch = rawYear?.match(/\b(19\d{2}|20\d{2})\b/);
    const parsedYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

    const meta: CinemetaMeta = {
      id: data.meta.id,
      imdbId,
      tmdbId: data.meta.moviedb_id ? String(data.meta.moviedb_id) : undefined,
      name: data.meta.name,
      aliases: Array.isArray(data.meta.aliases) ? data.meta.aliases : [],
      year: parsedYear,
      releaseInfo: data.meta.releaseInfo,
      type,
    };

    pruneCinemetaCaches();
    metaCache.set(cacheKey, { meta, at: Date.now() });
    return meta;
  } catch {
    return null;
  }
}

/**
 * Free zero-key IMDb suggestion lookup for fallback title & year verification.
 */
export async function getImdbSuggestionMeta(
  imdbId: string,
): Promise<{ title?: string; year?: number } | null> {
  if (!/^tt\d+$/i.test(imdbId)) return null;
  const cacheKey = `imdb-sugg:${imdbId}`;
  const cached = aliasCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ALIAS_TTL_MS) {
    return { title: cached.data.title, year: cached.data.year };
  }

  try {
    const ch = imdbId.charAt(0).toLowerCase();
    const res = await fetch(
      `https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(ch)}/${encodeURIComponent(imdbId)}.json`,
      { signal: AbortSignal.timeout(3_500) },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { d?: Array<{ id?: string; l?: string; y?: number }> };
    const hit = (json.d ?? []).find((item) => item.id?.toLowerCase() === imdbId.toLowerCase()) ?? json.d?.[0];
    if (!hit?.l) return null;

    aliasCache.set(cacheKey, {
      data: { title: hit.l, aliases: [], year: hit.y },
      at: Date.now(),
    });
    return { title: hit.l, year: hit.y };
  } catch {
    return null;
  }
}

/**
 * Zero-key Wikidata alias & cross-ID lookup (P345 IMDb, P4947 TMDB movie, P4983 TMDB TV)
 * resolving English/Bengali/Hindi alternate titles (e.g. "Mountains of the Moon" <-> "Chander Pahar").
 */
export async function getWikidataAliases(opts: {
  imdbId?: string;
  tmdbId?: string;
  type: "movie" | "series";
}): Promise<{ title?: string; aliases: string[]; imdbId?: string }> {
  const { imdbId, tmdbId, type } = opts;
  const cacheKey = `wd:${type}:${imdbId ?? ""}:${tmdbId ?? ""}`;
  const cached = aliasCache.get(cacheKey);
  if (cached && Date.now() - cached.at < ALIAS_TTL_MS) {
    return cached.data;
  }

  const empty = { aliases: [] as string[] };
  if (!imdbId && !tmdbId) return empty;

  try {
    const stmt = imdbId
      ? `haswbstatement:P345=${imdbId}`
      : `haswbstatement:${type === "series" ? "P4983" : "P4947"}=${tmdbId}`;

    const searchUrl = `${WIKIDATA_API}?action=query&list=search&srsearch=${encodeURIComponent(stmt)}&srlimit=1&format=json&utf8=1`;
    const searchRes = await fetch(searchUrl, {
      headers: { "User-Agent": "TorboxLibrarySyncAddon/2.1" },
      signal: AbortSignal.timeout(3_500),
    });
    if (!searchRes.ok) return empty;

    const searchJson = (await searchRes.json()) as {
      query?: { search?: Array<{ title?: string }> };
    };
    const qid = searchJson.query?.search?.[0]?.title;
    if (!qid) {
      aliasCache.set(cacheKey, { data: empty, at: Date.now() });
      return empty;
    }

    const entUrl = `${WIKIDATA_API}?action=wbgetentities&ids=${encodeURIComponent(qid)}&props=labels|aliases|claims&languages=en|hi|bn&format=json`;
    const entRes = await fetch(entUrl, {
      headers: { "User-Agent": "TorboxLibrarySyncAddon/2.1" },
      signal: AbortSignal.timeout(3_500),
    });
    if (!entRes.ok) return empty;

    const entJson = (await entRes.json()) as { entities?: Record<string, any> };
    const entity = entJson.entities?.[qid];
    if (!entity) return empty;

    const aliases = new Set<string>();
    const enLabel = entity.labels?.en?.value as string | undefined;
    if (enLabel) aliases.add(enLabel);
    for (const lang of ["en", "hi", "bn"]) {
      const lbl = entity.labels?.[lang]?.value as string | undefined;
      if (lbl) aliases.add(lbl);
      const list = entity.aliases?.[lang] as Array<{ value?: string }> | undefined;
      for (const a of list ?? []) {
        if (a.value) aliases.add(a.value);
      }
    }

    const wdImdb = entity.claims?.P345?.[0]?.mainsnak?.datavalue?.value as string | undefined;
    const result = {
      title: enLabel,
      aliases: Array.from(aliases),
      imdbId: wdImdb?.toLowerCase(),
    };

    pruneCinemetaCaches();
    aliasCache.set(cacheKey, { data: result, at: Date.now() });
    return result;
  } catch {
    return empty;
  }
}

export async function searchCinemeta(
  type: "movie" | "series",
  title: string,
  year?: number,
): Promise<CinemetaMeta | null> {
  const cacheKey = `${type}:${title}:${year ?? ""}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return cached.hit;
  }

  try {
    const url = `${CINEMETA_BASE}/catalog/${type}/top/search=${encodeURIComponent(title)}.json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      metas?: Array<{ id: string; name: string; year?: string; releaseInfo?: string }>;
    };
    const metas = data.metas ?? [];
    if (metas.length === 0) {
      searchCache.set(cacheKey, { hit: null, at: Date.now() });
      return null;
    }

    let pick = metas[0];
    if (year) {
      const match = metas.find((m) => {
        const yStr = m.releaseInfo || m.year || "";
        return yStr.includes(String(year));
      });
      if (match) pick = match;
    }

    const rawYear = pick.releaseInfo || pick.year;
    const yearMatch = rawYear?.match(/\b(19\d{2}|20\d{2})\b/);
    const parsedYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

    const hit: CinemetaMeta = {
      id: pick.id,
      imdbId: pick.id,
      name: pick.name,
      year: parsedYear,
      releaseInfo: pick.releaseInfo,
      type,
    };

    searchCache.set(cacheKey, { hit, at: Date.now() });
    return hit;
  } catch {
    return null;
  }
}
