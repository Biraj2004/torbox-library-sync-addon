import { ADDON_NAME, ConfigureViewStatus } from "./config";

export function configurePage(status?: ConfigureViewStatus): string {
  const hasEnvKeys = Boolean(status?.hasEnvOrToken);
  const initialEncryptedToken = status?.initialEncryptedToken ?? "";
  const torboxPlaceholder = status?.hasTorbox
    ? "Configured securely in session (enter new key to replace)"
    : "Paste your TorBox API token";
  const mdblistPlaceholder = status?.hasMdblist
    ? "Configured securely in session (enter new key to replace)"
    : "Optional MDBList API key";
  const tvdbPlaceholder = status?.hasTvdb
    ? "Configured securely in session (enter new key to replace)"
    : "Optional TVDB API key";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${ADDON_NAME} — Stream TorBox in Stremio and Nuvio</title>
<meta name="description" content="Sync your personal TorBox cloud storage (Torrents, Web Downloads, and Usenet) directly to Stremio and Nuvio. Stream cached movies and TV series with sub-millisecond metadata matching." />
<meta name="author" content="Biraj Sarkar (https://iambiraj.vercel.app)" />
<meta name="keywords" content="TorBox, Stremio, Nuvio, Stremio addon, Torbox cloud streamer, debrid, web download, usenet, DDL stream, Biraj Sarkar, iambiraj" />
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
<link rel="canonical" href="https://torbox-library-sync-addon.vercel.app/configure" />

<!-- Open Graph / Facebook / Telegram / WhatsApp / Discord -->
<meta property="og:site_name" content="${ADDON_NAME}" />
<meta property="og:type" content="website" />
<meta property="og:url" content="https://torbox-library-sync-addon.vercel.app/configure" />
<meta property="og:title" content="${ADDON_NAME} — Stream TorBox in Stremio and Nuvio" />
<meta property="og:description" content="Instant personal TorBox cloud streamer for Stremio and Nuvio. Plays your cached Torrents, Web Downloads, and Usenet media with accurate metadata matching." />
<meta property="og:image" content="https://torbox-library-sync-addon.vercel.app/og-image.png" />
<meta property="og:image:secure_url" content="https://torbox-library-sync-addon.vercel.app/og-image.png" />
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="Torbox Library Sync Addon" />

<!-- Twitter / X -->
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${ADDON_NAME} — Stream TorBox in Stremio and Nuvio" />
<meta name="twitter:description" content="Instant personal TorBox cloud streamer for Stremio and Nuvio. Plays your cached Torrents, Web Downloads, and Usenet media with accurate metadata matching." />
<meta name="twitter:image" content="https://torbox-library-sync-addon.vercel.app/og-image.png" />
<meta name="twitter:image:alt" content="Torbox Library Sync Addon" />

<!-- Favicons & Manifest -->
<meta name="theme-color" content="#090b0e" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="icon" type="image/png" sizes="512x512" href="/logo.png" />
<link rel="shortcut icon" href="/favicon.svg" />
<link rel="apple-touch-icon" sizes="512x512" href="/logo.png" />
<link rel="manifest" href="/site.webmanifest" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" />

<!-- Structured Data for SEO, AEO, and Rich Snippets -->
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": "https://torbox-library-sync-addon.vercel.app/#software",
      "name": "Torbox Library Sync Addon",
      "applicationCategory": "MultimediaApplication",
      "operatingSystem": "Windows, macOS, Linux, Android, iOS, Android TV",
      "url": "https://torbox-library-sync-addon.vercel.app/configure",
      "description": "High-performance Stremio and Nuvio addon synchronizing personal TorBox cloud storage (Torrents, Web Downloads, and Usenet) with multi-signal metadata matching.",
      "image": "https://torbox-library-sync-addon.vercel.app/og-image.png",
      "softwareVersion": "2.1.0",
      "license": "https://www.gnu.org/licenses/agpl-3.0.html",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "USD"
      },
      "author": {
        "@type": "Person",
        "@id": "https://iambiraj.vercel.app/#author",
        "name": "Biraj Sarkar",
        "url": "https://iambiraj.vercel.app",
        "sameAs": [
          "https://github.com/Biraj2004",
          "https://iambiraj.vercel.app"
        ]
      }
    },
    {
      "@type": "FAQPage",
      "@id": "https://torbox-library-sync-addon.vercel.app/#faq",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "What is Torbox Library Sync Addon?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Torbox Library Sync Addon is a free, high-performance Stremio and Nuvio media provider developed by Biraj Sarkar. It links directly to your personal TorBox cloud storage to stream cached Torrents, Web Downloads (DDL), and Usenet files."
          }
        },
        {
          "@type": "Question",
          "name": "Does it support Web Downloads and Usenet in addition to Torrents?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Yes. The addon synchronizes Torrents (/torrents/mylist), Web Downloads (/webdl/mylist), and Usenet (/usenet/mylist) simultaneously from your TorBox account."
          }
        },
        {
          "@type": "Question",
          "name": "How does metadata matching avoid wrong mappings?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "It prioritizes explicit IMDb/TMDB IDs in TorBox tags or filenames, inspects inner WebDL video filenames, enforces sequel-number and year parity, and falls back to Cinemeta, IMDb, Wikidata multilingual aliases, and MDBList without external AI delays."
          }
        },
        {
          "@type": "Question",
          "name": "Is my TorBox API key secure?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Yes. The addon is completely stateless. Keys are sealed server-side via same-origin HKDF-SHA256 + AES-256-GCM with AAD binding (enc3_) and stripped from /stream JSON via tokenized /play CDN redirects."
          }
        }
      ]
    }
  ]
}
</script>

