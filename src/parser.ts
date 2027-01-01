/**
 * Interface representing structured metadata extracted from a raw release filename.
 */
export interface ParsedRelease {
  cleanTitle: string;
  year?: number;
  season?: number;
  episode?: number;
  episodeEnd?: number;
  isSeasonPack: boolean;
  resolution?: string;
  source?: string;
  codec?: string;
  bitDepth?: number;
  hdrFormats?: string[];
  audioFormats?: string[];
  channels?: string[];
  languages?: string[];
  audio?: string;
  group?: string;
  imdbId?: string;
  tmdbId?: string;
  tvdbId?: string;
}

export interface ExternalIds {
  imdbId?: string;
  tmdbId?: string;
  tvdbId?: string;
}

export function extractExternalIds(rawText: string): ExternalIds {
  if (!rawText) return {};
  const imdbMatch = rawText.match(/\b(tt\d{6,10})\b/i);
  const tmdbMatch = rawText.match(/\btmdb[-_:\s]+(\d{1,10})\b/i);
  const tvdbMatch = rawText.match(/\btvdb[-_:\s]+(\d{1,10})\b/i);
  return {
    imdbId: imdbMatch ? imdbMatch[1].toLowerCase() : undefined,
    tmdbId: tmdbMatch ? tmdbMatch[1] : undefined,
    tvdbId: tvdbMatch ? tvdbMatch[1] : undefined,
  };
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export interface FormatStreamDescriptionOptions {
  fileName: string;
  parsed: ParsedRelease;
  fileSize: number;
  folderSize?: number;
  source: string;
  seeders?: number;
  uploader?: string;
  matchBadge?: string;
}

/**
 * Resolves a clean display filename from raw paths or repeated folder structures
 * (e.g. "Movie.mkv/Movie.mkv" -> "Movie.mkv" or "Season.Pack/Show.S01E03.mkv" -> "Show.S01E03.mkv").
 */
export function extractCleanFileName(rawName: string): string {
  if (!rawName) return "";
  let decoded = rawName;
  if (/%[0-9a-f]{2}/i.test(decoded)) {
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      decoded = rawName;
    }
  }
  const normalized = decoded.replace(/\\/g, "/").trim();
  const segments = normalized.split("/").map((s) => s.trim()).filter(Boolean);
  if (segments.length === 0) return normalized;
  if (segments.length === 1) return segments[0];

  const last = segments[segments.length - 1];
  const secondLast = segments[segments.length - 2];

  // Case 1: Exact or case-insensitive duplicate (e.g. "Name.mkv/Name.mkv")
  if (last.toLowerCase() === secondLast.toLowerCase()) {
    return last;
  }

  // Case 2: One has extension, one does not (e.g. "Movie.2024/Movie.2024.mkv" or "Movie.2024.mkv/Movie.2024")
  const stripExt = (s: string) => s.replace(/\.[a-z0-9]{2,4}$/i, "");
  if (stripExt(last).toLowerCase() === stripExt(secondLast).toLowerCase()) {
    return last.includes(".") ? last : secondLast;
  }

  // Case 3: If the last segment is a recognized video file and not a trivial generic name (e.g. "feature.mp4", "1.mkv")
  const isGeneric = /^(video|movie|film|feature|sample|cd\d|disc\d|\d+)\.[a-z0-9]{2,4}$/i.test(last);
  if (!isGeneric && /\.(mkv|mp4|avi|mov|webm|m4v|ts|flv|wmv)$/i.test(last)) {
    return last;
  }

  // Case 4: If the last segment is generic, combine with parent folder name for context
  if (isGeneric && secondLast) {
    return `${secondLast} (${last})`;
  }

  return last;
}

/**
 * Formats multi-line dynamic stream description preserving standard layout.
 */
