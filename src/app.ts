import express, { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { Manifest, Stream } from "stremio-addon-sdk";
import {
  getMyList,
  pickMainMovieFile,
  matchTorboxFileForEpisode,
  requestDirectDownloadUrl,
  formatBytes,
  editTorrentTags,
  hasTag,
  mergeTags,
  testTorboxKey,
  TorBoxMediaType,
  TorBoxTorrent,
} from "./torbox";
import { parseRelease, titlesMatch, formatStreamDescription, extractCleanFileName } from "./parser";
import { getCinemetaMeta, CinemetaMeta } from "./cinemeta";
import { searchMDBList, testMDBListKey } from "./mdblist";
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
    version: "2.0.0",
    name: ADDON_NAME,
    description:
      "Instant personal TorBox cloud streamer for Stremio and Nuvio. Plays your cached movies and TV series with accurate metadata matching.",
    logo: "https://torbox-library-sync-addon.vercel.app/logo.svg",
    background: "https://torbox-library-sync-addon.vercel.app/logo.svg",
    catalogs: [],
    resources: ["stream"],
    types: ["movie", "series"],
    idPrefixes: ["tt"],
    behaviorHints: {
      configurable: true,
      configurationRequired: !configured,
    },
  };
  return manifest;
}

// In-flight tag persistence set to prevent duplicate API calls
const inFlightTagging = new Set<string>();

