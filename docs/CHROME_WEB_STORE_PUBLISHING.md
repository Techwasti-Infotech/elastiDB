# Publishing ElastiDB to the Chrome Web Store

This guide walks through everything needed to package, submit, and automate releases of **ElastiDB** (`public/manifest.json`, Manifest V3) to the Chrome Web Store.

---

## 1. Prerequisites

1. **Chrome Web Store Developer Account**:
   - Sign in to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
   - Pay the one-time USD $5 developer registration fee and complete account verification (2FA + contact email verification).
2. **Clean Production Build**:
   - Ensure all checks pass before packaging:
     ```bash
     npm ci
     npm run typecheck
     npm run test:unit
     npm run build
     npm run test:e2e
     ```
3. **Privacy Policy URL**:
   - Because ElastiDB uses `storage` and `host_permissions`, Google requires a publicly accessible Privacy Policy URL (e.g., hosted on GitHub Pages or a dedicated page in your repository explaining that cluster URLs, queries, and LLM keys are stored locally in the user's browser and sent only to the user-configured Elasticsearch/LLM/MCP endpoints).

---

## 2. Package the Extension ZIP

The Chrome Web Store expects a `.zip` whose **root** contains `manifest.json` (not wrapped inside an outer `dist/` folder).

### Option A: Package Locally (Windows PowerShell)

```powershell
npm run build
Compress-Archive -Path dist\* -DestinationPath elastidb-chrome-extension.zip -Force
```

### Option B: Package Locally (Linux / macOS)

```bash
npm run build
cd dist && zip -r ../elastidb-chrome-extension.zip .
```

### Option C: Download from GitHub Actions

Every push to `main` runs [.github/workflows/ci.yml](../.github/workflows/ci.yml) and uploads `elastidb-chrome-extension.zip` as a workflow artifact ready for upload.

---

## 3. Store Listing Details

In the Developer Dashboard, click **New Item** → upload `elastidb-chrome-extension.zip`, then complete the **Store listing** tab:

- **Title** (`manifest.json` `name`, 57/75 chars):
  `ElastiDB — Elasticsearch & OpenSearch Studio + AI Copilot`
- **Summary** (`manifest.json` `description`, 130/132 chars):
  `Manage Elasticsearch & OpenSearch clusters with visual shard matrices, query studio, and a strictly read-only AI Copilot with MCP support.`
- **Category**: `Developer Tools`
- **Language**: `English`
- **Store Icon**: Upload `public/icons/icon128.png` (`128×128` PNG).
- **Screenshots**: Chrome Web Store requires `1280×800` or `640×400` PNG/JPEG (no alpha channel / 24-bit recommended). You can resize the captured `docs/screenshots/*.png` (`1440×900`) to `1280×800` before uploading (e.g., `01-dashboard.png`, `02-nodes-shards.png`, `06-architect-audit.png`, `07-schema-diff-ts.png`, `08-ai-copilot-readonly.png`).

---

## 4. Privacy Practices & Permission Justifications

In the **Privacy practices** tab, provide clear explanations for each declared permission in [public/manifest.json](../public/manifest.json):

### Single Purpose Description
> ElastiDB provides a browser-based studio for managing user-configured Elasticsearch and OpenSearch clusters, auditing cluster architecture, running queries, and assisting users via a strictly read-only AI Copilot.

### Permission Justifications

| Field | Justification to Enter in CWS Dashboard |
|---|---|
| `storage` | Stores user-configured cluster profiles, saved REST queries, query history, LLM provider configs, and MCP server configs locally (`chrome.storage.local`), and holds optional session-only credentials in `chrome.storage.session`. |
| `tabs` | Opens the full-page ElastiDB studio (`index.html`) in a new browser tab when the user clicks actions in the toolbar popup (`popup.html`). |
| `host_permissions` (`http://*/*`, `https://*/*`) | Required so users can connect directly from the extension to their own self-hosted, local (`localhost`), VPC, or cloud Elasticsearch/OpenSearch clusters, user-configured LLM APIs (OpenAI, Gemini, Anthropic, Ollama), and user-configured MCP servers without being blocked by target server CORS restrictions. No remote hosts are contacted without explicit user configuration. |
| **Remote Code** | **No** — all JavaScript/CSS is bundled inside the extension package (`dist/`). No remote scripts are loaded or evaluated. |

### Data Usage Disclosures
- Declare that ElastiDB does **not** collect, sell, or transmit user data to developer-owned servers. Network requests go solely from the user's browser to the cluster, LLM, and MCP endpoints explicitly configured by the user.

---

## 5. Automated Publishing via GitHub Actions

[.github/workflows/release.yml](../.github/workflows/release.yml) can automatically build, test, package, create a GitHub Release, and publish to the Chrome Web Store whenever you push a version tag (e.g. `v1.0.1`).

### One-Time Setup for Automated CWS Upload

1. Obtain Chrome Web Store API OAuth credentials (`CLIENT_ID`, `CLIENT_SECRET`, `REFRESH_TOKEN`) via Google Cloud Console (enable the **Chrome Web Store API**) and find your `CHROME_EXTENSION_ID` from the CWS Developer Dashboard URL after creating the initial draft item.
2. In your GitHub repository **Settings → Secrets and variables → Actions**:
   - Add **Repository Secrets**:
     - `CHROME_EXTENSION_ID`
     - `CHROME_CLIENT_ID`
     - `CHROME_CLIENT_SECRET`
     - `CHROME_REFRESH_TOKEN`
   - Add **Repository Variable**:
     - `ENABLE_CWS_PUBLISH` = `true`

### Releasing a New Version

1. Bump `"version"` in both `package.json` and `public/manifest.json` (e.g., `"1.0.1"`).
2. Commit and tag:
   ```bash
   git add package.json public/manifest.json
   git commit -m "chore: bump version to 1.0.1"
   git tag v1.0.1
   git push origin main --tags
   ```
3. GitHub Actions will verify all tests, build `dist/`, attach `elastidb-chrome-extension-v1.0.1.zip` to the GitHub Release, and upload/submit the package to the Chrome Web Store.

---

## 6. Submitting for Review

1. Complete the **Distribution** tab (visibility: `Public` or `Unlisted`, regions).
2. Click **Save draft** → **Submit for review**.
3. Initial Manifest V3 reviews with broad `host_permissions` typically take **1–5 business days**; provide clear test instructions in the reviewer notes if needed (e.g., noting users connect to their own Elasticsearch/OpenSearch instance or `http://localhost:9200`).