export function formatStreamDescription(opts: FormatStreamDescriptionOptions): string {
  const { fileName, parsed, fileSize, folderSize, source, seeders, uploader, matchBadge } = opts;
  const lines: string[] = [];

  // Line 1: {stream.name} - Clean redundant folder path prefixes
  const cleanName = extractCleanFileName(fileName);
  lines.push(cleanName);

  // Line 2: {if stream.quality}🎥 {stream.quality} {/if}{if stream.codec}🎞️ {stream.codec} {/if}{if stream.bit_depth} • {stream.bit_depth}-bit {/if}
  const line2Parts: string[] = [];
  if (parsed.source) {
    line2Parts.push(`🎥 ${parsed.source}`);
  }
  if (parsed.codec) {
    line2Parts.push(`🎞️ ${parsed.codec}`);
  }
  if (parsed.bitDepth) {
    line2Parts.push(`• ${parsed.bitDepth}-bit`);
  }
  if (line2Parts.length > 0) {
    lines.push(line2Parts.join(" "));
  }

  // Line 3: {if stream.hdr_formats}🎨 {stream.hdr_formats|join(' ')} {/if}{if stream.audio_formats} 🎧 {stream.audio_formats|join(' ')} {/if}{if stream.channels} 🔊 {stream.channels|join(' ')} {/if}
  const line3Parts: string[] = [];
  if (parsed.hdrFormats && parsed.hdrFormats.length > 0) {
    line3Parts.push(`🎨 ${parsed.hdrFormats.join(" ")}`);
  }
  if (parsed.audioFormats && parsed.audioFormats.length > 0) {
    line3Parts.push(`🎧 ${parsed.audioFormats.join(" ")}`);
  }
  if (parsed.channels && parsed.channels.length > 0) {
    line3Parts.push(`🔊 ${parsed.channels.join(" ")}`);
  }
  if (line3Parts.length > 0) {
    lines.push(line3Parts.join(" "));
  }

  // Line 4: {if stream.size > 0}📦 {stream.size|bytes}{if stream.folderSize > stream.size} / {stream.folderSize|bytes}{/if} {/if}{if stream.seeders > 0} {/if}
  if (fileSize > 0) {
    let sizeStr = `📦 ${formatBytes(fileSize)}`;
    if (folderSize && folderSize > fileSize) {
      sizeStr += ` / ${formatBytes(folderSize)}`;
    }
    if (seeders && seeders > 0) {
      sizeStr += `  🌱 ${seeders} seeders`;
    }
    lines.push(sizeStr);
  }

  // Line 5: {if stream.languages}🌐 {stream.languages|join(' | ')}{/if}
  if (parsed.languages && parsed.languages.length > 0) {
    lines.push(`🌐 ${parsed.languages.join(" | ")}`);
  }

  // Line 6: 🔗 {stream.source}{if stream.release_group} | 🏷️ {stream.release_group}{/if}{if stream.uploader} {/if}
  let line6 = `🔗 ${source}`;
  if (parsed.group) {
    line6 += ` | 🏷️ ${parsed.group}`;
  }
  if (uploader) {
    line6 += ` | 👤 ${uploader}`;
  }
  if (matchBadge) {
    line6 += ` | ${matchBadge}`;
  }
  lines.push(line6);

  return lines.join("\n");
}

const VIDEO_EXT = /\.(mkv|mp4|avi|mov|webm|m4v|ts|flv|wmv)$/i;

/**
 * Checks whether a filename represents a standard video container.
 */
export function isVideoFile(filename: string): boolean {
  return VIDEO_EXT.test(filename);
}

/**
 * Detects whether a file is a sample clip, trailer, featurette, subtitle, or junk file.
 */
export function isSampleOrJunk(filename: string, sizeBytes?: number): boolean {
  const lower = filename.toLowerCase();
  if (
    lower.includes("sample") ||
    lower.includes("trailer") ||
    lower.includes("featurette") ||
    lower.includes("bonus") ||
    lower.includes("promo") ||
    lower.endsWith(".nfo") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".srt") ||
    lower.endsWith(".sub") ||
    lower.endsWith(".ass") ||
    lower.endsWith(".vtt") ||
    lower.endsWith(".idx") ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp") ||
    lower.endsWith(".url") ||
    lower.endsWith(".lnk")
  ) {
    return true;
  }
  // Video files under 80 MB are almost always samples/intros
  if (sizeBytes !== undefined && sizeBytes > 0 && sizeBytes < 80 * 1024 * 1024) {
    return true;
  }
  return false;
}

