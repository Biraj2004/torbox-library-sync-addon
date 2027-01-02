import express, { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { Manifest, Stream } from "stremio-addon-sdk";
import {
  getMyList,
  canForceRefresh,
  isItemReady,
  getCandidateReleaseEntries,
  pickMainMovieFile,
  matchTorboxFileForEpisode,
  requestDirectDownloadUrl,
  editTorrentTags,
  hasTag,
  mergeTags,
  testTorboxKey,
  TorBoxFile,
  TorBoxMediaType,
  TorBoxTorrent,
} from "./torbox";
import {
  parseRelease,
  ParsedRelease,
  titlesMatch,
  normalizeTitle,
  extractExternalIds,
  formatStreamDescription,
  extractCleanFileName,
} from "./parser";
import {
  getCinemetaMeta,
  getImdbSuggestionMeta,
  getWikidataAliases,
  CinemetaMeta,
} from "./cinemeta";
import { getMDBListById, testMDBListKey } from "./mdblist";
import { testTVDBKey } from "./tvdb";
import {
  AddonConfig,
  ADDON_NAME,
  buildConfigureViewStatus,
  decodeConfig,
  encryptConfig,
  getDefaultConfig,
} from "./config";
import { configurePage } from "./configure";
import { renderErrorPage } from "./errorPage";

function buildManifest(configured: boolean): Manifest {
  const manifest: Manifest = {
    id: "org.torbox.librarysync",
    version: "2.1.0",
    name: ADDON_NAME,
    description:
      "Instant personal TorBox cloud streamer for Stremio and Nuvio. Plays your cached Torrents, Web Downloads, and Usenet media with multi-signal metadata matching.",
    logo: "https://torbox-library-sync-addon.vercel.app/logo.png",
    background: "https://torbox-library-sync-addon.vercel.app/addon-background.png",
    catalogs: [],
    resources: ["stream"],
    types: ["movie", "series"],
    idPrefixes: ["tt", "tmdb:"],
    behaviorHints: {
      configurable: true,
      configurationRequired: !configured,
    },
  };
  return manifest;
}

// In-flight tag persistence set to prevent duplicate API calls
const inFlightTagging = new Set<string>();

// Lightweight sliding-window rate limiter for /api/ endpoints
const apiRateHits = new Map<string, { count: number; resetAt: number }>();

function checkApiRateLimit(req: Request, maxPerMin: number): boolean {
  const forwarded = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim();
  const ip = forwarded || req.ip || "local";
  const bucket = `${req.path}:${ip}`;
  const now = Date.now();
  const entry = apiRateHits.get(bucket);
  if (!entry || now >= entry.resetAt) {
    if (apiRateHits.size > 2000) apiRateHits.clear();
    apiRateHits.set(bucket, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxPerMin) return false;
  entry.count++;
  return true;
}

async function persistImdbTag(
  torboxApiKey: string,
  torrent: TorBoxTorrent,
  imdbId: string,
): Promise<void> {
  if (!/^tt\d+$/i.test(imdbId)) return;
  const key = `${torrent.mediaType || "torrent"}:${torrent.id}:${imdbId}`;
  if (hasTag(torrent, imdbId) || inFlightTagging.has(key)) return;

  inFlightTagging.add(key);
  try {
    const updatedTags = mergeTags(torrent, imdbId);
    await editTorrentTags(torboxApiKey, torrent.id, updatedTags, torrent.mediaType);
    torrent.tags = updatedTags;
  } catch {
    console.error(`Failed to auto-tag item ${torrent.id}`);
  } finally {
    inFlightTagging.delete(key);
  }
}

interface ParsedRequestId {
  imdbId?: string;
  tmdbId?: string;
  season?: number;
  episode?: number;
}

function parseStreamRequestId(rawId: string): ParsedRequestId {
  if (rawId.startsWith("tmdb:")) {
    // Format: tmdb:245188 or tmdb:245188:1:3
    const parts = rawId.split(":");
    return {
      tmdbId: parts[1] && /^\d+$/.test(parts[1]) ? parts[1] : undefined,
      season: parts[2] ? parseInt(parts[2], 10) : undefined,
      episode: parts[3] ? parseInt(parts[3], 10) : undefined,
    };
  }
  // Format: tt2113735 or tt2113735:1:3
  const parts = rawId.split(":");
  return {
    imdbId: parts[0] && /^tt\d+$/i.test(parts[0]) ? parts[0].toLowerCase() : undefined,
    season: parts[1] ? parseInt(parts[1], 10) : undefined,
    episode: parts[2] ? parseInt(parts[2], 10) : undefined,
  };
}

async function resolveMetadata(
  config: AddonConfig,
  type: "movie" | "series",
  reqIds: ParsedRequestId,
): Promise<CinemetaMeta | null> {
  let meta: CinemetaMeta | null = null;
  const aliases = new Set<string>();
  let resolvedImdb = reqIds.imdbId;
  let resolvedTmdb = reqIds.tmdbId;

  // 1. Primary Cinemeta lookup if IMDb ID is available
  if (resolvedImdb) {
    meta = await getCinemetaMeta(type, resolvedImdb);
    if (meta?.name) aliases.add(meta.name);
    for (const a of meta?.aliases ?? []) aliases.add(a);
    if (meta?.tmdbId && !resolvedTmdb) resolvedTmdb = meta.tmdbId;
  }

  // 2. MDBList exact ID lookup (?i= or ?tm=) when key is provided (resolves original_title + tmdb->imdb)
  if (config.mdblistApiKey) {
    const mdb = await getMDBListById(config.mdblistApiKey, type, {
      imdbId: resolvedImdb,
      tmdbId: resolvedTmdb,
    });
    if (mdb?.title) {
      aliases.add(mdb.title);
      if (mdb.originalTitle) aliases.add(mdb.originalTitle);
      if (mdb.imdbid && !resolvedImdb) resolvedImdb = mdb.imdbid.toLowerCase();
      if (mdb.tmdbid && !resolvedTmdb) resolvedTmdb = String(mdb.tmdbid);
      if (!meta) {
        meta = {
          id: resolvedImdb ?? `tmdb:${resolvedTmdb}`,
          imdbId: resolvedImdb,
          tmdbId: resolvedTmdb,
          name: mdb.title,
          year: mdb.year,
          type,
        };
      }
    }
  }

  // 3. Free IMDb suggestion fallback when Cinemeta missed
  if (!meta && resolvedImdb) {
    const sugg = await getImdbSuggestionMeta(resolvedImdb);
    if (sugg?.title) {
      aliases.add(sugg.title);
      meta = {
        id: resolvedImdb,
        imdbId: resolvedImdb,
        tmdbId: resolvedTmdb,
        name: sugg.title,
        year: sugg.year,
        type,
      };
    }
  }

  // 4. Wikidata zero-key lookup for tmdb: requests (resolves IMDb ID + en/hi/bn aliases)
  if (!meta && resolvedTmdb) {
    const wd = await getWikidataAliases({ tmdbId: resolvedTmdb, type });
    if (wd.imdbId && !resolvedImdb) {
      resolvedImdb = wd.imdbId;
      const cm = await getCinemetaMeta(type, resolvedImdb);
      if (cm) {
        meta = cm;
        aliases.add(cm.name);
      }
    }
    if (!meta && wd.title) {
      meta = {
        id: resolvedImdb ?? `tmdb:${resolvedTmdb}`,
        imdbId: resolvedImdb,
        tmdbId: resolvedTmdb,
        name: wd.title,
        type,
      };
    }
    for (const a of wd.aliases) aliases.add(a);
  }

  if (!meta) return null;
  meta.imdbId = resolvedImdb ?? meta.imdbId;
  meta.tmdbId = resolvedTmdb ?? meta.tmdbId;
  meta.aliases = Array.from(aliases);
  return meta;
}

type MatchTier = "verified-id" | "high" | "yearless-exact";

interface MatchedTorrent {
  torrent: TorBoxTorrent;
  tier: MatchTier;
  matchedFile?: TorBoxFile;
}

async function matchTorBoxLibrary(
  config: AddonConfig,
  torrents: TorBoxTorrent[],
  type: "movie" | "series",
  reqIds: ParsedRequestId,
): Promise<MatchedTorrent[]> {
  const readyItems = torrents.filter(isItemReady);
  if (readyItems.length === 0) return [];

  const matchedMap = new Map<string, MatchedTorrent>();
  const recordMatch = (torrent: TorBoxTorrent, tier: MatchTier, matchedFile?: TorBoxFile) => {
    const k = `${torrent.mediaType}:${torrent.id}`;
    if (!matchedMap.has(k)) {
      matchedMap.set(k, { torrent, tier, matchedFile });
    }
  };

  // Tier 1: Direct Cloud Tag or Embedded Filename IDs ([tt2113735], [tmdb-245188])
  const unmatched: TorBoxTorrent[] = [];
  for (const t of readyItems) {
    const candidates = getCandidateReleaseEntries(t);
    const hasCloudTag =
      (reqIds.imdbId && hasTag(t, reqIds.imdbId)) ||
      (reqIds.tmdbId && (hasTag(t, `tmdb:${reqIds.tmdbId}`) || hasTag(t, `tmdb-${reqIds.tmdbId}`)));

    let matchedIdFile: TorBoxFile | undefined;
    let hasEmbeddedId = false;
    for (const entry of candidates) {
      const ids = extractExternalIds(entry.raw);
      if (
        (reqIds.imdbId && ids.imdbId === reqIds.imdbId) ||
        (reqIds.tmdbId && ids.tmdbId === reqIds.tmdbId)
      ) {
        hasEmbeddedId = true;
        matchedIdFile = entry.file;
        break;
      }
    }

    if (hasCloudTag || hasEmbeddedId) {
      if (type === "series" && reqIds.season !== undefined && reqIds.episode !== undefined) {
        if (matchTorboxFileForEpisode(t, reqIds.season, reqIds.episode)) {
          recordMatch(t, "verified-id");
        }
      } else {
        recordMatch(t, "verified-id", matchedIdFile);
      }
    } else {
      unmatched.push(t);
    }
  }

  if (unmatched.length === 0) {
    return Array.from(matchedMap.values());
  }

  // Resolve primary metadata + cross-mapped IDs
  const targetMeta = await resolveMetadata(config, type, reqIds);
  if (!targetMeta) {
    return Array.from(matchedMap.values());
  }

  // Also check cross-mapped IMDb/TMDB IDs discovered during metadata resolution
  const stillUnmatched: TorBoxTorrent[] = [];
  for (const t of unmatched) {
    const candidates = getCandidateReleaseEntries(t);
    const crossTag =
      (targetMeta.imdbId && hasTag(t, targetMeta.imdbId)) ||
      (targetMeta.tmdbId &&
        (hasTag(t, `tmdb:${targetMeta.tmdbId}`) || hasTag(t, `tmdb-${targetMeta.tmdbId}`)));
    const crossEntry = candidates.find((entry) => {
      const ids = extractExternalIds(entry.raw);
      return (
        (targetMeta.imdbId && ids.imdbId === targetMeta.imdbId) ||
        (targetMeta.tmdbId && ids.tmdbId === targetMeta.tmdbId)
      );
    });

    if (crossTag || crossEntry) {
      if (type === "series" && reqIds.season !== undefined && reqIds.episode !== undefined) {
        if (matchTorboxFileForEpisode(t, reqIds.season, reqIds.episode)) {
          recordMatch(t, "verified-id");
        }
      } else {
        recordMatch(t, "verified-id", crossEntry?.file);
      }
    } else {
      stillUnmatched.push(t);
    }
  }

  if (stillUnmatched.length === 0) {
    return Array.from(matchedMap.values());
  }

  const runCandidateMatch = (items: TorBoxTorrent[], candidateTitles: string[]): TorBoxTorrent[] => {
    const remaining: TorBoxTorrent[] = [];
    for (const t of items) {
      const candidates = getCandidateReleaseEntries(t);
      let matchedTier: MatchTier | null = null;
      let matchedCandidateFile: TorBoxFile | undefined;

      for (const entry of candidates) {
        const parsed = parseRelease(entry.raw);
        if (!parsed.cleanTitle) continue;

        // Guard: Never match an explicit episode file as a standalone movie
        if (type === "movie" && parsed.season !== undefined && parsed.episode !== undefined) {
          continue;
        }

        const titleHit = candidateTitles.some((ref) => titlesMatch(parsed.cleanTitle, ref));
        if (!titleHit) continue;

        if (type === "movie") {
          if (parsed.year && targetMeta.year) {
            if (Math.abs(parsed.year - targetMeta.year) > 1) {
              continue;
            }
            matchedTier = "high";
            matchedCandidateFile = entry.file;
            break;
          }
          // Yearless filename: only accept exact normalized equality (>=5 chars) to prevent bad renames
          const normParsed = normalizeTitle(parsed.cleanTitle);
          const exactHit =
            normParsed.length >= 5 &&
            candidateTitles.some((ref) => normalizeTitle(ref) === normParsed);
          if (exactHit) {
            matchedTier = "yearless-exact";
            matchedCandidateFile = entry.file;
            break;
          }
        } else if (reqIds.season !== undefined && reqIds.episode !== undefined) {
          if (matchTorboxFileForEpisode(t, reqIds.season, reqIds.episode)) {
            matchedTier = parsed.year && targetMeta.year ? "high" : "yearless-exact";
            break;
          }
        }
      }

      if (matchedTier) {
        recordMatch(t, matchedTier, matchedCandidateFile);
        // Only auto-tag in TorBox when confidence is high (verified year + title parity)
        if (matchedTier === "high" && targetMeta.imdbId) {
          persistImdbTag(config.torboxApiKey, t, targetMeta.imdbId);
        }
      } else {
        remaining.push(t);
      }
    }
    return remaining;
  };

  // Pass 1: Cinemeta + MDBList titles
  const initialTitles = Array.from(new Set([targetMeta.name, ...(targetMeta.aliases ?? [])])).filter(Boolean);
  const afterPrimary = runCandidateMatch(stillUnmatched, initialTitles);

  // Pass 2 (only when unmatched items remain): Fetch free Wikidata en/hi/bn aliases (e.g. "Sonar Kella" <-> "The Golden Fortress")
  if (afterPrimary.length > 0 && (targetMeta.imdbId || targetMeta.tmdbId)) {
    const wd = await getWikidataAliases({
      imdbId: targetMeta.imdbId,
      tmdbId: targetMeta.tmdbId,
      type,
    });
    const extraAliases = wd.aliases.filter((a) => !initialTitles.includes(a));
    if (extraAliases.length > 0) {
      runCandidateMatch(afterPrimary, extraAliases);
    }
  }

  return Array.from(matchedMap.values());
}

function resolveBaseOrigin(req: Request): string {
  const protoHeader = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim();
  const rawHost =
    (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ||
    req.get("host") ||
    "";
  const safeHost = /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost) ? rawHost : "";
  const proto = protoHeader === "http" || protoHeader === "https" ? protoHeader : req.protocol || "https";
  return safeHost ? `${proto}://${safeHost}` : "https://torbox-library-sync-addon.vercel.app";
}

function isSameOriginWriteRequest(req: Request): boolean {
  const fetchSite = req.headers["sec-fetch-site"];
  if (typeof fetchSite === "string" && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.trim().length > 0) {
    return origin === resolveBaseOrigin(req);
  }
  return true;
}

function buildPlayProxyUrl(
  baseOrigin: string,
  configSegment: string | undefined,
  mediaType: TorBoxMediaType,
  itemId: number,
  fileId: number,
): string {
  const cleanOrigin = baseOrigin.replace(/\/+$/, "");
  const prefix = configSegment ? `/${encodeURIComponent(configSegment)}` : "";
  return `${cleanOrigin}${prefix}/play/${mediaType}/${itemId}/${fileId}`;
}

interface StreamSortRank {
  watchable: number;
  cached: number;
  seadex: number;
  resolution: number;
  quality: number;
  size: number;
  expressionScore: number;
  visualTag: number;
  bitrateEstimate: number;
  audioTag: number;
  language: number;
}

const MATCH_TIER_SCORE: Record<MatchTier, number> = {
  "verified-id": 30,
  high: 20,
  "yearless-exact": 10,
};

const BLOCKED_LOW_RESOLUTIONS = new Set(["576p", "540p", "480p", "360p", "240p", "144p", "sd"]);

function isResolutionAllowed(res?: string): boolean {
  if (!res) return true;
  return !BLOCKED_LOW_RESOLUTIONS.has(res.toLowerCase());
}

function rankResolution(res?: string): number {
  switch (res) {
    case "4K": return 5;
    case "1440p": return 4;
    case "1080p":
    case "1080i": return 3;
    case "720p": return 2;
    default: return 1;
  }
}

function rankQuality(source?: string): number {
  switch (source) {
    case "REMUX": return 7;
    case "BluRay": return 6;
    case "WEB-DL": return 5;
    case "WEBRip": return 4;
    case "HDRip": return 3;
    case "HDTV":
    case "DVDRip": return 2;
    case "CAM": return 0;
    default: return 1;
  }
}

function rankVisualTag(parsed: ParsedRelease): number {
  const hdr = new Set(parsed.hdrFormats ?? []);
  let score = 0;
  if (hdr.has("DV")) score += 40;
  if (hdr.has("HDR10+")) score += 30;
  else if (hdr.has("HDR10")) score += 20;
  else if (hdr.has("HDR")) score += 15;
  if (hdr.has("HLG")) score += 10;
  return score;
}

function rankAudioTag(parsed: ParsedRelease): number {
  const audio = new Set(parsed.audioFormats ?? []);
  let score = 0;
  if (audio.has("Dolby Atmos")) score += 40;
  if (audio.has("TrueHD")) score += 35;
  if (audio.has("DTS-HD MA")) score += 30;
  if (audio.has("DTS-HD")) score += 26;
  if (audio.has("DDP")) score += 20;
  if (audio.has("DTS")) score += 18;
  if (audio.has("FLAC")) score += 16;
  if (audio.has("AC3")) score += 12;
  if (audio.has("Opus") || audio.has("AAC")) score += 8;

  const ch = parsed.channels?.[0];
  if (ch === "7.1") score += 6;
  else if (ch === "5.1") score += 4;
  else if (ch === "2.0") score += 1;
  return score;
}

function computeStreamSortRank(
  cleanFileName: string,
  parsed: ParsedRelease,
  resolution: string,
  tier: MatchTier,
  fileSize: number,
  tags?: string[],
): StreamSortRank {
  const isSeadex =
    /\bseadex\b/i.test(cleanFileName) ||
    (tags ?? []).some((t) => /\bseadex\b/i.test(t))
      ? 1
      : 0;
  const codecScore =
    parsed.codec === "x265" || parsed.codec === "AV1" ? 3 : parsed.codec === "x264" ? 2 : 0;
  const bitScore = parsed.bitDepth === 10 || parsed.bitDepth === 12 ? 2 : 0;
  const langScore =
    (parsed.languages?.length ?? 0) +
    (parsed.languages?.some((l) => l === "Multi Audio" || l === "Dual Audio") ? 1 : 0);

  return {
    watchable: parsed.source === "CAM" ? 0 : 1,
    cached: 1,
    seadex: isSeadex,
    resolution: rankResolution(resolution),
    quality: rankQuality(parsed.source),
    size: fileSize || 0,
    expressionScore: MATCH_TIER_SCORE[tier] + codecScore + bitScore,
    visualTag: rankVisualTag(parsed),
    bitrateEstimate: fileSize || 0,
    audioTag: rankAudioTag(parsed),
    language: langScore,
  };
}

function compareStreamRanks(a: StreamSortRank, b: StreamSortRank): number {
  return (
    b.watchable - a.watchable ||
    b.cached - a.cached ||
    b.seadex - a.seadex ||
    b.resolution - a.resolution ||
    b.quality - a.quality ||
    b.size - a.size ||
    b.expressionScore - a.expressionScore ||
    b.visualTag - a.visualTag ||
    b.bitrateEstimate - a.bitrateEstimate ||
    b.audioTag - a.audioTag ||
    b.language - a.language
  );
}

function buildSortedStreamEntry(opts: {
  torrent: TorBoxTorrent;
  file: TorBoxFile;
  rawFileName: string;
  tier: MatchTier;
  baseOrigin: string;
  configSegment?: string;
  bingieTag: string;
}): { stream: Stream; rank: StreamSortRank } | null {
  const { torrent, file, rawFileName, tier, baseOrigin, configSegment, bingieTag } = opts;
  const cleanFileName = extractCleanFileName(rawFileName);
  const parsed = parseRelease(cleanFileName);
  const parentParsed = parseRelease(torrent.name);
  const explicitResolution = parsed.resolution || parentParsed.resolution;
  if (!isResolutionAllowed(explicitResolution)) {
    return null;
  }
  const resolution = explicitResolution || "1080p";

  const typeBadge =
    torrent.mediaType === "webdl" ? "WebDL" : torrent.mediaType === "usenet" ? "Usenet" : "";
  const streamName = typeBadge
    ? `TorBox ${typeBadge} [${resolution}] • ⚡⚡ Cached`
    : `TorBox [${resolution}] • ⚡⚡ Cached`;

  const sourceLabel =
    torrent.mediaType === "webdl"
      ? "TorBox WebDL"
      : torrent.mediaType === "usenet"
        ? "TorBox Usenet"
        : "TorBox Torrent";

  const effectiveParsed: ParsedRelease = {
    ...parentParsed,
    ...parsed,
    source: parsed.source || parentParsed.source,
    codec: parsed.codec || parentParsed.codec,
    bitDepth: parsed.bitDepth ?? parentParsed.bitDepth,
    hdrFormats: (parsed.hdrFormats?.length ? parsed.hdrFormats : parentParsed.hdrFormats) ?? [],
    audioFormats:
      (parsed.audioFormats?.length ? parsed.audioFormats : parentParsed.audioFormats) ?? [],
    channels: (parsed.channels?.length ? parsed.channels : parentParsed.channels) ?? [],
    languages: (parsed.languages?.length ? parsed.languages : parentParsed.languages) ?? [],
    group: parsed.group || parentParsed.group,
  };

  const streamDescription = formatStreamDescription({
    fileName: cleanFileName,
    parsed: effectiveParsed,
    fileSize: file.size,
    folderSize: torrent.size,
    source: sourceLabel,
  });

  const isWebReady =
    /\.(mp4|webm)$/i.test(cleanFileName) &&
    !/\b(hevc|x265|dts|truehd|atmos)\b/i.test(cleanFileName);

  const isEpisode = bingieTag.includes("-s");

  return {
    rank: computeStreamSortRank(
      cleanFileName,
      effectiveParsed,
      resolution,
      tier,
      file.size,
      torrent.tags,
    ),
    stream: {
      name: streamName,
      title: streamDescription,
      url: buildPlayProxyUrl(baseOrigin, configSegment, torrent.mediaType, torrent.id, file.id),
      behaviorHints: {
        notWebReady: !isWebReady,
        filename: cleanFileName,
        ...(isEpisode ? { bingieGroup: bingieTag } : {}),
        group: bingieTag,
      } as any,
    },
  };
}

async function handleStream(
  config: AddonConfig,
  type: string,
  id: string,
  baseOrigin: string,
  configSegment?: string,
): Promise<{ streams: Stream[]; cacheMaxAge?: number }> {
  if (type !== "movie" && type !== "series") {
    return { streams: [] };
  }

  const reqIds = parseStreamRequestId(id);
  if (!reqIds.imdbId && !reqIds.tmdbId) {
    return { streams: [] };
  }

  // Fetch user's active TorBox cloud storage (Torrents + WebDL + Usenet)
  let torrents = await getMyList(config.torboxApiKey, false);
  let matched = await matchTorBoxLibrary(
    config,
    torrents,
    type as "movie" | "series",
    reqIds,
  );

  // If 0 matches, bypass TorBox server cache once (30s cooldown) so brand-new WebDL/PixelDrain links resolve immediately
  if (matched.length === 0 && canForceRefresh(config.torboxApiKey)) {
    torrents = await getMyList(config.torboxApiKey, true);
    matched = await matchTorBoxLibrary(
      config,
      torrents,
      type as "movie" | "series",
      reqIds,
    );
  }

  if (matched.length === 0) {
    return { streams: [], cacheMaxAge: 15 };
  }

  const unsortedStreams: Array<{ stream: Stream; rank: StreamSortRank }> = [];

  for (const { torrent, tier, matchedFile } of matched) {
    if (type === "movie") {
      const file = matchedFile ?? pickMainMovieFile(torrent);
      if (!file) continue;

      const entry = buildSortedStreamEntry({
        torrent,
        file,
        rawFileName: file.short_name || file.name || torrent.name,
        tier,
        baseOrigin,
        configSegment,
        bingieTag: `torbox-${torrent.mediaType || "torrent"}-${torrent.id}`,
      });
      if (entry) unsortedStreams.push(entry);
    } else if (type === "series" && reqIds.season !== undefined && reqIds.episode !== undefined) {
      const file = matchTorboxFileForEpisode(torrent, reqIds.season, reqIds.episode);
      if (!file) continue;

      const sNum = String(reqIds.season).padStart(2, "0");
      const eNum = String(reqIds.episode).padStart(2, "0");
      const entry = buildSortedStreamEntry({
        torrent,
        file,
        rawFileName: file.short_name || file.name || `${torrent.name} S${sNum}E${eNum}`,
        tier,
        baseOrigin,
        configSegment,
        bingieTag: `torbox-${torrent.mediaType || "torrent"}-${torrent.id}-s${sNum}`,
      });
      if (entry) unsortedStreams.push(entry);
    }
  }

  unsortedStreams.sort((a, b) => compareStreamRanks(a.rank, b.rank));

  return {
    streams: unsortedStreams.map((item) => item.stream),
    cacheMaxAge: 20,
  };
}

const app = express();
app.disable("x-powered-by");

// Normalize Vercel serverless rewritten paths
app.use((req, _res, next) => {
  const orig =
    (req.headers["x-vercel-matched-path"] as string) ||
    (req.headers["x-matched-path"] as string);

  if (orig && orig !== "/api" && req.url.startsWith("/api")) {
    req.url = orig;
  } else if (req.url.startsWith("/api/")) {
    if (!req.url.startsWith("/api/test-key") && !req.url.startsWith("/api/encrypt-config")) {
      req.url = req.url.slice(4);
    }
  } else if (req.url === "/api" || req.url === "/api/") {
    req.url = "/";
  }
  next();
});

app.use(express.json({ limit: "16kb" }));

// Apply security and anti-caching headers before static or API routes.
app.use((req, res, next) => {
  const isSensitiveApi =
    req.path.startsWith("/api/test-key") || req.path.startsWith("/api/encrypt-config");
  if (!isSensitiveApi) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "*");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!/\.(?:png|svg|ico|webmanifest)$/i.test(req.path)) {
    res.setHeader(
      "Cache-Control",
      "private, no-store, no-cache, must-revalidate, max-age=0"
    );
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  } else {
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  }
  next();
});