async function persistImdbTag(
  torboxApiKey: string,
  torrent: TorBoxTorrent,
  imdbId: string,
): Promise<void> {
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

async function resolveMetadata(
  config: AddonConfig,
  type: "movie" | "series",
  imdbId: string,
): Promise<CinemetaMeta | null> {
  // 1. Cinemeta lookup (instant, free)
  const meta = await getCinemetaMeta(type, imdbId);
  if (meta) return meta;

  // 2. MDBList fallback if user provided API key or env key
  if (config.mdblistApiKey) {
    const mdb = await searchMDBList(config.mdblistApiKey, type, imdbId);
    if (mdb && mdb.title) {
      return {
        id: imdbId,
        name: mdb.title,
        year: mdb.year,
        type,
      };
    }
  }

  return null;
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

  // Parse ID: movies are "tt1234567", series are "tt1234567:season:episode"
  const parts = id.split(":");
  const imdbId = parts[0];
  const season = parts[1] ? parseInt(parts[1], 10) : undefined;
  const episode = parts[2] ? parseInt(parts[2], 10) : undefined;

  if (!imdbId.startsWith("tt")) {
    return { streams: [] };
  }

  // Fetch user's active TorBox torrents
  const torrents = await getMyList(config.torboxApiKey);
  if (torrents.length === 0) {
    return { streams: [], cacheMaxAge: 15 };
  }

  // 1. Direct tag matches (0ms ultra-fast path)
  const directlyTagged = torrents.filter((t) => hasTag(t, imdbId));

  // 2. If not all matched via tags, resolve metadata for title matching
  let targetMeta: CinemetaMeta | null = null;
  const matchedTorrents: TorBoxTorrent[] = [...directlyTagged];

  // Look through untagged torrents
  const untagged = torrents.filter((t) => !hasTag(t, imdbId));
  if (untagged.length > 0) {
    targetMeta = await resolveMetadata(config, type as "movie" | "series", imdbId);

    if (targetMeta) {
      for (const t of untagged) {
        const parsed = parseRelease(t.name);
        if (!parsed.cleanTitle) continue;

        const isTitleMatch = titlesMatch(parsed.cleanTitle, targetMeta.name);
        if (!isTitleMatch) continue;

        if (type === "movie") {
          // Check year proximity if both present
          if (
            parsed.year &&
            targetMeta.year &&
            Math.abs(parsed.year - targetMeta.year) > 1
          ) {
            continue;
          }
          matchedTorrents.push(t);
          // Auto-tag in TorBox for instantaneous next lookup
          persistImdbTag(config.torboxApiKey, t, imdbId);
        } else if (type === "series" && season !== undefined && episode !== undefined) {
          // For series: check if torrent is season pack or contains matching episode file
          const hasMatchingFile = matchTorboxFileForEpisode(t, season, episode);
          if (hasMatchingFile) {
            matchedTorrents.push(t);
            persistImdbTag(config.torboxApiKey, t, imdbId);
          }
        }
      }
    }
  }

  // Deduplicate matched torrents
  const uniqueTorrents = Array.from(new Set(matchedTorrents));

  // Build stream objects
  const streams: Stream[] = [];

  for (const torrent of uniqueTorrents) {
    if (type === "movie") {
      const file = pickMainMovieFile(torrent);
      if (!file) continue;

      const rawFileName = file.short_name || file.name || torrent.name;
      const cleanFileName = extractCleanFileName(rawFileName);
      const parsed = parseRelease(cleanFileName);
      const resolution = parsed.resolution || "1080p";

      const typeBadge =
        torrent.mediaType === "webdl" ? "WebDL" : torrent.mediaType === "usenet" ? "Usenet" : "";
      const streamName = typeBadge
        ? `TorBox ${typeBadge} [${resolution}]`
        : `TorBox [${resolution}]`;

      const sourceLabel =
        torrent.mediaType === "webdl"
          ? "TorBox WebDL"
          : torrent.mediaType === "usenet"
            ? "TorBox Usenet"
            : "TorBox Torrent";

      const streamDescription = formatStreamDescription({
        fileName: cleanFileName,
        parsed,
        fileSize: file.size,
        folderSize: torrent.size,
        source: sourceLabel,
      });

      const isWebReady =
        /\.(mp4|webm)$/i.test(cleanFileName) &&
        !/\b(hevc|x265|dts|truehd|atmos)\b/i.test(cleanFileName);

      streams.push({
        name: streamName,
        title: streamDescription,
        url: buildPlayProxyUrl(baseOrigin, configSegment, torrent.mediaType, torrent.id, file.id),
        behaviorHints: {
          notWebReady: !isWebReady,
          filename: cleanFileName,
          group: `torbox-${torrent.mediaType || "torrent"}-${torrent.id}`,
        } as any,
      });
    } else if (type === "series" && season !== undefined && episode !== undefined) {
      const file = matchTorboxFileForEpisode(torrent, season, episode);
      if (!file) continue;

      const sNum = String(season).padStart(2, "0");
      const eNum = String(episode).padStart(2, "0");
      const rawFileName = file.short_name || file.name || `${torrent.name} S${sNum}E${eNum}`;
      const cleanFileName = extractCleanFileName(rawFileName);
      const parsed = parseRelease(cleanFileName);
      const resolution = parsed.resolution || "1080p";

      const typeBadge =
        torrent.mediaType === "webdl" ? "WebDL" : torrent.mediaType === "usenet" ? "Usenet" : "";
      const streamName = typeBadge
        ? `TorBox ${typeBadge} [${resolution}]`
        : `TorBox [${resolution}]`;

      const sourceLabel =
        torrent.mediaType === "webdl"
          ? "TorBox WebDL"
          : torrent.mediaType === "usenet"
            ? "TorBox Usenet"
            : "TorBox Torrent";

      const streamDescription = formatStreamDescription({
        fileName: cleanFileName,
        parsed,
        fileSize: file.size,
        folderSize: torrent.size,
        source: sourceLabel,
      });

      const isWebReady =
        /\.(mp4|webm)$/i.test(cleanFileName) &&
        !/\b(hevc|x265|dts|truehd|atmos)\b/i.test(cleanFileName);

      const bingieTag = `torbox-${torrent.mediaType || "torrent"}-${torrent.id}-s${sNum}`;

      streams.push({
        name: streamName,
        title: streamDescription,
        url: buildPlayProxyUrl(baseOrigin, configSegment, torrent.mediaType, torrent.id, file.id),
        behaviorHints: {
          notWebReady: !isWebReady,
          filename: cleanFileName,
          bingieGroup: bingieTag,
          group: bingieTag,
        } as any,
      });
    }
  }

  return {
    streams,
    cacheMaxAge: 20, // 20s cache so newly added TorBox media arrives almost immediately
  };
}

const app = express();

// Normalize Vercel serverless rewritten paths
app.use((req, _res, next) => {
  const orig =
    (req.headers["x-vercel-matched-path"] as string) ||
    (req.headers["x-matched-path"] as string);

  if (orig && orig !== "/api" && req.url.startsWith("/api")) {
    req.url = orig;
  } else if (req.url.startsWith("/api/")) {
    // Keep actual API endpoints intact, strip /api from rewritten page/manifest routes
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
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!/\.(?:png|svg|ico|webmanifest)$/i.test(req.path)) {
    res.setHeader(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
    );
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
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

app.use(express.static(publicDir, { index: false }));

// Explicit high-priority asset routes with correct MIME types
app.get("/favicon.svg", (_req, res) => {
  res.type("image/svg+xml").sendFile(path.join(publicDir, "favicon.svg"));
});

app.get("/favicon.ico", (_req, res) => {
  const icoPath = path.join(publicDir, "favicon.ico");
  if (fs.existsSync(icoPath)) {
    res.sendFile(icoPath);
  } else {
    res.type("image/svg+xml").sendFile(path.join(publicDir, "favicon.svg"));
  }
});

app.get("/logo.svg", (_req, res) => {
  res.type("image/svg+xml").sendFile(path.join(publicDir, "logo.svg"));
});

app.get("/site.webmanifest", (_req, res) => {
  res.type("application/manifest+json").sendFile(path.join(publicDir, "site.webmanifest"));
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

// Endpoint to dynamically encrypt user configuration into a server-sealed HKDF + AES-256-GCM token
app.post("/api/encrypt-config", (req, res) => {
  if (!isSameOriginWriteRequest(req)) {
    res.status(403).json({ error: "Cross-origin requests are not allowed" });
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

// Config-scoped middleware for multi-tenant deployments
function withConfig(req: Request, res: Response, next: NextFunction): void {
  const config = decodeConfig(req.params.config);
  if (!config) {
    const isJson =
      req.xhr ||
      req.path.endsWith(".json") ||
      (req.headers.accept && req.headers.accept.includes("application/json"));
    if (isJson) {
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

// 404 Handler for all unknown routes
app.use((req: Request, res: Response) => {
  const isJson =
    req.xhr ||
    req.path.endsWith(".json") ||
    req.path.startsWith("/api/") ||
    (req.headers.accept && req.headers.accept.includes("application/json"));

  if (isJson) {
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
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled server error:", err);
  const isJson =
    req.xhr ||
    req.path.endsWith(".json") ||
    req.path.startsWith("/api/") ||
    (req.headers.accept && req.headers.accept.includes("application/json"));

  if (isJson) {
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