/**
 * Normalizes a movie or TV show title for fuzzy comparison by removing punctuation,
 * converting Roman numerals to Arabic, stripping site/promo wrappers, and normalizing whitespace.
 */
export function normalizeTitle(title: string): string {
  if (!title) return "";
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/&(?:amp;)?/g, "and")
    .replace(/\bviii\b/gi, "8")
    .replace(/\bvii\b/gi, "7")
    .replace(/\bvi\b/gi, "6")
    .replace(/\biv\b/gi, "4")
    .replace(/\biii\b/gi, "3")
    .replace(/\bii\b/gi, "2")
    .replace(/\bv\b/gi, "5")
    .replace(/\bix\b/gi, "9")
    .replace(/\bx\b/gi, "10")
    .replace(/\bpart\s*(?:one|1)\b/gi, "1")
    .replace(/\bpart\s*(?:two|2)\b/gi, "2")
    .replace(/\bpart\s*(?:three|3)\b/gi, "3")
    .replace(/\bpart\s*(?:four|4)\b/gi, "4")
    .replace(/\bpart\s*(\d+)\b/gi, "$1")
    .replace(/\bchapter\s*(\d+)\b/gi, "$1")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractNumericTokens(normTitle: string): string[] {
  return normTitle
    .split(" ")
    .filter((tok) => /^\d{1,2}$/.test(tok));
}

/**
 * Compares two titles for semantic equivalence using normalization, strict sequel-number parity,
 * and token set overlap (never allowing "Paglu" to collide with "Paglu 2").
 */
export function titlesMatch(a: string, b: string): boolean {
  const normA = normalizeTitle(a);
  const normB = normalizeTitle(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const stripA = normA.replace(/^the\s+/, "");
  const stripB = normB.replace(/^the\s+/, "");
  if (stripA === stripB) return true;

  // Enforce strict sequel/installment number parity (e.g. "Paglu" != "Paglu 2", "Raktabeej" != "Raktabeej 2")
  const numsA = extractNumericTokens(stripA);
  const numsB = extractNumericTokens(stripB);
  if (numsA.join(",") !== numsB.join(",")) {
    return false;
  }

  // Token set overlap
  const wordsA = new Set(stripA.split(" ").filter((w) => w.length > 1 || /^\d$/.test(w)));
  const wordsB = new Set(stripB.split(" ").filter((w) => w.length > 1 || /^\d$/.test(w)));
  if (wordsA.size === 0 || wordsB.size === 0) return false;

  let overlap = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap++;
  }
  const ratioA = overlap / wordsA.size;
  const ratioB = overlap / wordsB.size;
  return ratioA >= 0.85 && ratioB >= 0.85;
}

/**
 * Strips common movie-site prefix/domain wrappers (e.g., "www.SkyPopMovies.in -", "[MTVCinemas]", "SkyMoviesHD -")
 * without touching the core title.
 */
function stripSitePrefixes(name: string): string {
  return name
    .replace(/^(?:www\.[a-z0-9-]+\.[a-z]{2,6}|[a-z0-9-]+movies?\.(?:com|in|net|org|xyz|info|cc|io))\s*[-_|:]+\s*/i, "")
    .replace(/^\[(?!(?:tt\d+|tmdb[-_:\s]+\d+|tvdb[-_:\s]+\d+|(?:19|20)\d{2}|2160p|1440p|1080p|720p|480p|4k)\b)[^\]]{2,48}\]\s*[-_:. ]*/i, "")
    .replace(/^(?:mtv\s*cinemas?|skypop(?:\s*movies?)?|skymovies\s*hd|mlwbd|bollyflix|hdhub4u|vegamovies)\s*[-_|:]+\s*/i, "")
    .trim();
}