// Robust public directory resolution supporting ts-node, compiled dist, and Vercel serverless
const candidatePublicDirs = [
  path.join(process.cwd(), "public"),
  path.resolve(__dirname, "../../public"),
  path.resolve(__dirname, "../public"),
  path.join(process.cwd(), "dist/public"),
];
const publicDir = candidatePublicDirs.find((dir) => fs.existsSync(dir)) || path.join(process.cwd(), "public");

app.use(express.static(publicDir, {
  index: false,
  setHeaders: (res, filePath) => {
    if (/\.(?:png|svg|ico|webmanifest)$/i.test(filePath)) {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    }
  },
}));

// Explicit high-priority asset routes with correct MIME types
app.get("/favicon.svg", (_req, res) => {
  res.type("image/svg+xml").sendFile(path.join(publicDir, "favicon.svg"), { cacheControl: false });
});

app.get("/favicon.ico", (_req, res) => {
  const icoPath = path.join(publicDir, "favicon.ico");
  if (fs.existsSync(icoPath)) {
    res.sendFile(icoPath, { cacheControl: false });
  } else {
    res.type("image/svg+xml").sendFile(path.join(publicDir, "favicon.svg"), { cacheControl: false });
  }
});

app.get("/logo.svg", (_req, res) => {
  res.type("image/svg+xml").sendFile(path.join(publicDir, "logo.svg"), { cacheControl: false });
});

