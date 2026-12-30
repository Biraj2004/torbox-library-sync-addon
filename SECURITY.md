# Security & Compliance Policy

## 1. Stateless Architecture & Privacy

`Torbox Library Sync Addon` is built with a **stateless, zero-persistence privacy architecture**:

1. **No Database or Persistent Storage:**
   The server has no database, file cache, session store, or cookie mechanism for user credentials.
2. **Server-Sealed `enc3_` Configuration Tokens (Backward-Compatible with `enc2_` / `enc_`):**
   API keys entered on `/configure` are sealed server-side via same-origin `POST /api/encrypt-config` (`HKDF-SHA-256` + `AES-256-GCM` with Additional Authenticated Data `AAD`) into opaque `enc3_` manifest tokens, while legacy `enc2_` and `enc_` links continue resolving cleanly. No `.env` keys are rendered in HTML `<input>` values, and no encryption salts are exposed to client JavaScript.
3. **Key-Stripped `/play/` CDN Redirects:**
   `/stream/*.json` payloads never embed your raw `TORBOX_API_KEY`. Stream links use `/:config/play/:mediaType/:itemId/:fileId` (or `/play/...` for single-user `.env` instances), which resolves a temporary signed CDN link from TorBox server-side (`redirect=false`) and returns an HTTP `302` (`Cache-Control: private, no-store`).
4. **Multi-Tenant Key Isolation & Rate Limits:**
   When hosted publicly on Vercel (`https://torbox-library-sync-addon.vercel.app`), the host does not share or expose any API keys, caches item lists keyed strictly by `sha256(apiKey)`, rate-limits `/api/*` endpoints, and rejects cross-origin `POST /api/*` requests with `403`.

---

## 2. License Enforcement, Mandatory Attribution & Copyleft Terms

This project is licensed under the **GNU Affero General Public License v3.0 (GNU AGPLv3)**.

### Strict Conditions for Use, Modification, and Distribution:

1. **Mandatory Author Attribution:**
   Any deployment, fork, redistribution, or derivative work based on or incorporating code from this project **MUST** conspicuously retain all copyright notices and credit the original author:
   - **Original Author:** **Biraj Sarkar** ([https://iambiraj.vercel.app](https://iambiraj.vercel.app))
   - **Repository:** [`https://github.com/Biraj2004/torbox-library-sync-addon`](https://github.com/Biraj2004/torbox-library-sync-addon)
   - Removing, obscuring, or replacing author attributions is a direct violation of Section 5 and Section 7 of the GNU AGPLv3.

2. **Strict Copyleft (No Closed Source Allowed):**
   - **Network Service Provision (AGPLv3 Section 13):** If you run a modified or unmodified version of this addon on a server (e.g., Vercel, Docker, Render, self-hosted VPS) accessible over a computer network, you **MUST** make the complete Corresponding Source Code publicly available to all users interacting with the service at no charge under the terms of the GNU AGPLv3.
   - **Prohibition of Proprietary Derivatives:** You **CANNOT** incorporate this code into proprietary, closed-source software, commercial closed addons, or paid closed services.
   - **Inherited Copyleft:** Any software that links, combines, or derives from this repository must itself be licensed entirely under the GNU AGPLv3 or compatible copyleft licenses.

3. **Reporting License Violations:**
   If you discover any closed-source forks, instances hosted without disclosing corresponding source code, or unauthorized removal of author credits, report them immediately to the author.

---

## 3. Supported Versions

| Version | Supported          | License      |
| ------- | ------------------ | ------------ |
| 2.1.x   | :white_check_mark: | GNU AGPLv3   |
| 2.0.x   | :white_check_mark: | GNU AGPLv3   |
| < 2.0.0 | :x:                | Deprecated   |

---

## 4. Reporting a Security Vulnerability

If you discover a security issue or vulnerability, please do not open a public issue. Instead, report it privately to:

**Biraj Sarkar**  
Website: [https://iambiraj.vercel.app](https://iambiraj.vercel.app)  
GitHub: [@Biraj2004](https://github.com/Biraj2004)  
Email: [birajsarkar67@gmail.com](mailto:birajsarkar67@gmail.com)

Please include:
- A detailed description of the vulnerability.
- Steps or proof-of-concept to reproduce the problem.
- Any suggested fixes or mitigations.

You will receive an acknowledgment within 48 hours.
