import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import crypto from "node:crypto";
import { createRequire } from "node:module";

process.env.ENCRYPTION_KEY = "test-encryption-key-must-stay-strictly-server-side-64chars";
process.env.TORBOX_API_KEY = "tb-super-secret-env-key-do-not-leak";

const require = createRequire(import.meta.url);
const { encryptConfig, decryptConfig, decodeConfig } = require("../dist/src/config.js");
const { parseRelease, titlesMatch, extractExternalIds } = require("../dist/src/parser.js");
const appMod = require("../dist/src/app.js");
const app = appMod.default ?? appMod;

function makeLegacyV2Token(cfg) {
  const key = Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(process.env.ENCRYPTION_KEY, "utf8"),
      Buffer.from("torbox-library-sync-hkdf-salt-v2", "utf8"),
      Buffer.from("torbox-library-sync-config-seal-v2", "utf8"),
      32,
    ),
  );
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(cfg), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return "enc2_" + Buffer.concat([Buffer.from([2]), iv, tag, encrypted]).toString("base64url");
}

function withServer(fn) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.listen(0, "127.0.0.1", async () => {
      const addr = server.address();
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      try {
        await fn(baseUrl);
        server.close(() => resolve());
      } catch (err) {
        server.close(() => reject(err));
      }
    });
  });
}

test("enc3_ HKDF + AAD sealing round-trips, preserves legacy enc2_, and rejects plaintext", () => {
  const token = encryptConfig({ torboxApiKey: "tb-user-key-999", mdblistApiKey: "mdb-123" });
  assert.ok(token.startsWith("enc3_"));
  assert.ok(!token.includes("tb-user-key-999"));
  const decoded = decryptConfig(token);
  assert.equal(decoded?.torboxApiKey, "tb-user-key-999");
  assert.equal(decoded?.mdblistApiKey, "mdb-123");

  // Tampered AAD or version prefix must fail
  assert.equal(decryptConfig("enc2_" + token.slice(5)), null);

  // Backward compatibility: real legacy enc2_ link must still decode
  const legacyV2 = makeLegacyV2Token({ torboxApiKey: "tb-old-user-111" });
  const decLegacy = decodeConfig(legacyV2);
  assert.equal(decLegacy?.torboxApiKey, "tb-old-user-111");

  // Plaintext base64url JSON must be rejected when ENCRYPTION_KEY is set
  const rawLegacy = Buffer.from(JSON.stringify({ torboxApiKey: "tb-user-key-999" })).toString("base64url");
  assert.equal(decodeConfig(rawLegacy), null);
});

test("parser handles 1440p DupurMatinee releases, site prefixes, embedded IDs, and sequel guard", () => {
  const p = parseRelease("Paglu.2011.1440p.WEB-DL.Bengali.AV1.Opus2.0-DupurMatinee.mkv");
  assert.equal(p.cleanTitle, "Paglu");
  assert.equal(p.year, 2011);
  assert.equal(p.resolution, "1440p");
  assert.equal(p.codec, "AV1");
  assert.deepEqual(p.audioFormats, ["Opus"]);
  assert.deepEqual(p.channels, ["2.0"]);
  assert.deepEqual(p.languages, ["Bengali"]);
  assert.equal(p.group, "DupurMatinee");

  const siteWrapped = parseRelease("[MTVCinemas.in] - Paglu (2011) Bengali 1080p HDRip [tt2113735].mkv");
  assert.equal(siteWrapped.cleanTitle, "Paglu");
  assert.equal(siteWrapped.year, 2011);
  assert.equal(siteWrapped.imdbId, "tt2113735");

  const ids = extractExternalIds("The.Golden.Fortress.1974 [tmdb-36723] [tt0072190].mkv");
  assert.equal(ids.imdbId, "tt0072190");
  assert.equal(ids.tmdbId, "36723");

  // Sequel parity guard: Paglu must NEVER match Paglu 2!
  assert.equal(titlesMatch("Paglu", "Paglu 2"), false);
  assert.equal(titlesMatch("Raktabeej", "Raktabeej 2"), false);
  assert.equal(titlesMatch("Paglu", "Paglu"), true);
});