app.get("/site.webmanifest", (_req, res) => {
  res.type("application/manifest+json").sendFile(path.join(publicDir, "site.webmanifest"), { cacheControl: false });
});

app.get("/robots.txt", (_req, res) => {
  res.type("text/plain").sendFile(path.join(publicDir, "robots.txt"));
});

app.get("/sitemap.xml", (_req, res) => {
  res.type("application/xml").sendFile(path.join(publicDir, "sitemap.xml"));
});

// Forward subpath icon requests
app.get("/:config/favicon.ico", (_req, res) => res.redirect("/favicon.ico"));
app.get("/:config/favicon.svg", (_req, res) => res.redirect("/favicon.svg"));
app.get("/:config/logo.svg", (_req, res) => res.redirect("/logo.svg"));
app.get("/:config/logo.png", (_req, res) => res.redirect("/logo.png"));
app.get("/:config/addon-background.png", (_req, res) => res.redirect("/addon-background.png"));
app.get("/:config/og-image.png", (_req, res) => res.redirect("/og-image.png"));

app.get("/", (_req, res) => res.redirect(301, "/configure"));

app.get("/configure", (_req, res) => {
  const defaultCfg = getDefaultConfig();
  res.type("html").send(configurePage(buildConfigureViewStatus(defaultCfg)));
});

