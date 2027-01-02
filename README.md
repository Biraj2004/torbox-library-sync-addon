<div align="center">
  <img src="public/logo.png" alt="Torbox Library Sync Addon Logo" width="100" height="100" />
  <h1>Torbox Library Sync Addon</h1>
  <p><strong>High-performance, privacy-first personal TorBox cloud streamer for Stremio and Nuvio with sub-millisecond deterministic metadata matching</strong></p>

  <p>
    <a href="https://torbox-library-sync-addon.vercel.app"><img src="https://img.shields.io/badge/Vercel-Live%20Deployment-000000?style=for-the-badge&logo=vercel" alt="Vercel" /></a>
    <a href="https://iambiraj.vercel.app"><img src="https://img.shields.io/badge/Author-Biraj%20Sarkar-000000?style=for-the-badge&logo=vercel" alt="Biraj Sarkar Portfolio" /></a>
    <a href="https://stremio.com"><img src="https://img.shields.io/badge/Client-Stremio-7B5BF5?style=for-the-badge&logo=stremio&logoColor=white" alt="Stremio" /></a>
    <a href="https://nuvio.tv"><img src="https://img.shields.io/badge/Client-Nuvio-2563EB?style=for-the-badge" alt="Nuvio" /></a>
    <a href="https://github.com/Biraj2004/torbox-library-sync-addon"><img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github" alt="GitHub" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL%20v3-red?style=for-the-badge" alt="License: GNU AGPLv3" /></a>
  </p>

  <p>
    <a href="https://torbox-library-sync-addon.vercel.app"><strong>Launch Web App</strong></a> •
    <a href="https://iambiraj.vercel.app"><strong>Developer Portfolio</strong></a> •
    <a href="#overview">Overview</a> •
    <a href="#key-features">Key Features</a> •
    <a href="#supported-torbox-media-types">Supported Media</a> •
    <a href="#dynamic-stream-labeling">Stream Labels</a> •
    <a href="#architecture--metadata-waterfall">Architecture</a> •
    <a href="#docker--homelab-self-hosting">Docker</a> •
    <a href="#brand-assets">Brand Assets</a> •
    <a href="#license--copyleft-terms">License</a>
  </p>
</div>

---

## Overview