test("/configure HTML never leaks .env secret keys or hardcoded salts", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/configure`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-powered-by"), null, "X-Powered-By header should be disabled");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    const html = await res.text();
    assert.ok(!html.includes("tb-super-secret-env-key-do-not-leak"), "plaintext .env key leaked into /configure HTML");
    assert.ok(!html.includes("MASTER_SALT"), "hardcoded MASTER_SALT leaked into client script");
    assert.ok(html.includes("https://nuvio-web-enhanced-rho.vercel.app/settings"), "Open in Nuvio Web should target hosted Nuvio Web Enhanced");
    assert.ok(html.includes("https://nuvio.tv"), "Nuvio guide should reference official nuvio.tv client");
    assert.ok(!html.includes("nuvio.stream"), "legacy nuvio.stream reference should be removed");
  });
});

test("/stream strips raw torboxApiKey, resolves WebDL via inner filename & bypass_cache retry, and guards sequels", async () => {
  const realFetch = globalThis.fetch;
  const sealed = encryptConfig({ torboxApiKey: "tb-tenant-secret-xyz" });

  await withServer(async (baseUrl) => {
    let bypassUsed = false;
    globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (urlStr.startsWith(baseUrl)) {
        return realFetch(input, init);
      }
      if (urlStr.includes("/meta/movie/tt2113735.json")) {
        return Response.json({
          meta: { id: "tt2113735", name: "Paglu", year: "2011", releaseInfo: "2011" },
        });
      }
      if (urlStr.includes("/torrents/mylist") || urlStr.includes("/usenet/mylist")) {
        return Response.json({ success: true, data: [] });
      }
      if (urlStr.includes("/webdl/mylist")) {
        // First request (bypass_cache=false) simulates stale TorBox cache missing the PixelDrain file!
        if (!urlStr.includes("bypass_cache=true")) {
          return Response.json({ success: true, data: [] });
        }
        bypassUsed = true;
        return Response.json({
          success: true,
          data: [
            {
              // PixelDrain WebDL whose job name is an opaque ID while real name is inside files[0]!
              id: 901,
              name: "aB3x9KqZ",
              size: 3_832_414_085,
              download_present: true,
              files: [
                {
                  id: 0,
                  name: "Paglu.2011.1440p.WEB-DL.Bengali.AV1.Opus2.0-DupurMatinee.mkv",
                  size: 3_832_414_085,
                },
              ],
            },
            {
              // Wrong sequel that must NOT match Paglu (2011) even though year is +/- 1!
              id: 902,
              name: "Paglu.2.2012.1080p.WEB-DL.Bengali.x264.AAC-Group.mkv",
              size: 2_000_000_000,
              download_present: true,
              files: [
                {
                  id: 0,
                  name: "Paglu.2.2012.1080p.WEB-DL.Bengali.x264.AAC-Group.mkv",
                  size: 2_000_000_000,
                },
              ],
            },
          ],
        });
      }
      if (urlStr.includes("/webdl/requestdl") && urlStr.includes("redirect=false")) {
        return Response.json({
          success: true,
          data: "https://cdn-us-1.torbox.app/temp/signed-webdl-only/Paglu.mkv",
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      const streamRes = await realFetch(`${baseUrl}/${sealed}/stream/movie/tt2113735.json`);
      assert.equal(streamRes.status, 200);
      const streamJson = await streamRes.json();
      assert.equal(bypassUsed, true, "expected bypass_cache=true retry when cached mylist missed");
      assert.equal(streamJson.streams.length, 1, "expected exactly 1 stream (Paglu matched, Paglu 2 rejected)");
      assert.equal(streamJson.streams[0].name, "TorBox WebDL [1440p] • ⚡⚡ Cached");
      assert.ok(streamJson.streams[0].title.includes("DupurMatinee"));
      const streamUrl = streamJson.streams[0].url;
      assert.ok(streamUrl.includes(`/${sealed}/play/webdl/901/0`), `unexpected stream url: ${streamUrl}`);
      assert.ok(!streamUrl.includes("tb-tenant-secret-xyz"), "raw torboxApiKey leaked in /stream JSON");

      const playRes = await realFetch(streamUrl, { redirect: "manual" });
      assert.equal(playRes.status, 302);
      const loc = playRes.headers.get("location") ?? "";
      assert.equal(loc, "https://cdn-us-1.torbox.app/temp/signed-webdl-only/Paglu.mkv");
      assert.ok(!loc.includes("tb-tenant-secret-xyz"));
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

test("wrong-rename guard prevents year mismatch & skips cloud auto-tag on yearless matches, while tmdb: IDs resolve", async () => {
  const realFetch = globalThis.fetch;
  const sealed = encryptConfig({ torboxApiKey: "tb-tenant-guard-123" });
  const editCalls = [];

  await withServer(async (baseUrl) => {
    globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (urlStr.startsWith(baseUrl)) {
        return realFetch(input, init);
      }
      if (urlStr.includes("/webdl/editwebdownload") || urlStr.includes("/torrents/edittorrent")) {
        editCalls.push(urlStr);
        return Response.json({ success: true });
      }
      if (urlStr.includes("/meta/movie/tt2113735.json")) {
        return Response.json({
          meta: { id: "tt2113735", name: "Paglu", year: "2011", releaseInfo: "2011" },
        });
      }
      if (urlStr.includes("wikidata.org")) {
        if (urlStr.includes("P4947%3D245188")) {
          return Response.json({ query: { search: [{ title: "Q7124379" }] } });
        }
        return Response.json({
          entities: {
            Q7124379: {
              labels: { en: { value: "Paglu" } },
              aliases: { en: [{ value: "Paglu" }] },
              claims: { P345: [{ mainsnak: { datavalue: { value: "tt2113735" } } }] },
            },
          },
        });
      }
      if (urlStr.includes("/torrents/mylist") || urlStr.includes("/usenet/mylist")) {
        return Response.json({ success: true, data: [] });
      }
      if (urlStr.includes("/webdl/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              // Wrong year (2018 vs 2011) must be rejected
              id: 501,
              name: "Paglu.2018.1080p.WEB-DL.mkv",
              size: 1_500_000_000,
              files: [{ id: 0, name: "Paglu.2018.1080p.WEB-DL.mkv", size: 1_500_000_000 }],
            },
            {
              // Yearless exact match should stream, but NEVER auto-tag TorBox permanently
              id: 502,
              name: "Paglu.1080p.WEB-DL.mkv",
              size: 1_500_000_000,
              files: [{ id: 0, name: "Paglu.1080p.WEB-DL.mkv", size: 1_500_000_000 }],
            },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      const res = await realFetch(`${baseUrl}/${sealed}/stream/movie/tmdb:245188.json`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.streams.length, 1, "expected only yearless exact match, wrong-year rejected");
      assert.ok(data.streams[0].url.includes("/play/webdl/502/0"));
      assert.equal(editCalls.length, 0, "yearless match must not persist cloud auto-tags");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

test("POST /api/encrypt-config rejects cross-origin requests", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/encrypt-config`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example.com",
        "sec-fetch-site": "cross-site",
      },
      body: JSON.stringify({ torboxApiKey: "tb-test" }),
    });
    assert.equal(res.status, 403);
  });
});