/**
 * Deterministically parses a raw torrent or file name into structured release metadata
 * without requiring any external LLM or cloud API call.
 */
export function parseRelease(rawName: string): ParsedRelease {
  const cleanName = stripSitePrefixes(extractCleanFileName(rawName));
  const ids = extractExternalIds(rawName);

  // Preserve full normalized text for codec/audio/language extraction
  const fullNorm = cleanName
    .normalize("NFKC")
    .replace(/\.(mkv|mp4|avi|mov|webm|m4v|ts|flv|wmv)$/i, "")
    .replace(/[_\[\]\uFF5C|]/g, " ");

  let norm = cleanName
    .normalize("NFKC")
    .replace(/\[(?:tt\d+|tmdb[-_:\s]+\d+|tvdb[-_:\s]+\d+)[^\]]*\]/gi, " ")
    .replace(/\[([^\]]+)\]/g, " $1 ")
    .replace(/\.(mkv|mp4|avi|mov|webm|m4v|ts|flv|wmv)$/i, "")
    .replace(/[_\uFF5C|]/g, " ");

  // Match Season and Episode: e.g. S01E03, S01.E03, S1E3, S01E01-E03, 1x03
  const seMatch =
    norm.match(/\bs(\d{1,2})[._\s-]*e(\d{1,3})(?:[-_~eE]+(\d{1,3}))?/i) ||
    norm.match(/\b(\d{1,2})x(\d{1,3})(?:[-_~xX]+(\d{1,3}))?/i);

  let season = seMatch ? parseInt(seMatch[1], 10) : undefined;
  let episode = seMatch ? parseInt(seMatch[2], 10) : undefined;
  let episodeEnd = seMatch && seMatch[3] ? parseInt(seMatch[3], 10) : undefined;

  // Check Season Pack if not an individual episode (guards against "Ocean's 11" false positives)
  const sPackMatch = !seMatch
    ? norm.match(/(?<![\u2019'])(?:\bseason[._\s-]*(\d{1,2})|\bs0([1-9])|\bs(\d{1,2})(?=[._\s-]*(?:complete|pack|batch|dvd|bd|bluray|web|2160|1440|1080|720|x264|x265|hevc|av1)))\b/i)
    : null;
  const isSeasonPack = !!sPackMatch && !episode;
  if (isSeasonPack && sPackMatch) {
    season = parseInt(sPackMatch[1] || sPackMatch[2] || sPackMatch[3], 10);
  }

  // Fallback episode delimiter for anime/DDL files (e.g. "Show - 05 [1080p]", "Show.Ep05.1080p")
  // Never steals movie sequels like "Mission: Impossible - 2 (2000)"
  const hasLikelyReleaseYear = /(?:^|[\s.(])(19\d{2}|20\d{2})(?:[\s.)]|$)/.test(cleanName);
  const looseEpMatch =
    !seMatch && !sPackMatch && !hasLikelyReleaseYear
      ? norm.match(/(?:\s[-–—]\s*(0\d|\d{2,3})(?=\s|\(|$)|\b(?:ep|episode)[._\s-]*0?(\d{1,3})\b)/i)
      : null;
  if (looseEpMatch && !episode) {
    episode = parseInt(looseEpMatch[1] || looseEpMatch[2], 10);
    if (!season) season = 1;
  }

  // Match Release Year while protecting numeric movie titles like "1917 (2019)" or "Blade Runner 2049 (2017)"
  const maxValidYear = new Date().getUTCFullYear() + 2;
  const yearMatches = [...norm.matchAll(/\b(19\d{2}|20\d{2})\b(?!p\b)/gi)]
    .map((m) => ({
      token: m[1],
      val: parseInt(m[1], 10),
      index: m.index ?? -1,
    }))
    .filter((m) => m.index >= 0 && m.val >= 1920 && m.val <= maxValidYear);

  let selectedYear: { token: string; val: number; index: number } | undefined;
  const nonLeadingYears = yearMatches.filter((m) => m.index > 0);
  if (nonLeadingYears.length > 0) {
    // Prefer a year token wrapped in (...) or immediately followed by quality/source/codec/language tokens, else the last non-leading year
    const tailYear = nonLeadingYears.find((m) => {
      const charBefore = cleanName.charAt(m.index - 1);
      const after = norm.slice(m.index + m.token.length);
      return (
        charBefore === "(" ||
        /^\s*[)\]]?\s*(?:[._-]|\b)(?:2160p|4k|uhd|1440p|2k|qhd|1080p|720p|480p|remux|bluray|bdrip|brrip|web|hdrip|hdtv|dvdrip|x265|x264|hevc|av1|hindi|bengali|bangla|english|dual|multi|esub)/i.test(
          after,
        )
      );
    });
    selectedYear = tailYear ?? nonLeadingYears[nonLeadingYears.length - 1];
  }
  const year = selectedYear?.val;

  // Match Resolution (including 1440p / 2K / QHD and sub-720p SD formats)
  const resMatch =
    norm.match(/\b(2160p|4k|uhd|1440p|2k|qhd|1080p|1080i|720p|576p|540p|480p|360p|240p|144p)\b/i) ||
    norm.match(/\b(sd)\b(?!r)/i);
  let resolution: string | undefined;
  if (resMatch) {
    const rawRes = resMatch[1].toLowerCase();
    if (rawRes.includes("2160") || rawRes === "4k" || rawRes === "uhd") {
      resolution = "4K";
    } else if (rawRes === "2k" || rawRes === "qhd") {
      resolution = "1440p";
    } else if (rawRes === "sd") {
      resolution = "480p";
    } else {
      resolution = rawRes;
    }
  }

  // Match Source
  const sourceMatch = norm.match(
    /\b(remux|bluray|bdrip|brrip|web[-_ .]?dl|webrip|hdrip|hdtv|dvdrip|camrip|hdcam|telesync|telecine|hdts|hdtc|predvd(?:rip)?|dvdscr|screener|cam|ts|tc)\b/i,
  );
  let source: string | undefined;
  if (/\bremux\b/i.test(norm)) source = "REMUX";
  else if (/\b(?:bluray|bdrip|brrip)\b/i.test(norm)) source = "BluRay";
  else if (/\bwebrip\b/i.test(norm)) source = "WEBRip";
  else if (/\bweb[-_ .]?dl\b/i.test(norm)) source = "WEB-DL";
  else if (/\bhdrip\b/i.test(norm)) source = "HDRip";
  else if (/\bhdtv\b/i.test(norm)) source = "HDTV";
  else if (/\bdvdrip\b/i.test(norm)) source = "DVDRip";
  else if (/\b(?:camrip|hdcam|telesync|telecine|hdts|hdtc|predvd(?:rip)?|dvdscr|screener|cam|ts|tc)\b/i.test(norm)) {
    source = "CAM";
  }

  // Match Codec
  const codecMatch = norm.match(/\b(x265|h\.?265|hevc|x264|h\.?264|avc|av1|xvid)\b/i);
  let codec: string | undefined;
  if (/x265|h\.?265|hevc/i.test(norm)) codec = "x265";
  else if (/x264|h\.?264|avc/i.test(norm)) codec = "x264";
  else if (/\bav1\b/i.test(norm)) codec = "AV1";
  else if (/xvid/i.test(norm)) codec = "XviD";

  // Match Bit Depth
  let bitDepth: number | undefined;
  if (/\b(10-?bits?|10b)\b/i.test(fullNorm)) bitDepth = 10;
  else if (/\b(12-?bits?|12b)\b/i.test(fullNorm)) bitDepth = 12;
  else if (/\b(8-?bits?|8b)\b/i.test(fullNorm)) bitDepth = 8;

  // Match HDR Formats
  const hdrFormats: string[] = [];
  if (/\b(dv|dovi|dolby\s*vision)\b/i.test(fullNorm)) hdrFormats.push("DV");
  if (/\b(hdr10\+|hdr10plus)\b/i.test(fullNorm)) hdrFormats.push("HDR10+");
  else if (/\bhdr10\b/i.test(fullNorm)) hdrFormats.push("HDR10");
  else if (/\bhdr\b/i.test(fullNorm)) hdrFormats.push("HDR");
  if (/\bhlg\b/i.test(fullNorm)) hdrFormats.push("HLG");

  // Match Audio Formats
  const audioFormats: string[] = [];
  if (/(?:^|\b)(atmos|dolby\s*atmos)\b/i.test(fullNorm)) audioFormats.push("Dolby Atmos");
  if (/(?:^|\b)truehd\b/i.test(fullNorm)) audioFormats.push("TrueHD");
  if (/(?:^|\b)(ddp|eac3|dd\+)/i.test(fullNorm)) audioFormats.push("DDP");
  else if (/(?:^|\b)(ac3|dd)(?:$|\b|\d)/i.test(fullNorm)) audioFormats.push("AC3");
  if (/(?:^|\b)(dts-?hd\s*ma)\b/i.test(fullNorm)) audioFormats.push("DTS-HD MA");
  else if (/(?:^|\b)dts-?hd\b/i.test(fullNorm)) audioFormats.push("DTS-HD");
  else if (/(?:^|\b)dts\b/i.test(fullNorm)) audioFormats.push("DTS");
  if (/(?:^|\b)aac/i.test(fullNorm)) audioFormats.push("AAC");
  if (/(?:^|\b)flac\b/i.test(fullNorm)) audioFormats.push("FLAC");
  if (/(?:^|\b)opus/i.test(fullNorm)) audioFormats.push("Opus");

  let audio: string | undefined;
  if (audioFormats.length > 0) audio = audioFormats.join(" ");

  // Match Audio Channels (supports Opus2.0, AAC2.0, DDP5.1, etc.)
  const channels: string[] = [];
  const chanMatch = fullNorm.match(/(?:ddp|ac3|dts|aac|opus|dd\+)?\s*(7[ ._]1|5[ ._]1|2[ ._]0)\b/i);
  if (chanMatch) {
    channels.push(chanMatch[1].replace(/[ ._]/, "."));
  }

  // Uploader junk delimiters when year/resolution is missing
  const siteNoiseMatch = norm.match(
    /\b(?:full\s+movie|bangla\s+movie|bengali\s+movie|hindi\s+movie|new\s+bangla|dual\s+audio|bengali|bangla)\b/i,
  );

  // Title: everything before the earliest delimiter (year, season, episode, resolution, source, codec, or promo phrase)
  const cutTokens = [
    selectedYear ? selectedYear.token : null,
    seMatch ? seMatch[0] : null,
    sPackMatch ? sPackMatch[0] : null,
    looseEpMatch ? looseEpMatch[0] : null,
    resMatch ? resMatch[0] : null,
    sourceMatch ? sourceMatch[0] : null,
    codecMatch ? codecMatch[0] : null,
    siteNoiseMatch ? siteNoiseMatch[0] : null,
  ].filter(Boolean) as string[];

  let firstCutIndex = norm.length;
  if (selectedYear && selectedYear.index < firstCutIndex) {
    firstCutIndex = selectedYear.index;
  }
  for (const t of cutTokens) {
    const idx = norm.indexOf(t);
    if (idx !== -1 && idx < firstCutIndex) {
      firstCutIndex = idx;
    }
  }

  const titlePart = norm.substring(0, firstCutIndex);
  const metaTail = fullNorm.substring(Math.min(firstCutIndex, fullNorm.length));
  const cleanTitle = titlePart
    .replace(/[^\x20-\x7E]+/g, " ")
    .replace(/[._\-()\[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Match Languages (full words anywhere + ISO/scene codes strictly inside post-title metadata)
  const langSet = new Set<string>();
  const addLang = (label: string) => { langSet.add(label); };
  if (/\b(bengali|bangla|ben|bng)\b/i.test(fullNorm)) addLang("Bengali");
  if (/\b(hindi|hin)\b/i.test(fullNorm)) addLang("Hindi");
  if (/\b(english|eng)\b/i.test(fullNorm)) addLang("English");
  if (/\b(tamil|tam)\b/i.test(fullNorm)) addLang("Tamil");
  if (/\b(telugu|tel)\b/i.test(fullNorm)) addLang("Telugu");
  if (/\b(malayalam|mal)\b/i.test(fullNorm)) addLang("Malayalam");
  if (/\b(kannada|kan)\b/i.test(fullNorm)) addLang("Kannada");
  if (/\b(spanish|espanol|spa)\b/i.test(fullNorm)) addLang("Spanish");
  if (/\b(french|vff|vfi|fre|fra)\b/i.test(fullNorm)) addLang("French");
  if (/\b(german|ger|deu)\b/i.test(fullNorm)) addLang("German");
  if (/\b(italian|ita)\b/i.test(fullNorm)) addLang("Italian");
  if (/\b(japanese|jpn)\b/i.test(fullNorm)) addLang("Japanese");
  if (/\b(korean|kor)\b/i.test(fullNorm)) addLang("Korean");

  // Two-letter uppercase/hyphenated track lists in release metadata (e.g. HI-TA-TE.LiNE-ENG)
  const shortLangMap: Record<string, string> = {
    HI: "Hindi",
    TA: "Tamil",
    TE: "Telugu",
    BN: "Bengali",
    EN: "English",
    ML: "Malayalam",
    KN: "Kannada",
  };
  for (const tokMatch of metaTail.matchAll(/(?:^|[.\s-])(HI|TA|TE|BN|EN|ML|KN)(?=[.\s-]|$)/g)) {
    const mapped = shortLangMap[tokMatch[1]];
    if (mapped) addLang(mapped);
  }
  if (/\b(dual\s*audio|dual)\b/i.test(fullNorm)) addLang("Dual Audio");
  if (/\b(multi\s*audio|multi)\b/i.test(fullNorm)) addLang("Multi Audio");
  const languages = Array.from(langSet);

  // Release Group (e.g. -DupurMatinee, -FLUX, -HDHub4u.Ag)
  const strippedExtName = cleanName.replace(/\.(mkv|mp4|avi|mov|webm|m4v|ts|flv|wmv)$/i, "");
  const groupMatch = strippedExtName.match(/[-_]([a-zA-Z0-9]+(?:\.[a-zA-Z0-9]{2,6})?)$/);
  const groupCandidate = groupMatch ? groupMatch[1] : undefined;
  const group =
    groupCandidate && !/^(?:1080p|720p|480p|2160p|4k|x264|x265|hevc|av1|aac|ac3|ddp|eng|hin|tam|tel|ben|line|esub)$/i.test(groupCandidate)
      ? groupCandidate
      : undefined;

  return {
    cleanTitle,
    year,
    season,
    episode,
    episodeEnd,
    isSeasonPack,
    resolution,
    source,
    codec,
    bitDepth,
    hdrFormats,
    audioFormats,
    channels,
    languages,
    audio,
    group,
    imdbId: ids.imdbId,
    tmdbId: ids.tmdbId,
    tvdbId: ids.tvdbId,
  };
}

/**
 * Matches whether a specific file within a torrent or season pack corresponds to a target
 * season and episode number (supporting SxxExx, 1x03, multi-episode spans like S01E01-E02, and season directories).
 */
export function matchEpisodeInFile(
  filePath: string,
  targetSeason: number,
  targetEpisode: number,
): boolean {
  const norm = filePath.replace(/\\/g, "/");

  // 1. SxxExx and multi-episode spans: S01E01-E02, S01E01-02, S01E01_E02, S01E01.E02, S01E01+E02
  const seMatches = [
    ...norm.matchAll(
      /s(\d{1,2})[._\s-]*e(\d{1,3})(?:(?:[._\s-]*[-+~&_][._\s-]*|\.e|e)(?:s\d{1,2})?[eE]?(\d{1,3}))?/gi,
    ),
  ];
  for (const m of seMatches) {
    const s = parseInt(m[1], 10);
    const eStart = parseInt(m[2], 10);
    const eEnd = m[3] ? parseInt(m[3], 10) : eStart;
    if (s === targetSeason && targetEpisode >= eStart && targetEpisode <= eEnd) {
      return true;
    }
  }

  // 2. 1x03 and multi-episode spans: 1x01-02, 1x01-1x02
  const xMatches = [
    ...norm.matchAll(
      /(\d{1,2})x(\d{1,3})(?:[._\s-]*[-+~&][._\s-]*(?:(?:\d{1,2})x)?(\d{1,3}))?/gi,
    ),
  ];
  for (const m of xMatches) {
    const s = parseInt(m[1], 10);
    const eStart = parseInt(m[2], 10);
    const eEnd = m[3] ? parseInt(m[3], 10) : eStart;
    if (s === targetSeason && targetEpisode >= eStart && targetEpisode <= eEnd) {
      return true;
    }
  }

  // 3. Season in directory path + episode or episode span in filename
  const hasSeasonInPath = new RegExp(
    `(?:season|s)[._\\/ -]*0?${targetSeason}(?![0-9])`,
    "i",
  ).test(norm);

  if (hasSeasonInPath) {
    const baseName = norm.split("/").pop() || norm;

    // Multi-episode range in basename: e.g. Ep 01-02, 01-02.mkv, Episode 1-3
    const rangeMatches = [
      ...baseName.matchAll(
        /(?:^|[._ -]|ep|episode)0?(\d{1,3})[._\s-]*[-+~&][._\s-]*(?:(?:ep|episode)[._\s-]*)?0?(\d{1,3})(?=[._ -]|\.[a-z0-9]+$)/gi,
      ),
    ];
    for (const m of rangeMatches) {
      const eStart = parseInt(m[1], 10);
      const eEnd = parseInt(m[2], 10);
      if (targetEpisode >= eStart && targetEpisode <= eEnd) {
        return true;
      }
    }

    const epMatches = [
      ...baseName.matchAll(/(?:^|[._ -]|ep|episode)0?(\d{1,3})(?=[._ -]|\.[a-z0-9]+$)/gi),
    ];
    for (const m of epMatches) {
      if (parseInt(m[1], 10) === targetEpisode) {
        return true;
      }
    }
  }

  // 4. Season-1 episode fallback (e.g. "Show.E05.1080p.mkv", "Show - 05 [1080p].mkv", "Ep 05")
  const hasExplicitOtherSeason = /\b(?:s|season)[._\s-]*0?([2-9]|\d{2})\b/i.test(norm);
  if (targetSeason === 1 && !hasExplicitOtherSeason) {
    const baseName = (norm.split("/").pop() || norm)
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\b(2160p|1440p|1080p|720p|480p|576p|x264|x265|h\.?264|h\.?265|10bit|5\.1|7\.1|2\.0)\b/gi, " ");
    const eOnlyMatches = [
      ...baseName.matchAll(/(?:^|[._\s-])(?:ep?|episode)[._\s-]*0?(\d{1,3})(?=[._\s-]|\.[a-z0-9]+$)/gi),
      ...baseName.matchAll(/\s[-–—]\s*0?(\d{1,3})(?=\s|\(|\[|[._-]|\.[a-z0-9]+$)/g),
    ];
    for (const m of eOnlyMatches) {
      if (parseInt(m[1], 10) === targetEpisode) {
        return true;
      }
    }
  }

  return false;
}