When using debrid-based media players like **Stremio** and **Nuvio**, community scrapers (such as Torrentio, MediaFusion, or Comet) often report that a requested torrent is **not cached**. When you add the magnet link or web download directly to your personal [TorBox](https://torbox.app) account, it is cached immediately.

However, upon refreshing Stremio, the media often **still does not appear** because:
1. Public scrapers rely on public indexer hashes that differ from your uploaded files.
2. Scrapers have stale cache time-to-live (TTL) limits.
3. No direct connection existed between Stremio and your personal TorBox cloud storage.

**Torbox Library Sync Addon** bridges this gap. Created by [Biraj Sarkar](https://iambiraj.vercel.app), it connects directly to your personal TorBox account, indexes your **Torrents**, **Web Downloads (DDL)**, and **Usenet** files in parallel, resolves media metadata deterministically in under 1 millisecond, and generates direct, high-speed CDN streams.

---

## Key Features

- **Concurrent Multi-Namespace Synchronization:** Queries Torrents (`/torrents/mylist`), Web Downloads (`/webdl/mylist`), and Usenet (`/usenet/mylist`) simultaneously using `Promise.allSettled`, with automatic `bypass_cache=true` retry when newly uploaded WebDL links haven't propagated yet.
- **Multi-Signal Deterministic Matching (< 1 ms, Zero AI):** Inspects TorBox tags, embedded `[tt...]`/`[tmdb-...]` IDs, inner `files[]` filenames (fixing cloud-download jobs whose parent name is an opaque ID), strips domain/portal prefix tags, recognizes `1440p` / `AV1` / `Opus2.0`, enforces sequel-number & year parity (for example, distinguishing *Title* from *Title 2*), and cross-checks Cinemeta, IMDb, Wikidata multilingual aliases, and MDBList.
- **Multi-Episode Pack Span Matching:** Resolves two-part and multi-episode files (e.g. `Show.S01E01-E02.mkv`, `1x01-02`, directory-based season packs) so clicking Episode 2 plays the episode file automatically.
- **In-Flight Request Deduplication & Burst Caching:** Concurrent requests for the same user share a single in-flight network call, followed by a 20-second in-memory burst cache (`30s` refresh cooldown) for sub-millisecond responses and TorBox rate-limit protection.
- **Stremio Playback Behavior Hints:** Sets `bingieGroup` for seamless episode auto-play, `filename` for external player title resolution, and `notWebReady` for smart browser fallback on complex codecs.
- **Enhanced Dynamic Stream Labeling:** Renders rich release metadata and conditional tags without empty lines, with clean single-file titles (no duplicate folder paths).
- **Server-Sealed HKDF + AES-256-GCM (`enc3_`):** Seals user API keys server-side with AAD binding (preserving full backward compatibility for `enc2_` and legacy `enc_` tokens). Operates completely statelessly with zero database persistence.
- **Docker & HomeLab Ready:** Includes a production-grade multi-stage `Dockerfile` and `docker-compose.yml` for self-hosting on TrueNAS, Unraid, and Synology.

---

## Supported TorBox Media Types

The addon synchronizes all three storage namespaces provided by TorBox simultaneously:

| Namespace | TorBox API Endpoint | Description |
| :--- | :--- | :--- |
| **Torrents** | `/v1/api/torrents/mylist` | Cached torrent magnets, multi-file releases, and season packs. |
| **Web Downloads (DDL)** | `/v1/api/webdl/mylist` | Direct HTTP downloads, cloud-storage links, and single video files in your TorBox account. |
| **Usenet** | `/v1/api/usenet/mylist` | Usenet NZB downloads and cached binaries. |

All three categories are queried concurrently using `Promise.allSettled`, unified into an in-memory index, and routed to their respective permalink streaming handlers.

---

## Dynamic Stream Labeling

Stream responses are formatted dynamically following modern community standards with rich release metadata:

### Title Badge (Top Line in Stremio)
- **Web Downloads:** `TorBox WebDL [4K] • ⚡⚡ Cached`, `TorBox WebDL [1080p] • ⚡⚡ Cached`
- **Torrents:** `TorBox [4K] • ⚡⚡ Cached`, `TorBox [1080p] • ⚡⚡ Cached`
- **Usenet:** `TorBox Usenet [4K] • ⚡⚡ Cached`, `TorBox Usenet [1080p] • ⚡⚡ Cached`

### Preference Sorting Order (AIO-Aligned) & Quality Floor (`>= 720p`)
- **Minimum Resolution Policy:** Only streams at **`720p` and above** (`4K` / `2160p`, `1440p`, `1080p`, `720p`) are served. Low-resolution files (`576p`, `480p`, `360p`, `240p`, `144p`, `SD`) are automatically excluded.
- **Sorting Order:** When multiple TorBox cloud matches exist for the same title, results are sorted deterministically:
  `Watchable Digital/Disc Releases > CAM/TS/PreDVD` → **Cached (`100%`)** → **SeaDex** → **Resolution** (`4K` > `1440p` > `1080p` > `720p`) → **Quality** (`REMUX` > `BluRay` > `WEB-DL` > `WEBRip` > `HDRip` > `HDTV/DVDRip` > `CAM`) → **Size** → **Match & Codec Score** → **Visual Tag** (`DV` > `HDR10+` > `HDR10` > `HDR`) → **Bitrate Estimate** → **Audio Tag** (`Atmos` > `TrueHD` > `DTS-HD MA` > `DDP` > `DTS` > `FLAC` > `AC3` > `AAC/Opus`) → **Language** (`Multi/Dual` richness).

### Multi-Line Description Template
```text
{stream.name}
{if stream.quality}🎥 {stream.quality} {/if}{if stream.codec}🎞️ {stream.codec} {/if}{if stream.bit_depth} • {stream.bit_depth}-bit {/if}
{if stream.hdr_formats}🎨 {stream.hdr_formats|join(' ')} {/if}{if stream.audio_formats} 🎧 {stream.audio_formats|join(' ')} {/if}{if stream.channels} 🔊 {stream.channels|join(' ')} {/if}
{if stream.size > 0}📦 {stream.size|bytes}{if stream.folderSize > stream.size} / {stream.folderSize|bytes}{/if} {/if}{if stream.seeders > 0} 🌱 {stream.seeders} seeders{/if}
{if stream.languages}🌐 {stream.languages|join(' | ')}{/if}
🔗 {stream.source}{if stream.release_group} | 🏷️ {stream.release_group}{/if}{if stream.uploader} | 👤 {stream.uploader}{/if}
```

### Live Example Renderings
```text
TorBox WebDL [4K] • ⚡⚡ Cached
Example.Film.2024.2160p.HEVC.WEB-DL.AAC.5.1.x265-ARCHIVE.mkv
🎥 WEB-DL 🎞️ x265
🎧 AAC 🔊 5.1
📦 5.22 GB
🔗 TorBox WebDL | 🏷️ ARCHIVE
```

```text
TorBox [1080p] • ⚡⚡ Cached
Example.Series.S01E03.Pilot.1080p.WEB-DL.DDP5.1.Atmos.H.264-GROUP.mkv
🎥 WEB-DL 🎞️ x264
🎧 Dolby Atmos DDP 🔊 5.1
📦 2.24 GB / 23.28 GB  🌱 18 seeders
🌐 English
🔗 TorBox Torrent | 🏷️ GROUP
```

---

## Target Applications

| Platform | Supported Clients | Setup Method |
| :--- | :--- | :--- |
| **Stremio** | Windows, macOS, Linux, Android, Android TV, Web | Click **Install in Stremio** or copy manifest URL into the search bar |
| **Nuvio (Official)** | Desktop, Mobile ([nuvio.tv](https://nuvio.tv)) | Copy manifest URL and paste in **Settings -> Addons / Plugins -> Add Custom Addon** |
| **Nuvio Web Enhanced** | Custom Vercel Web Client ([nuvio-web-enhanced-rho.vercel.app](https://nuvio-web-enhanced-rho.vercel.app/)) | Click **Open in Nuvio Web** (auto-copies manifest URL) and add inside `/settings` |

---

## Architecture & Zero-Leak Security Flow

<p align="center">
  <img src="public/architecture.svg" alt="Torbox Library Sync Addon Architecture Diagram" width="900" />
</p>

1. **HKDF + AES-256-GCM Sealed Config (`enc3_`):** User credentials are sealed server-side via same-origin `POST /api/encrypt-config` (`ENCRYPTION_KEY` env secret + random 12-byte IV + AAD binding). Legacy `enc2_` and `enc_` links remain backward-compatible, and the server never injects `.env` secrets into HTML `<input>` elements or leaks salts into browser JavaScript.
2. **Parallel Cloud Sync + SHA-256 Cache Isolation:** Queries Torrents, WebDL, and Usenet in parallel via `Promise.allSettled`, keying its 20-second burst cache by `sha256(apiKey)` rather than plaintext tokens.
3. **Key-Stripped `/play/` Redirects:** `/stream/*.json` URLs route through `/:config/play/:mediaType/:itemId/:fileId` (or `/play/...` in `.env` mode), which fetches TorBox's temporary CDN URL (`redirect=false`) server-side and returns HTTP `302` (`Cache-Control: private, no-store`) — so your master TorBox API key never appears in player histories or external player intents.

---

## Hosted Ecosystem Projects by Biraj Sarkar

| Project | Purpose | License |
|---|---|---|
| [**Torbox Library Sync Addon**](https://torbox-library-sync-addon.vercel.app/) | Personal TorBox Torrent / WebDL / Usenet streamer for Stremio & Nuvio | `AGPL-3.0-or-later` |
| [**Dupur Matinee**](https://dupur-matinee.newkid.workers.dev/) | Deterministic rule-based peak Bengali cinema Stremio & Nuvio catalog | `AGPL-3.0-or-later` |
| [**UnifiedMeta**](https://uni-metadata-sync.newkid.workers.dev/) | Cloudflare-native catalog & anime metadata gateway | `AGPL-3.0-or-later` |
| [**Nuvio Web Enhanced**](https://nuvio-web-enhanced-rho.vercel.app/) | Hosted web media client with SWR manifests & aligned TMDB episode stills | Open Source |

---

## Dual Operation Modes

### 1. Stateless Public Multi-Tenant Mode (Vercel)
- Hosted at `https://torbox-library-sync-addon.vercel.app`.
- **Zero Server Storage:** The server maintains no database and records no user API keys.
- **HKDF + AES-256-GCM + Key-Free `/play/`:** API keys stay sealed inside `enc3_` manifest tokens (`POST /api/encrypt-config`, same-origin checked; legacy `enc2_`/`enc_` remain supported) and never appear inside stream URLs sent to players.

### 2. Local / Single-User Zero-Config Mode (`.env`)
- When self-hosting or developing locally, set `TORBOX_API_KEY` (and `ENCRYPTION_KEY`) in `.env`.
- `/configure` detects server availability without printing plaintext keys in the HTML DOM, while `/manifest.json` works directly for Stremio/Nuvio.

---

## Environment Variables

For local hosting or dedicated instances:

```env
# Server port (default: 7000)
PORT=7000

# Recommended: Server-side HKDF + AES-256-GCM sealing secret (64 hex chars)
ENCRYPTION_KEY=your_64_char_hex_secret_here

# TorBox API Key (from https://torbox.app/settings)
TORBOX_API_KEY=your_torbox_api_key_here

# Optional: MDBList Key (alternative titles & foreign aliases)
MDBLIST_API_KEY=your_mdblist_api_key_here

# Optional: TVDB Key (complex season mapping)
TVDB_API_KEY=your_tvdb_api_key_here
```

---

## Local Development & Build

```bash
# Clone the repository
git clone https://github.com/Biraj2004/torbox-library-sync-addon.git
cd torbox-library-sync-addon

# Install dependencies
npm install

# Build TypeScript to dist/
npm run build

# Start local server
npm start
```

Open `http://127.0.0.1:7000/configure` to access the setup page.

---

## Docker & HomeLab Self-Hosting

You can self-host the addon on your local NAS (Unraid, TrueNAS, Synology) or private server using Docker:

### Using Docker Compose (Recommended)
```bash
# Clone the repository
git clone https://github.com/Biraj2004/torbox-library-sync-addon.git
cd torbox-library-sync-addon

# Run container in background
docker compose up -d
```

### Using Docker Directly
```bash
docker build -t torbox-library-sync .
docker run -d --name torbox-sync -p 7000:7000 --restart unless-stopped torbox-library-sync
```

Access the configuration page at `http://<your-server-ip>:7000/configure`.

---

## Brand Assets

The repository includes high-resolution, pixel-perfect brand assets ready for social cards, app stores, and client embedding:

| Asset | Format | Dimensions | Purpose |
| :--- | :--- | :--- | :--- |
| [`public/logo.png`](public/logo.png) | PNG | 512 × 512 | Square edge-to-edge vibrant blue isometric logo mark (`manifest.logo`) |
| [`public/addon-background.png`](public/addon-background.png) | PNG | 1920 × 1080 | Lightweight dark obsidian-blue atmospheric addon backdrop (`manifest.background`) |
| [`public/logo-black-white.png`](public/logo-black-white.png) | PNG | 512 × 512 | Square edge-to-edge dark monochrome variant |
| [`public/og-image.png`](public/og-image.png) | PNG | 1200 × 630 | Open Graph / Twitter social sharing preview banner |
| [`public/logo.svg`](public/logo.svg) | SVG | Vector | Scalable vector logo mark with rounded squircle container |
| [`public/favicon.svg`](public/favicon.svg) | SVG | 32 × 32 | High-contrast browser tab favicon filling 93% of canvas |

---

## Upstream & Open-Source Credits

This addon relies on the open standards and community services below for metadata resolution and playback integration:

| Upstream Project | Role |
|---|---|
| [**Stremio Addon Protocol**](https://github.com/Stremio/stremio-addon-sdk) | Addon manifest, `/stream/`, and playback hint specification |
| [**TorBox API**](https://torbox.app) | Personal cloud storage listing (`/torrents`, `/webdl`, `/usenet`) and authenticated CDN `requestdl` links |
| [**Cinemeta**](https://v3-cinemeta.strem.io) | Baseline movie/series title and year resolution |
| [**Wikidata**](https://www.wikidata.org) | CC0 multilingual titles and alternate transliteration aliases |
| [**IMDb Suggest**](https://www.imdb.com) & [**MDBList**](https://mdblist.com) | External ID parity (`tt...` / `tmdb-...`) and alternate title hints |
| [**TheTVDB**](https://thetvdb.com) | Optional series episode mapping support |
| **Express & TypeScript** | Lightweight stateless HTTP routing and strict type safety |

---

## Privacy & Legal Notice

- **Bring Your Own Account:** You connect your own TorBox account and API key. The public server does not host, index, scrape, crawl, or redistribute third-party media files.
- **Zero Tracking or Server Storage:** Requests pass through in memory with SHA-256 cache-key isolation and short-lived TTLs. No credentials, watch history, or library listings are logged or saved to disk.
- **Intended Use:** Strictly for streaming personal backups, public-domain works, or legally licensed files already stored inside your own cloud storage.

---

## Security & Privacy Highlights

- **Stateless Isolation:** No user tokens, passwords, or personal account identifiers are stored on disk or in persistent caches; `.env` secrets are never injected into HTML inputs.
- **HKDF + AES-256-GCM (`enc3_` + legacy `enc2_`/`enc_`):** Manifest URLs use server-sealed authenticated encryption with unique 12-byte initialization vectors (IVs), AAD version binding, same-origin write checks, and per-IP rate limiting.
- **Key-Free `/play/` CDN Redirects:** Stream URLs point to `/:config/play/...` (or `/play/...` in `.env` mode), which requests TorBox's temporary CDN link (`redirect=false`) server-side and returns `302` without ever placing your TorBox API key in Stremio or external player URLs.
- See [SECURITY.md](SECURITY.md) for vulnerability disclosure and open-source license enforcement policies.

---

## License & Copyleft Terms

This project is licensed under the **GNU Affero General Public License v3.0 (GNU AGPLv3)**.

- **Mandatory Attribution:** Any distribution, fork, or derivative work must credit **Biraj Sarkar** ([https://iambiraj.vercel.app](https://iambiraj.vercel.app)) and link back to the [original repository](https://github.com/Biraj2004/torbox-library-sync-addon).
- **Mandatory Open-Source (No Closed Source):** Any modifications, derivative works, or network-hosted deployments (including cloud instances on Vercel, Docker, or self-hosted servers) must be 100% open-sourced under the AGPLv3 with full source code made available to network users. Closed-source, proprietary derivatives, or commercial rebranding without source disclosure is strictly prohibited.
- For complete legal terms, review the full [LICENSE](LICENSE) and [SECURITY.md](SECURITY.md).

---

## Author & Attribution

- **Developer:** [Biraj Sarkar](https://iambiraj.vercel.app)
- **Portfolio:** [https://iambiraj.vercel.app](https://iambiraj.vercel.app)
- **GitHub:** [@Biraj2004](https://github.com/Biraj2004)
- **Project Repository:** [Biraj2004/torbox-library-sync-addon](https://github.com/Biraj2004/torbox-library-sync-addon)
- **License:** [GNU Affero General Public License v3.0 (GNU AGPLv3)](LICENSE)