// Endpoint to live-test API keys (TorBox, MDBList, TVDB) via same-origin POST (never URLs)
app.post("/api/test-key", async (req, res) => {
  if (!isSameOriginWriteRequest(req)) {
    res.status(403).json({ valid: false, error: "Cross-origin requests are not allowed" });
    return;
  }
  if (!checkApiRateLimit(req, 25)) {
    res.status(429).json({ valid: false, error: "Rate limit exceeded. Try again shortly." });
    return;
  }
  const { apiKey, token, service = "torbox" } = req.body || {};
  let targetKey = "";

  if (typeof apiKey === "string" && apiKey.trim()) {
    targetKey = apiKey.trim();
  } else if (typeof token === "string" && token.trim()) {
    const decoded = decodeConfig(token.trim());
    if (decoded) {
      if (service === "torbox") targetKey = decoded.torboxApiKey;
      else if (service === "mdblist") targetKey = decoded.mdblistApiKey || "";
      else if (service === "tvdb") targetKey = decoded.tvdbApiKey || "";
    }
  }

  if (!targetKey) {
    res.status(400).json({ valid: false, error: "Missing or invalid API key" });
    return;
  }

  const cleanKey = targetKey.trim();

  if (service === "torbox") {
    const result = await testTorboxKey(cleanKey);
    res.json({ valid: result.valid, plan: result.plan, error: result.error });
  } else if (service === "mdblist") {
    const result = await testMDBListKey(cleanKey);
    res.json({ valid: result.valid, error: result.error });
  } else if (service === "tvdb") {
    const result = await testTVDBKey(cleanKey);
    res.json({ valid: result.valid, error: result.error });
  } else {
    res.status(400).json({ valid: false, error: "Unknown service provider" });
  }
});

