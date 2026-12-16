import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { createRequire } from "node:module";

process.env.ENCRYPTION_KEY = "test-encryption-key-must-stay-strictly-server-side-64chars";
process.env.TORBOX_API_KEY = "tb-super-secret-env-key-do-not-leak";

const require = createRequire(import.meta.url);
const { encryptConfig, decryptConfig, decodeConfig } = require("../dist/src/config.js");
const appMod = require("../dist/src/app.js");
const app = appMod.default ?? appMod;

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

test("enc2_ HKDF + AES-256-GCM sealing round-trips and rejects raw base64 plaintext when ENCRYPTION_KEY is set", () => {
  const token = encryptConfig({ torboxApiKey: "tb-user-key-999", mdblistApiKey: "mdb-123" });
  assert.ok(token.startsWith("enc2_"));
  assert.ok(!token.includes("tb-user-key-999"));
  const decoded = decryptConfig(token);
  assert.equal(decoded?.torboxApiKey, "tb-user-key-999");
  assert.equal(decoded?.mdblistApiKey, "mdb-123");

  const rawLegacy = Buffer.from(JSON.stringify({ torboxApiKey: "tb-user-key-999" })).toString("base64url");
  assert.equal(decodeConfig(rawLegacy), null);
});

test("/configure HTML never leaks .env secret keys or hardcoded salts", async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/configure`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
    const html = await res.text();
    assert.ok(!html.includes("tb-super-secret-env-key-do-not-leak"), "plaintext .env key leaked into /configure HTML");
    assert.ok(!html.includes("MASTER_SALT"), "hardcoded MASTER_SALT leaked into client script");
  });
});

test("/stream strips raw torboxApiKey from returned URLs and /play/ redirects to signed CDN URL", async () => {
  const realFetch = globalThis.fetch;
  const sealed = encryptConfig({ torboxApiKey: "tb-tenant-secret-xyz" });

  await withServer(async (baseUrl) => {
    globalThis.fetch = async (input, init) => {
      const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (urlStr.startsWith(baseUrl)) {
        return realFetch(input, init);
      }
      if (urlStr.includes("/torrents/mylist")) {
        return Response.json({
          success: true,
          data: [
            {
              id: 777,
              name: "Inception.2010.1080p.BluRay.x264.mkv",
              size: 4_000_000_000,
              tags: ["tt1375666"],
              files: [{ id: 12, name: "Inception.2010.1080p.BluRay.x264.mkv", size: 4_000_000_000 }],
            },
          ],
        });
      }
      if (urlStr.includes("/webdl/mylist") || urlStr.includes("/usenet/mylist")) {
        return Response.json({ success: true, data: [] });
      }
      if (urlStr.includes("/torrents/requestdl") && urlStr.includes("redirect=false")) {
        return Response.json({
          success: true,
          data: "https://cdn-us-1.torbox.app/temp/signed-download-token-only/Inception.mkv",
        });
      }
      return new Response("Not Found", { status: 404 });
    };

    try {
      const streamRes = await realFetch(`${baseUrl}/${sealed}/stream/movie/tt1375666.json`);
      assert.equal(streamRes.status, 200);
      const streamJson = await streamRes.json();
      assert.equal(streamJson.streams.length, 1);
      const streamUrl = streamJson.streams[0].url;
      assert.ok(streamUrl.includes(`/${sealed}/play/torrent/777/12`), `unexpected stream url: ${streamUrl}`);
      assert.ok(!streamUrl.includes("tb-tenant-secret-xyz"), "raw torboxApiKey leaked in /stream JSON");
      assert.ok(!streamUrl.includes("requestdl"), "raw torbox requestdl URL leaked in /stream JSON");

      const playRes = await realFetch(streamUrl, { redirect: "manual" });
      assert.equal(playRes.status, 302);
      const loc = playRes.headers.get("location") ?? "";
      assert.equal(loc, "https://cdn-us-1.torbox.app/temp/signed-download-token-only/Inception.mkv");
      assert.ok(!loc.includes("tb-tenant-secret-xyz"));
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