<style>
  :root {
    --bg-base: #090b0e;
    --bg-surface: #11141b;
    --bg-elevated: #171b24;
    --bg-input: #0b0e14;
    --border-subtle: #1e2430;
    --border-hover: #2b3344;
    --border-focus: #3b82f6;
    --text-primary: #f8fafc;
    --text-secondary: #94a3b8;
    --text-muted: #64748b;
    --accent: #2563eb;
    --accent-hover: #1d4ed8;
    --success: #10b981;
    --success-bg: rgba(16, 185, 129, 0.1);
    --danger: #ef4444;
    --warning: #f59e0b;
  }
  
  *, *::before, *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  html {
    width: 100%;
    overflow-x: hidden;
    -webkit-text-size-adjust: 100%;
  }

  body {
    min-height: 100vh;
    min-height: 100dvh;
    width: 100%;
    max-width: 100vw;
    overflow-x: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.5;
    background: radial-gradient(960px 520px at 50% -8%, rgba(37, 99, 235, 0.16), transparent 65%), var(--bg-base);
    color: var(--text-primary);
    padding: 24px 16px;
    -webkit-font-smoothing: antialiased;
  }

  .container {
    width: 100%;
    max-width: 560px;
    background: linear-gradient(180deg, rgba(23, 28, 40, 0.96) 0%, rgba(17, 20, 27, 0.98) 100%);
    border: 1px solid var(--border-subtle);
    border-top-color: rgba(59, 130, 246, 0.35);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.02) inset;
    position: relative;
    overflow: hidden;
  }

  button, a {
    cursor: pointer;
  }

  button:focus-visible, a:focus-visible, input:focus-visible {
    outline: 2px solid var(--border-focus);
    outline-offset: 2px;
  }

  .version-pill {
    display: inline-flex;
    align-items: center;
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 10.5px;
    font-weight: 500;
    color: #93c5fd;
    background: rgba(37, 99, 235, 0.14);
    border: 1px solid rgba(59, 130, 246, 0.28);
    padding: 2px 7px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .header {
    margin-bottom: 22px;
    padding-bottom: 18px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .title-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .logo-img {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    display: block;
    flex-shrink: 0;
  }

  h1 {
    font-size: 18px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .github-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
    transition: all 0.15s ease;
    text-decoration: none;
    flex-shrink: 0;
  }

  .github-link:hover {
    color: var(--text-primary);
    border-color: var(--border-hover);
    background: #1c222e;
  }

  .github-link svg {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }

  .subtitle {
    color: var(--text-secondary);
    font-size: 13px;
    margin-top: 6px;
  }

  .env-banner {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    background: var(--success-bg);
    border: 1px solid rgba(16, 185, 129, 0.25);
    color: #34d399;
    padding: 10px 12px;
    border-radius: 8px;
    margin-bottom: 20px;
    font-size: 12px;
  }

  .crypto-banner {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    background: rgba(59, 130, 246, 0.08);
    border: 1px solid rgba(59, 130, 246, 0.2);
    border-radius: 8px;
    padding: 10px 12px;
    margin-bottom: 20px;
    font-size: 12px;
    color: #93c5fd;
  }

  .banner-icon {
    width: 14px;
    height: 14px;
    fill: currentColor;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .field-group {
    margin-bottom: 18px;
  }

  .label-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 6px;
  }

  label {
    font-size: 13px;
    font-weight: 500;
    color: var(--text-primary);
  }

  .tag-required {
    font-size: 11px;
    font-weight: 600;
    color: #38bdf8;
    background: rgba(56, 189, 248, 0.1);
    padding: 1px 6px;
    border-radius: 4px;
    border: 1px solid rgba(56, 189, 248, 0.2);
  }

  .tag-optional {
    font-size: 11px;
    color: var(--text-muted);
  }

  .field-desc {
    font-size: 11px;
    color: var(--text-muted);
    margin-bottom: 6px;
  }

  .input-wrapper {
    position: relative;
    display: flex;
    gap: 6px;
    width: 100%;
  }

  .key-input {
    flex: 1 1 auto;
    min-width: 0;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    padding: 9px 12px;
    color: var(--text-primary);
    font-size: 13px;
    font-family: inherit;
    transition: border-color 0.15s ease;
    -webkit-text-security: disc;
    text-security: disc;
  }

  .key-input.revealed {
    -webkit-text-security: none !important;
    text-security: none !important;
  }

  .key-input:focus {
    outline: none;
    border-color: var(--border-focus);
  }

  .btn-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
    width: 38px;
    height: 38px;
    border-radius: 6px;
    font-size: 12px;
    cursor: pointer;
    flex-shrink: 0;
    transition: all 0.15s ease;
  }

  .btn-icon:hover {
    color: var(--text-primary);
    background: #1c222e;
  }

  .btn-icon svg {
    width: 15px;
    height: 15px;
    fill: currentColor;
  }

  .btn-test {
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
    padding: 0 12px;
    height: 38px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
    transition: all 0.15s ease;
  }

  .btn-test:hover:not(:disabled) {
    background: #1c222e;
    color: var(--text-primary);
  }

  .btn-test:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .test-status {
    font-size: 11px;
    margin-top: 4px;
    min-height: 16px;
    word-break: break-word;
  }

  .test-status.success { color: var(--success); }
  .test-status.error { color: var(--danger); }

  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 22px;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 10px 14px;
    min-height: 40px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
    border: 1px solid transparent;
    transition: background 0.16s ease, border-color 0.16s ease, transform 0.14s ease, box-shadow 0.16s ease;
    text-align: center;
  }

  .btn-primary {
    background: linear-gradient(180deg, #3b82f6 0%, var(--accent) 100%);
    color: #fff;
    border-color: rgba(147, 197, 253, 0.28);
    box-shadow: 0 8px 20px rgba(37, 99, 235, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.18);
  }

  .btn-primary:hover:not(:disabled) {
    background: linear-gradient(180deg, #2563eb 0%, var(--accent-hover) 100%);
    transform: translateY(-1px);
    box-shadow: 0 12px 26px rgba(37, 99, 235, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  }

  .btn-secondary {
    background: var(--bg-elevated);
    border-color: var(--border-subtle);
    color: var(--text-primary);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  }

  .btn-secondary:hover:not(:disabled) {
    background: #1c222e;
    border-color: #2b3344;
    transform: translateY(-1px);
    box-shadow: 0 8px 18px rgba(0, 0, 0, 0.36);
  }

  .btn:active:not(:disabled) {
    transform: translateY(0);
  }

  .btn-full {
    grid-column: 1 / -1;
  }

  .btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .url-box-container {
    margin-top: 16px;
    width: 100%;
  }

  .url-label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11px;
    color: var(--text-muted);
    margin-bottom: 4px;
  }

  .url-box {
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    padding: 10px 12px;
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    color: var(--text-muted);
    word-break: break-all;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    user-select: all;
    max-width: 100%;
  }

  .url-box.active {
    color: #38bdf8;
    border-color: rgba(56, 189, 248, 0.3);
  }

  .url-box.error-state {
    color: #fca5a5;
    border-color: rgba(239, 68, 68, 0.35);
  }

  .instructions {
    margin-top: 22px;
    border-top: 1px solid var(--border-subtle);
    padding-top: 16px;
  }

  .instructions-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
    margin-bottom: 10px;
  }

  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 10px;
  }

  .ecosystem-strip {
    margin-top: 18px;
    padding: 12px 14px;
    background: rgba(11, 14, 20, 0.72);
    border: 1px solid var(--border-subtle);
    border-radius: 10px;
  }

  .ecosystem-title {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--text-muted);
    margin-bottom: 8px;
  }

  .ecosystem-links {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  .eco-card {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    text-decoration: none;
    transition: border-color 0.15s ease, background 0.15s ease, transform 0.12s ease;
  }

  .eco-card:hover {
    border-color: rgba(59, 130, 246, 0.45);
    background: #1c222e;
    transform: translateY(-1px);
  }

  .eco-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .eco-desc {
    font-size: 10.5px;
    color: var(--text-secondary);
    line-height: 1.35;
  }

  .tab-btn {
    background: transparent;
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
    padding: 6px 12px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
  }

  .tab-btn.active {
    background: var(--bg-elevated);
    color: var(--text-primary);
    border-color: #3b82f6;
  }

  .tab-content {
    display: none;
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.6;
    background: var(--bg-input);
    padding: 12px 14px;
    border-radius: 6px;
    border: 1px solid var(--border-subtle);
  }

  .tab-content.active { display: block; }
  .tab-content ol {
    padding-left: 18px;
  }
  .tab-content li {
    margin-bottom: 4px;
  }

  /* Responsive Rules: Mobile, Tablet Portrait, and Landscape */
  @media (max-width: 640px) {
    body {
      padding: 16px 10px;
    }
    .container {
      padding: 20px 14px;
      border-radius: 12px;
    }
    h1 {
      font-size: 16px;
    }
    .ecosystem-links {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 440px) {
    .container {
      padding: 16px 12px;
    }
    .input-wrapper {
      flex-wrap: wrap;
    }
    .key-input {
      width: 100%;
      flex: 1 1 100%;
    }
    .btn-icon {
      flex: 0 0 38px;
      height: 36px;
    }
    .btn-test {
      flex: 1 1 auto;
      height: 36px;
    }
    .actions {
      grid-template-columns: 1fr;
    }
    .btn-full {
      grid-column: auto;
    }
    .url-label {
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
    }
  }

  @media (orientation: landscape) and (max-height: 600px) {
    body {
      align-items: flex-start;
      padding: 12px 8px;
    }
    .container {
      margin: 8px auto;
      padding: 18px 16px;
    }
    .header {
      margin-bottom: 14px;
      padding-bottom: 12px;
    }
  }

  .footer-credits {
    margin-top: 22px;
    padding-top: 16px;
    border-top: 1px solid var(--border-subtle);
    font-size: 11.5px;
    line-height: 1.5;
    color: var(--text-muted);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    text-align: center;
  }

  .footer-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 6px 10px;
  }

  .footer-label {
    color: var(--text-muted);
    font-weight: 500;
  }

  .footer-credits a {
    color: var(--text-secondary);
    text-decoration: none;
    font-weight: 500;
    transition: color 0.15s ease;
  }

  .footer-credits a:hover {
    color: #93c5fd;
    text-decoration: underline;
  }

  .footer-credits .sep {
    color: var(--border-hover);
    user-select: none;
  }
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <div class="title-row">
      <div class="title-left">
        <img src="/logo.svg" alt="Torbox Logo" class="logo-img" />
        <h1>${ADDON_NAME}</h1>
        <span class="version-pill">v2.1</span>
      </div>
      <a href="https://github.com/Biraj2004/torbox-library-sync-addon" target="_blank" rel="noopener noreferrer" class="github-link" title="GitHub Repository" aria-label="GitHub Repository">
        <svg viewBox="0 0 16 16">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
        </svg>
      </a>
    </div>
    <p class="subtitle">Stream cached movies and TV series directly from your personal TorBox cloud in Stremio and Nuvio.</p>
  </div>

  ${
    hasEnvKeys
      ? `<div class="env-banner">
          <svg class="banner-icon" viewBox="0 0 16 16"><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0zm-3.97-3.03a.75.75 0 0 0-1.08.022L7.477 9.417 5.384 7.323a.75.75 0 0 0-1.06 1.06L6.97 11.03a.75.75 0 0 0 1.079-.02l3.992-4.99a.75.75 0 0 0-.01-1.05z"/></svg>
          <div><strong>Environment Configuration Loaded:</strong> Keys detected from your server. Install directly or generate sealed <code>enc3_</code> portable links below.</div>
        </div>`
      : `<div class="crypto-banner">
          <svg class="banner-icon" viewBox="0 0 16 16"><path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7A1.5 1.5 0 0 0 3 8.5v5A1.5 1.5 0 0 0 4.5 15h7a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 11.5 7V4.5A3.5 3.5 0 0 0 8 1zm2 6H6V4.5a2 2 0 1 1 4 0V7z"/></svg>
          <div><strong>HKDF + AES-256-GCM Sealed:</strong> Keys are sealed into an AAD-bound <code>enc3_</code> token (legacy <code>enc2_</code>/<code>enc_</code> links remain supported). Raw API keys never appear in stream URLs.</div>
        </div>`
  }

  <form id="configForm" autocomplete="off" onsubmit="return false;">
    <!-- TorBox API Key (Required) -->
    <div class="field-group">
      <div class="label-row">
        <label for="torbox">TorBox API Key</label>
        <span class="tag-required">Required</span>
      </div>
      <div class="field-desc">Your personal token from torbox.app/settings</div>
      <div class="input-wrapper">
        <input id="torbox" type="text" class="key-input" spellcheck="false" placeholder="${torboxPlaceholder}" value="" autocomplete="off" autocorrect="off" autocapitalize="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" />
        <button type="button" class="btn-icon" id="toggleTorboxBtn" title="Show or hide key" aria-label="Show or hide TorBox key">
          <svg viewBox="0 0 16 16"><path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8zM1.173 8a13.133 13.133 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.133 13.133 0 0 1 14.828 8c-.058.087-.122.183-.195.288-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5c-2.12 0-3.879-1.168-5.168-2.457A13.134 13.134 0 0 1 1.172 8z"/><path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0z"/></svg>
        </button>
        <button type="button" class="btn-test" id="testTorboxBtn">Test Key</button>
      </div>
      <div class="test-status" id="torboxStatus"></div>
    </div>

    <!-- MDBList API Key (Optional) -->
    <div class="field-group">
      <div class="label-row">
        <label for="mdblist">MDBList API Key</label>
        <span class="tag-optional">Optional</span>
      </div>
      <div class="field-desc">Used for alternative titles, international releases, and fuzzy searches</div>
      <div class="input-wrapper">
        <input id="mdblist" type="text" class="key-input" spellcheck="false" placeholder="${mdblistPlaceholder}" value="" autocomplete="off" autocorrect="off" autocapitalize="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" />
        <button type="button" class="btn-icon" id="toggleMdblistBtn" title="Show or hide key" aria-label="Show or hide MDBList key">
          <svg viewBox="0 0 16 16"><path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8zM1.173 8a13.133 13.133 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.133 13.133 0 0 1 14.828 8c-.058.087-.122.183-.195.288-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5c-2.12 0-3.879-1.168-5.168-2.457A13.134 13.134 0 0 1 1.172 8z"/><path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0z"/></svg>
        </button>
        <button type="button" class="btn-test" id="testMdblistBtn">Test Key</button>
      </div>
      <div class="test-status" id="mdblistStatus"></div>
    </div>

    <!-- TVDB API Key (Optional) -->
    <div class="field-group">
      <div class="label-row">
        <label for="tvdb">TVDB API Key</label>
        <span class="tag-optional">Optional</span>
      </div>
      <div class="field-desc">Used for TV series season packs and complex episode mapping</div>
      <div class="input-wrapper">
        <input id="tvdb" type="text" class="key-input" spellcheck="false" placeholder="${tvdbPlaceholder}" value="" autocomplete="off" autocorrect="off" autocapitalize="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" />
        <button type="button" class="btn-icon" id="toggleTvdbBtn" title="Show or hide key" aria-label="Show or hide TVDB key">
          <svg viewBox="0 0 16 16"><path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8zM1.173 8a13.133 13.133 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.133 13.133 0 0 1 14.828 8c-.058.087-.122.183-.195.288-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5c-2.12 0-3.879-1.168-5.168-2.457A13.134 13.134 0 0 1 1.172 8z"/><path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0z"/></svg>
        </button>
        <button type="button" class="btn-test" id="testTvdbBtn">Test Key</button>
      </div>
      <div class="test-status" id="tvdbStatus"></div>
    </div>

    <div class="actions">
      <button type="button" class="btn btn-primary" id="installStremioBtn" disabled>Install in Stremio</button>
      <button type="button" class="btn btn-secondary" id="installNuvioBtn" disabled>Open in Nuvio Web</button>
      <button type="button" class="btn btn-secondary btn-full" id="copyUrlBtn" disabled>Copy Addon Manifest URL</button>
    </div>

    <div class="url-box-container">
      <div class="url-label">
        <span>GENERATED MANIFEST URL</span>
        <span id="cryptoBadge">AES-256-GCM Encrypted</span>
      </div>
      <div class="url-box" id="urlBox">Enter your TorBox API key to generate an installable link...</div>
    </div>
  </form>

  <div class="instructions">
    <div class="instructions-title">Installation &amp; WebDL Matching Guides</div>
    <div class="tabs">
      <button type="button" class="tab-btn active" data-tab="stremio-guide">Stremio</button>
      <button type="button" class="tab-btn" data-tab="nuvio-guide">Nuvio</button>
      <button type="button" class="tab-btn" data-tab="matching-guide">WebDL &amp; IDs</button>
    </div>
    <div class="tab-content active" id="stremio-guide">
      <ol>
        <li>Ensure your TorBox API key is entered and verified above.</li>
        <li>Click <strong>Install in Stremio</strong> to launch the app directly.</li>
        <li>Or click <strong>Copy Addon Manifest URL</strong> and paste it into the search bar in Stremio's Community Addons page.</li>
      </ol>
    </div>
    <div class="tab-content" id="nuvio-guide">
      <ol>
        <li>Click <strong>Open in Nuvio Web</strong> (copies your manifest URL automatically) or click <strong>Copy Addon Manifest URL</strong>.</li>
        <li>Open custom <a href="https://nuvio-web-enhanced-rho.vercel.app/" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;">Nuvio Web Enhanced</a> or the official <a href="https://nuvio.tv" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;">Nuvio (nuvio.tv)</a> Desktop / Mobile client.</li>
        <li>Navigate to <strong>Settings</strong> &rarr; <strong>Plugins / Addons</strong> &rarr; <strong>Add Custom Addon</strong>.</li>
        <li>Paste your generated <code>enc3_</code> manifest URL and confirm.</li>
      </ol>
    </div>
    <div class="tab-content" id="matching-guide">
      <ol>
        <li><strong>PixelDrain / Web Downloads:</strong> Paste direct download links (e.g. <code>pixeldrain.com/api/file/&lt;id&gt;?download</code>) into TorBox Web Downloads so the <code>.mkv</code> filename is preserved.</li>
        <li><strong>Zero-Ambiguity Exact Lock:</strong> Include <code>[tt1234567]</code> or <code>[tmdb-12345]</code> in the TorBox tag or filename for instant, rename-proof matching.</li>
        <li><strong>Regional &amp; Bengali Catalogs:</strong> Pairs seamlessly with <a href="https://dupur-matinee.newkid.workers.dev/" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;">Dupur Matinee</a> and <a href="https://uni-metadata-sync.newkid.workers.dev/" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;">UnifiedMeta</a>.</li>
      </ol>
    </div>
  </div>

  <div class="ecosystem-strip">
    <div class="ecosystem-title">Hosted Ecosystem Suite</div>
    <div class="ecosystem-links">
      <a href="https://uni-metadata-sync.newkid.workers.dev/" target="_blank" rel="noopener noreferrer" class="eco-card">
        <span class="eco-name">UnifiedMeta &nearr;</span>
        <span class="eco-desc">Metadata &amp; anime catalog sync</span>
      </a>
      <a href="https://dupur-matinee.newkid.workers.dev/" target="_blank" rel="noopener noreferrer" class="eco-card">
        <span class="eco-name">Dupur Matinee &nearr;</span>
        <span class="eco-desc">Curated Bengali cinema archive</span>
      </a>
      <a href="https://nuvio-web-enhanced-rho.vercel.app/" target="_blank" rel="noopener noreferrer" class="eco-card">
        <span class="eco-name">Nuvio Web &nearr;</span>
        <span class="eco-desc">Streaming web client</span>
      </a>
    </div>
  </div>

  <footer class="footer-credits">
    <div class="footer-row">
      <span>Crafted by <a href="https://iambiraj.vercel.app" target="_blank" rel="noopener noreferrer">Biraj Sarkar</a></span>
      <span class="sep">•</span>
      <a href="https://github.com/Biraj2004/torbox-library-sync-addon/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">GNU AGPLv3</a>
    </div>
    <div class="footer-row">
      <span class="footer-label">Hosted Suite:</span>
      <a href="https://uni-metadata-sync.newkid.workers.dev/" target="_blank" rel="noopener noreferrer">UnifiedMeta</a>
      <span class="sep">•</span>
      <a href="https://dupur-matinee.newkid.workers.dev/" target="_blank" rel="noopener noreferrer">Dupur Matinee</a>
      <span class="sep">•</span>
      <a href="https://nuvio-web-enhanced-rho.vercel.app/" target="_blank" rel="noopener noreferrer">Nuvio Web</a>
    </div>
    <div class="footer-row">
      <span>Personal Stateless Sync</span>
      <span class="sep">•</span>
      <a href="https://github.com/Biraj2004/torbox-library-sync-addon" target="_blank" rel="noopener noreferrer">Source Code</a>
      <span class="sep">•</span>
      <a href="https://github.com/Biraj2004/torbox-library-sync-addon/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">Security</a>
    </div>
  </footer>
</div>

<script>
(function() {
  'use strict';

  var currentToken = ${JSON.stringify(initialEncryptedToken)};
  var initialServerToken = currentToken;
  var debounceTimer = null;

  function cleanInput(val) {
    if (!val) return "";
    return val.trim().replace(/^["']|["']$/g, "").replace(/^bearer\s+/i, "").trim();
  }

  // Seal credentials server-side via same-origin HKDF + AES-256-GCM (zero encryption secret in client HTML)
  async function encryptConfigServer(cfg) {
    try {
      var res = await fetch('/api/encrypt-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg)
      });
      var data = await res.json();
      if (!res.ok || !data.token) {
        return { error: data.error || ('Encryption failed (HTTP ' + res.status + ')') };
      }
      return { token: data.token };
    } catch (e) {
      return { error: 'Network error while generating sealed link.' };
    }
  }

  function bindVisibilityToggle(inputId, btnId) {
    var input = document.getElementById(inputId);
    var btn = document.getElementById(btnId);
    btn.addEventListener('click', function() {
      input.classList.toggle('revealed');
      var isRevealed = input.classList.contains('revealed');
      btn.innerHTML = isRevealed
        ? '<svg viewBox="0 0 16 16"><path d="M13.359 11.238C15.06 9.72 16 8 16 8s-3-5.5-8-5.5a7.028 7.028 0 0 0-2.79.588l.77.771A5.944 5.944 0 0 1 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.134 13.134 0 0 1 14.828 8q-.086.13-.195.288c-.335.48-.83 1.12-1.465 1.755q-.247.248-.517.486z"/><path d="M11.297 9.176a3.5 3.5 0 0 0-4.474-4.474l.823.823a2.5 2.5 0 0 1 2.829 2.829zm-2.943 1.299.822.822a3.5 3.5 0 0 1-4.474-4.474l.823.823a2.5 2.5 0 0 0 2.829 2.829"/><path d="M3.35 5.47q-.27.24-.518.487A13.134 13.134 0 0 0 1.172 8l.195.288c.335.48.83 1.12 1.465 1.755C4.121 11.332 5.881 12.5 8 12.5c.716 0 1.39-.133 2.02-.36l.77.772A7.029 7.029 0 0 1 8 13.5C3 13.5 0 8 0 8s.939-1.721 2.641-3.238l.708.709zm10.296 8.884-12-12 .708-.708 12 12z"/></svg>'
        : '<svg viewBox="0 0 16 16"><path d="M16 8s-3-5.5-8-5.5S0 8 0 8s3 5.5 8 5.5S16 8 16 8zM1.173 8a13.133 13.133 0 0 1 1.66-2.043C4.12 4.668 5.88 3.5 8 3.5c2.12 0 3.879 1.168 5.168 2.457A13.133 13.133 0 0 1 14.828 8c-.058.087-.122.183-.195.288-.335.48-.83 1.12-1.465 1.755C11.879 11.332 10.119 12.5 8 12.5c-2.12 0-3.879-1.168-5.168-2.457A13.134 13.134 0 0 1 1.172 8z"/><path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM4.5 8a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0z"/></svg>';
    });
  }

  bindVisibilityToggle('torbox', 'toggleTorboxBtn');
  bindVisibilityToggle('mdblist', 'toggleMdblistBtn');
  bindVisibilityToggle('tvdb', 'toggleTvdbBtn');

  function manifestUrl(token) {
    return window.location.origin + '/' + token + '/manifest.json';
  }

  async function refresh() {
    var torbox = cleanInput(document.getElementById('torbox').value);
    var mdblist = cleanInput(document.getElementById('mdblist').value);
    var tvdb = cleanInput(document.getElementById('tvdb').value);

    var urlBox = document.getElementById('urlBox');
    var installStremio = document.getElementById('installStremioBtn');
    var installNuvio = document.getElementById('installNuvioBtn');
    var copyBtn = document.getElementById('copyUrlBtn');

    if (!torbox) {
      if (initialServerToken) {
        currentToken = initialServerToken;
        urlBox.textContent = manifestUrl(currentToken);
        urlBox.className = 'url-box active';
        installStremio.disabled = false;
        installNuvio.disabled = false;
        copyBtn.disabled = false;
        return;
      }
      currentToken = "";
      urlBox.textContent = 'Enter your TorBox API key to generate an installable link...';
      urlBox.className = 'url-box';
      installStremio.disabled = true;
      installNuvio.disabled = true;
      copyBtn.disabled = true;
      return;
    }

    var cfg = {
      torboxApiKey: torbox,
      mdblistApiKey: mdblist || undefined,
      tvdbApiKey: tvdb || undefined
    };

    var sealed = await encryptConfigServer(cfg);
    if (sealed && sealed.token) {
      currentToken = sealed.token;
      var fullUrl = manifestUrl(currentToken);
      urlBox.textContent = fullUrl;
      urlBox.className = 'url-box active';
      installStremio.disabled = false;
      installNuvio.disabled = false;
      copyBtn.disabled = false;
    } else {
      currentToken = "";
      urlBox.textContent = (sealed && sealed.error) ? sealed.error : 'Unable to seal manifest URL right now.';
      urlBox.className = 'url-box error-state';
      installStremio.disabled = true;
      installNuvio.disabled = true;
      copyBtn.disabled = true;
    }
  }

  function scheduleRefresh() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(refresh, 240);
  }

  ['torbox', 'mdblist', 'tvdb'].forEach(function(id) {
    var el = document.getElementById(id);
    el.addEventListener('input', scheduleRefresh);
    el.addEventListener('change', scheduleRefresh);
    el.addEventListener('paste', function() { setTimeout(scheduleRefresh, 20); });
    el.addEventListener('keyup', scheduleRefresh);
  });

  // Key Tester Helper with encrypted payload masking
  async function testServiceKey(serviceName, inputId, statusId, btnId) {
    var key = cleanInput(document.getElementById(inputId).value);
    var statusEl = document.getElementById(statusId);
    var btn = document.getElementById(btnId);

    if (!key && !initialServerToken) {
      statusEl.textContent = 'Please enter an API key first.';
      statusEl.className = 'test-status error';
      return;
    }

    btn.disabled = true;
    statusEl.textContent = 'Verifying key...';
    statusEl.className = 'test-status';

    try {
      var reqBody = key
        ? JSON.stringify({ apiKey: key, service: serviceName })
        : JSON.stringify({ token: initialServerToken, service: serviceName });

      var res = await fetch('/api/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: reqBody
      });
      var data = await res.json();
      if (data.valid) {
        var msg = 'Verified';
        if (data.plan) msg += ' (' + data.plan + ')';
        statusEl.textContent = msg;
        statusEl.className = 'test-status success';
        scheduleRefresh();
      } else {
        statusEl.textContent = data.error || 'Invalid API key';
        statusEl.className = 'test-status error';
      }
    } catch (e) {
      statusEl.textContent = 'Network error: ' + (e && e.message ? e.message : 'failed');
      statusEl.className = 'test-status error';
    } finally {
      btn.disabled = false;
    }
  }

  // Bind Tester Buttons
  document.getElementById('testTorboxBtn').addEventListener('click', function() {
    testServiceKey('torbox', 'torbox', 'torboxStatus', 'testTorboxBtn');
  });
  document.getElementById('testMdblistBtn').addEventListener('click', function() {
    testServiceKey('mdblist', 'mdblist', 'mdblistStatus', 'testMdblistBtn');
  });
  document.getElementById('testTvdbBtn').addEventListener('click', function() {
    testServiceKey('tvdb', 'tvdb', 'tvdbStatus', 'testTvdbBtn');
  });

  // Stremio Install
  document.getElementById('installStremioBtn').addEventListener('click', function() {
    if (!currentToken) return;
    window.location.href = manifestUrl(currentToken).replace(/^https?:/, 'stremio:');
  });

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_err) {
      // Fallback below for restricted webviews
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_err2) {
      return false;
    }
  }

  // Open custom hosted Nuvio Web Enhanced & pre-copy manifest URL
  document.getElementById('installNuvioBtn').addEventListener('click', async function() {
    if (!currentToken) return;
    await copyToClipboard(manifestUrl(currentToken));
    window.open('https://nuvio-web-enhanced-rho.vercel.app/settings', '_blank', 'noopener,noreferrer');
  });

  // Copy Addon Link (with safe fallback for non-HTTPS localhost / mobile webviews)
  document.getElementById('copyUrlBtn').addEventListener('click', async function() {
    if (!currentToken) return;
    var btn = document.getElementById('copyUrlBtn');
    var orig = btn.textContent;
    var copied = await copyToClipboard(manifestUrl(currentToken));
    btn.textContent = copied ? 'Copied to clipboard' : 'Select URL box below to copy';
    setTimeout(function() { btn.textContent = orig; }, 1800);
  });

  // Tab switcher
  document.querySelectorAll('.tab-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      document.querySelectorAll('.tab-btn').forEach(function(b) { b.classList.remove('active'); });
      document.querySelectorAll('.tab-content').forEach(function(c) { c.classList.remove('active'); });
      btn.classList.add('active');
      var targetId = btn.getAttribute('data-tab');
      document.getElementById(targetId).classList.add('active');
    });
  });

  // Initial load
  if (currentToken) {
    var urlBox = document.getElementById('urlBox');
    urlBox.textContent = manifestUrl(currentToken);
    urlBox.className = 'url-box active';
    document.getElementById('installStremioBtn').disabled = false;
    document.getElementById('installNuvioBtn').disabled = false;
    document.getElementById('copyUrlBtn').disabled = false;
  }
})();
</script>
</body>
</html>`;
}