test("Error pages (404 and 501) render multi-line theme-matched HTML for browsers and JSON for APIs", async () => {
  await withServer(async (baseUrl) => {
    const html404 = await fetch(`${baseUrl}/does-not-exist`, { headers: { accept: "text/html" } });
    assert.equal(html404.status, 404);
    const body404 = await html404.text();
    assert.ok(body404.includes("404 • Not Found"), "404 page should show status badge");
    assert.ok(body404.includes("footer-stack"), "404 page should use multi-line footer-stack");

    const html501 = await fetch(`${baseUrl}/catalog/movie/example.json`, { headers: { accept: "text/html" } });
    assert.equal(html501.status, 501);
    const body501 = await html501.text();
    assert.ok(body501.includes("501 • Not Implemented"), "501 page should show Not Implemented badge");
    assert.ok(body501.includes("UnifiedMeta"), "501 page should cross-link hosted suite");

    const json501 = await fetch(`${baseUrl}/catalog/movie/example.json`, { headers: { accept: "application/json" } });
    assert.equal(json501.status, 501);
    const jsonBody = await json501.json();
    assert.equal(jsonBody.error, "Not Implemented");
  });
});

test("Gofile folder ID outer jobs resolve exact inner video file even inside multi-movie folders", async () => {
  const realFetch = globalThis.fetch;
  const sealed = encryptConfig({ torboxApiKey: "tb-gofile-secret-123" });

  const gofileFilename =
    "Avengers-Doomsday.2026.4K-2160p.10Bit.SDR.WEBRip.HI-TA-TE.LiNE-ENG.5.1.ESub.HEVC.x265-HDHub4u.Ag.mkv";
  const parsedGofile = parseRelease(gofileFilename);
  assert.equal(parsedGofile.cleanTitle, "Avengers Doomsday");
  assert.equal(parsedGofile.year, 2026);
  assert.equal(parsedGofile.resolution, "4K");
  assert.equal(parsedGofile.source, "WEBRip");
  assert.equal(parsedGofile.codec, "x265");
  assert.equal(parsedGofile.bitDepth, 10);
  assert.deepEqual(parsedGofile.channels, ["5.1"]);
  assert.deepEqual(parsedGofile.languages, ["English", "Hindi", "Tamil", "Telugu"]);

  await withServer(async (baseUrl) => {
    globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (urlStr.startsWith(baseUrl)) {
        return realFetch(input, init);
      }
      if (urlStr.includes("/meta/movie/tt21357150.json")) {
        return Response.json({
          meta: { id: "tt21357150", moviedb_id: 1003596, name: "Avengers: Doomsday", year: "2026", releaseInfo: "2026" },
        });
      }
      if (urlStr.includes("/torrents/mylist") || urlStr.includes("/usenet/mylist")) {
        return Response.json({ success: true, data: [] });
      }
      if (urlStr.includes("/webdl/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              id: 888,
              name: "fOUI1JLI",
              size: 80_000_000_000,
              download_present: true,
              files: [
                {
                  id: 0,
                  name: `fOUI1JLI/${gofileFilename}`,
                  short_name: gofileFilename,
                  size: 35_433_480_192,
                },
                {
                  id: 1,
                  name: "fOUI1JLI/Larger.Unrelated.Film.2025.4K.mkv",
                  short_name: "Larger.Unrelated.Film.2025.4K.mkv",
                  size: 44_000_000_000,
                },
              ],
            },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      const res = await realFetch(`${baseUrl}/${sealed}/stream/movie/tt21357150.json`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.streams.length, 1);
      assert.equal(data.streams[0].name, "TorBox WebDL [4K] • ⚡⚡ Cached");
      assert.ok(data.streams[0].url.includes("/play/webdl/888/0"), "must select matched file id 0 rather than larger decoy file id 1");
      assert.ok(data.streams[0].title.includes("WEBRip"));
      assert.ok(data.streams[0].title.includes("Hindi"));
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

test("Comprehensive cross-storage matrix (numeric titles, URL-encoded DDL, Usenet, series packs, anime eps, legacy tokens without reinstall)", async () => {
  const realFetch = globalThis.fetch;

  // Numeric-year movie titles must preserve title year while extracting release year
  const p1917 = parseRelease("1917.2019.1080p.BluRay.x264-GROUP.mkv");
  assert.equal(p1917.cleanTitle, "1917");
  assert.equal(p1917.year, 2019);

  const p2049 = parseRelease("Blade.Runner.2049.2017.2160p.UHD.BluRay.x265-GROUP.mkv");
  assert.equal(p2049.cleanTitle, "Blade Runner 2049");
  assert.equal(p2049.year, 2017);
  assert.equal(p2049.resolution, "4K");

  // Apostrophe-s + number must not false-trigger Season Pack (Ocean's 11 != Season 11), and hyphen sequel stays movie
  const pOceans = parseRelease("Ocean's.11.2001.1080p.BluRay.mkv");
  assert.equal(pOceans.isSeasonPack, false);
  assert.equal(pOceans.cleanTitle, "Ocean's 11");
  assert.equal(pOceans.year, 2001);

  const pSequel = parseRelease("Rocky - 2 (1979) 1080p.mkv");
  assert.equal(pSequel.episode, undefined);
  assert.equal(pSequel.cleanTitle, "Rocky 2");
  assert.equal(pSequel.year, 1979);

  // Part Two <-> Part 2 parity
  assert.equal(titlesMatch("Dune: Part Two", "Dune Part 2"), true);
  assert.equal(titlesMatch("Dune: Part Two", "Dune Part 3"), false);

  // URL-encoded DDL paths clean properly
  const { extractCleanFileName, matchEpisodeInFile } = require("../dist/src/parser.js");
  assert.equal(
    extractCleanFileName("homZIWvX/Dune%20Part%20Two%20(2024)%201080p.mkv"),
    "Dune Part Two (2024) 1080p.mkv",
  );

  // Series episode patterns: SxxExx spans, 1xNN, Season dir, and anime "- 05 [1080p]"
  assert.equal(matchEpisodeInFile("Show.S01E01-E02.1080p.mkv", 1, 2), true);
  assert.equal(matchEpisodeInFile("Season 2/04.mkv", 2, 4), true);
  assert.equal(matchEpisodeInFile("Season 2/04.mkv", 1, 4), false);
  assert.equal(matchEpisodeInFile("[SubGroup] Solo Leveling - 05 [1080p].mkv", 1, 5), true);
  assert.equal(matchEpisodeInFile("[SubGroup] Solo Leveling - 05 [1080p].mkv", 2, 5), false);

  // Legacy enc2_ token still works with ZERO reinstall across Torrent + WebDL + Usenet + sorting (4K before 720p)
  const legacyToken = makeLegacyV2Token({ torboxApiKey: "tb-legacy-reinstall-free-key" });

  await withServer(async (baseUrl) => {
    globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (urlStr.startsWith(baseUrl)) return realFetch(input, init);

      if (urlStr.includes("/meta/movie/tt8579674.json")) {
        return Response.json({
          meta: { id: "tt8579674", name: "1917", year: "2019", releaseInfo: "2019" },
        });
      }
      if (urlStr.includes("/meta/series/tt21209876.json")) {
        return Response.json({
          meta: { id: "tt21209876", name: "Solo Leveling", year: "2024", releaseInfo: "2024-" },
        });
      }
      if (urlStr.includes("/torrents/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              id: 701,
              name: "1917.2019.720p.WEB-DL.mkv",
              size: 1_100_000_000,
              files: [{ id: 0, name: "1917.2019.720p.WEB-DL.mkv", size: 1_100_000_000 }],
            },
            {
              id: 702,
              name: "Solo.Leveling.Season.1.Batch",
              size: 8_000_000_000,
              files: [{ id: 4, name: "[SubsPlease] Solo Leveling - 05 [1080p].mkv", size: 1_400_000_000 }],
            },
          ],
        });
      }
      if (urlStr.includes("/webdl/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              id: 703,
              name: "opaqueFolderXYZ",
              size: 4_500_000_000,
              files: [{ id: 0, name: "1917%20(2019)%202160p%20BluRay%20x265.mkv", size: 4_500_000_000 }],
            },
          ],
        });
      }
      if (urlStr.includes("/usenet/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              id: 704,
              name: "random_nzb_hash_9911",
              size: 2_200_000_000,
              files: [{ id: 0, name: "1917.2019.1080p.BluRay.x264.mkv", size: 2_200_000_000 }],
            },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      // Legacy manifest route works unchanged
      const manRes = await realFetch(`${baseUrl}/${legacyToken}/manifest.json`);
      assert.equal(manRes.status, 200);

      // All 3 namespaces (WebDL 4K, Usenet 1080p, Torrent 720p) resolve and sort highest-res first
      const movieRes = await realFetch(`${baseUrl}/${legacyToken}/stream/movie/tt8579674.json`);
      assert.equal(movieRes.status, 200);
      const movieData = await movieRes.json();
      assert.equal(movieData.streams.length, 3);
      assert.equal(movieData.streams[0].name, "TorBox WebDL [4K] • ⚡⚡ Cached");
      assert.equal(movieData.streams[1].name, "TorBox Usenet [1080p] • ⚡⚡ Cached");
      assert.equal(movieData.streams[2].name, "TorBox [720p] • ⚡⚡ Cached");

      // Anime Season-1 episode without "S01E05" resolves via "- 05"
      const epRes = await realFetch(`${baseUrl}/${legacyToken}/stream/series/tt21209876:1:5.json`);
      assert.equal(epRes.status, 200);
      const epData = await epRes.json();
      assert.equal(epData.streams.length, 1);
      assert.ok(epData.streams[0].url.includes("/play/torrent/702/4"));
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

test("AIO-aligned preference sorting places BluRay/WEB-DL ahead of CAM/HDTS/PreDVD and orders by Resolution > Quality > Size > Visual > Audio", async () => {
  const realFetch = globalThis.fetch;
  const sealed = encryptConfig({ torboxApiKey: "tb-aio-sort-key" });

  await withServer(async (baseUrl) => {
    globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (urlStr.startsWith(baseUrl)) return realFetch(input, init);
      if (urlStr.includes("/meta/movie/tt21357150.json")) {
        return Response.json({
          meta: { id: "tt21357150", name: "Avengers: Doomsday", year: "2026", releaseInfo: "2026" },
        });
      }
      if (urlStr.includes("/usenet/mylist")) {
        return Response.json({ success: true, data: [] });
      }
      if (urlStr.includes("/torrents/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              // Should rank LAST even though auto-tagged with [tt21357150] and labeled 1080p HDCAM
              id: 101,
              name: "Avengers.Doomsday.2026.1080p.HDCAM.x264 [tt21357150].mkv",
              size: 4_000_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.1080p.HDCAM.x264 [tt21357150].mkv", size: 4_000_000_000 }],
            },
            {
              // Lower res WEB-DL should STILL rank ABOVE 1080p HDCAM/PreDVD
              id: 102,
              name: "Avengers.Doomsday.2026.720p.WEB-DL.AAC.2.0.x264.mkv",
              size: 1_500_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.720p.WEB-DL.AAC.2.0.x264.mkv", size: 1_500_000_000 }],
            },
          ],
        });
      }
      if (urlStr.includes("/webdl/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              // Same 1080p resolution, WEBRip (< WEB-DL), smaller size
              id: 201,
              name: "Avengers.Doomsday.2026.1080p.WEBRip.AAC.2.0.x264.mkv",
              size: 2_500_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.1080p.WEBRip.AAC.2.0.x264.mkv", size: 2_500_000_000 }],
            },
            {
              // Best quality (1080p WEB-DL > WEBRip) + DV + Atmos
              id: 202,
              name: "Avengers.Doomsday.2026.1080p.WEB-DL.DV.Atmos.DDP5.1.HEVC.x265.mkv",
              size: 6_000_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.1080p.WEB-DL.DV.Atmos.DDP5.1.HEVC.x265.mkv", size: 6_000_000_000 }],
            },
            {
              // PreDVD/HDTS CAM must stay at bottom alongside HDCAM
              id: 203,
              name: "Avengers.Doomsday.2026.1080p.HDTS.PreDVD.x264.mkv",
              size: 5_000_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.1080p.HDTS.PreDVD.x264.mkv", size: 5_000_000_000 }],
            },
            {
              // 480p and 360p (<= 480p / < 720p) must be strictly blocked
              id: 204,
              name: "Avengers.Doomsday.2026.480p.WEB-DL.x264.mkv",
              size: 600_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.480p.WEB-DL.x264.mkv", size: 600_000_000 }],
            },
            {
              id: 205,
              name: "Avengers.Doomsday.2026.360p.WEBRip.mp4",
              size: 350_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.360p.WEBRip.mp4", size: 350_000_000 }],
            },
            {
              id: 206,
              name: "Avengers.Doomsday.2026.576p.DVDRip.mkv",
              size: 900_000_000,
              files: [{ id: 0, name: "Avengers.Doomsday.2026.576p.DVDRip.mkv", size: 900_000_000 }],
            },
          ],
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      const res = await realFetch(`${baseUrl}/${sealed}/stream/movie/tt21357150.json`);
      assert.equal(res.status, 200);
      const { streams } = await res.json();
      assert.equal(streams.length, 5, "expected 480p/360p/576p (< 720p) to be filtered out cleanly");
      // 1. 1080p WEB-DL -> 2. 1080p WEBRip -> 3. 720p WEB-DL -> 4. 1080p PreDVD/HDTS (larger) -> 5. 1080p HDCAM
      assert.ok(streams[0].url.includes("/play/webdl/202/0"), "expected 1080p WEB-DL DV Atmos first");
      assert.ok(streams[1].url.includes("/play/webdl/201/0"), "expected 1080p WEBRip second");
      assert.ok(streams[2].url.includes("/play/torrent/102/0"), "expected 720p WEB-DL ahead of CAMs");
      assert.ok(streams[3].url.includes("/play/webdl/203/0"), "expected CAMs at bottom (ordered by size)");
      assert.ok(streams[4].url.includes("/play/torrent/101/0"), "expected smaller HDCAM last despite [tt...] tag");
      assert.equal(streams[0].name, "TorBox WebDL [1080p] • ⚡⚡ Cached");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

test("manifest uses PNG logo + lightweight addon-background with cross-origin asset cache headers", async () => {
  const sealed = encryptConfig({ torboxApiKey: "tb-asset-test-key" });
  const prevEnvKey = process.env.TORBOX_API_KEY;
  await withServer(async (baseUrl) => {
    try {
      delete process.env.TORBOX_API_KEY;
      const unconfiguredManifest = await fetch(`${baseUrl}/manifest.json`);
      assert.equal(unconfiguredManifest.status, 200);
      const unconfiguredBody = await unconfiguredManifest.json();
      assert.equal(unconfiguredBody.logo, "https://torbox-library-sync-addon.vercel.app/logo.png");
      assert.equal(unconfiguredBody.background, "https://torbox-library-sync-addon.vercel.app/addon-background.png");
      assert.deepEqual(unconfiguredBody.behaviorHints, { configurable: true, configurationRequired: true });
    } finally {
      process.env.TORBOX_API_KEY = prevEnvKey;
    }

    const sealedManifest = await fetch(`${baseUrl}/${sealed}/manifest.json`);
    assert.equal(sealedManifest.status, 200);
    assert.equal(sealedManifest.headers.get("cross-origin-resource-policy"), "cross-origin");
    const sealedBody = await sealedManifest.json();
    assert.deepEqual(sealedBody.behaviorHints, { configurable: true, configurationRequired: false });

    for (const assetPath of ["/logo.png", "/addon-background.png"]) {
      const res = await fetch(`${baseUrl}${assetPath}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), "image/png");
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
      assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
      assert.equal(res.headers.get("cache-control"), "public, max-age=86400, stale-while-revalidate=604800");
    }

    const scopedBg = await fetch(`${baseUrl}/${sealed}/addon-background.png`, { redirect: "manual" });
    assert.equal(scopedBg.status, 302);
    assert.equal(scopedBg.headers.get("location"), "/addon-background.png");
  });
});