// Endpoint to dynamically encrypt user configuration into a server-sealed HKDF + AES-256-GCM AAD token (enc3_)
app.post("/api/encrypt-config", (req, res) => {
  if (!isSameOriginWriteRequest(req)) {
    res.status(403).json({ error: "Cross-origin requests are not allowed" });
    return;
  }
  if (!checkApiRateLimit(req, 40)) {
    res.status(429).json({ error: "Rate limit exceeded. Try again shortly." });
    return;
  }
  const { torboxApiKey, mdblistApiKey, tvdbApiKey } = req.body || {};
  if (!torboxApiKey || typeof torboxApiKey !== "string" || !torboxApiKey.trim()) {
    res.status(400).json({ error: "Missing TorBox API key" });
    return;
  }
  const token = encryptConfig({
    torboxApiKey: torboxApiKey.trim(),
    mdblistApiKey: typeof mdblistApiKey === "string" ? mdblistApiKey.trim() || undefined : undefined,
    tvdbApiKey: typeof tvdbApiKey === "string" ? tvdbApiKey.trim() || undefined : undefined,
  });
  res.json({ token });
});

async function handlePlayRedirect(config: AddonConfig, req: Request, res: Response): Promise<void> {
  const { mediaType, itemId, fileId } = req.params;
  if (mediaType !== "torrent" && mediaType !== "webdl" && mediaType !== "usenet") {
    res.status(400).json({ error: "Invalid media type" });
    return;
  }
  const numItemId = Number(itemId);
  const numFileId = Number(fileId);
  if (!Number.isSafeInteger(numItemId) || numItemId <= 0 || !Number.isSafeInteger(numFileId) || numFileId < 0) {
    res.status(400).json({ error: "Invalid file identifier" });
    return;
  }
  const cdnUrl = await requestDirectDownloadUrl(config.torboxApiKey, numItemId, numFileId, mediaType);
  if (!cdnUrl) {
    res.status(502).json({ error: "Failed to resolve TorBox download link" });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.redirect(302, cdnUrl);
}

// Root manifest endpoint
app.get("/manifest.json", (_req, res) => {
  const defaultCfg = getDefaultConfig();
  res.json(buildManifest(!!defaultCfg));
});

// Root playback redirect for self-hosted instances using .env (master key never exposed in URLs)
app.get("/play/:mediaType/:itemId/:fileId", async (req, res) => {
  const defaultCfg = getDefaultConfig();
  if (!defaultCfg) {
    res.status(403).json({ error: "Addon not configured" });
    return;
  }
  await handlePlayRedirect(defaultCfg, req, res);
});

// Root stream endpoint for self-hosted instances using .env
app.get("/stream/:type/:id.json", async (req, res) => {
  const defaultCfg = getDefaultConfig();
  if (!defaultCfg) {
    res.json({ streams: [] });
    return;
  }
  try {
    const result = await handleStream(defaultCfg, req.params.type, req.params.id, resolveBaseOrigin(req));
    res.json(result);
  } catch {
    console.error("Default stream handler error");
    res.json({ streams: [] });
  }
});

function prefersJsonResponse(req: Request): boolean {
  const accept = req.headers.accept ?? "";
  if (req.xhr || req.path.startsWith("/api/") || accept.includes("application/json")) {
    return true;
  }
  return req.path.endsWith(".json") && !accept.includes("text/html");
}

// Config-scoped middleware for multi-tenant deployments
function withConfig(req: Request, res: Response, next: NextFunction): void {
  const config = decodeConfig(req.params.config);
  if (!config) {
    if (prefersJsonResponse(req)) {
      res.status(400).json({ error: "Invalid or missing addon configuration." });
      return;
    }
    res.status(400).type("html").send(
      renderErrorPage({
        statusCode: 400,
        title: "Invalid Configuration",
        message: "The addon configuration token in your URL is invalid or malformed. Return to the configuration page to generate a fresh link.",
        path: req.originalUrl || req.path,
      })
    );
    return;
  }
  res.locals.config = config as AddonConfig;
  next();
}

app.get("/:config/configure", (req, res) => {
  res.type("html").send(configurePage(buildConfigureViewStatus(decodeConfig(req.params.config))));
});

app.get("/:config/manifest.json", withConfig, (_req, res) => {
  res.json(buildManifest(true));
});

app.get("/:config/play/:mediaType/:itemId/:fileId", withConfig, async (req, res) => {
  const config = res.locals.config as AddonConfig;
  await handlePlayRedirect(config, req, res);
});

app.get("/:config/stream/:type/:id.json", withConfig, async (req, res) => {
  const config = res.locals.config as AddonConfig;
  try {
    const result = await handleStream(
      config,
      req.params.type,
      req.params.id,
      resolveBaseOrigin(req),
      req.params.config,
    );
    res.json(result);
  } catch {
    console.error("Stream handler error");
    res.json({ streams: [] });
  }
});

// 501 Handler for unsupported Stremio addon resources (this addon only implements manifest + stream + play)
function sendNotImplemented(req: Request, res: Response): void {
  if (prefersJsonResponse(req)) {
    res.status(501).json({
      error: "Not Implemented",
      message: "This addon provides personal cloud streams only and does not implement catalog, meta, or subtitles resources.",
      path: req.path,
    });
    return;
  }

  res.status(501).type("html").send(
    renderErrorPage({
      statusCode: 501,
      title: "Resource Not Implemented",
      message: "Torbox Library Sync provides personal cloud stream playback only. Catalog, metadata, and subtitle resources are handled by dedicated addons like UnifiedMeta or Dupur Matinee.",
      path: req.originalUrl || req.path,
    })
  );
}

app.all(["/catalog/*", "/meta/*", "/subtitles/*", "/:config/catalog/*", "/:config/meta/*", "/:config/subtitles/*"], (req: Request, res: Response) => {
  sendNotImplemented(req, res);
});

// 404 Handler for all unknown routes
app.use((req: Request, res: Response) => {
  if (prefersJsonResponse(req)) {
    res.status(404).json({ error: "Not Found", path: req.path });
    return;
  }

  res.status(404).type("html").send(
    renderErrorPage({
      statusCode: 404,
      title: "Page Not Found",
      message: "The requested route does not exist on this server. Check your link or return to the configuration page below.",
      path: req.originalUrl || req.path,
    })
  );
});

// Global 500 error handler
app.use((_err: unknown, req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled server error");
  if (prefersJsonResponse(req)) {
    res.status(500).json({ error: "Internal Server Error" });
    return;
  }

  res.status(500).type("html").send(
    renderErrorPage({
      statusCode: 500,
      title: "Internal Server Error",
      message: "An unexpected error occurred while processing your request. Please try again or return to the configuration page.",
      path: req.originalUrl || req.path,
    })
  );
});

export default app;
