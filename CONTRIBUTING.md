# Contributing to ElastiDB

Thank you for contributing to **ElastiDB**! Whether you are adding new Elasticsearch/OpenSearch capabilities, improving the Architect & Developer Lab, supporting additional LLM/MCP standards, or fixing bugs, please follow the workflow and safety guidelines below.

---

## Prerequisites

- **Node.js** `>= 20` (tested on `v22.15.0`)
- **npm** `>= 10`
- **Google Chrome** or **Playwright Chromium** for testing unpacked MV3 builds

---

## Local Development Setup

```bash
git clone <your-fork-url>
cd elastiDB
npm install
```

### Common Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server for rapid UI iteration |
| `npm run typecheck` | Run strict TypeScript checking (`tsc --noEmit`) |
| `npm run build` | Typecheck and build MV3 Chrome Extension into `dist/` |
| `npm run test:unit` | Run Vitest unit tests (`tests/unit/**/*.test.ts`) |
| `npm run test:e2e` | Run Playwright E2E tests against built `dist/` extension |
| `npm test` | Run both unit tests and E2E tests |

To load your local build in Chrome:
1. Run `npm run build`.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and choose `dist/`.
3. After code changes, re-run `npm run build` and click the reload icon on the ElastiDB card in `chrome://extensions`.

---

## Non-Negotiable Security & Quality Rules

1. **Preserve the Read-Only AI Copilot Boundary**:
   - Any feature, tool, or MCP integration exposed to the AI Copilot **must** pass through [src/services/readonlyGuard.ts](src/services/readonlyGuard.ts).
   - Never allow autonomous `PUT`, `DELETE`, `PATCH`, or mutating `POST` requests (`_doc`, `_bulk`, `_update`, `_delete_by_query`, `_reindex`, `_close`, `_aliases`, etc.) to execute from chat.
   - Write requests asked in chat must produce a `WriteQuerySuggestion` card for manual user review in the REST Console.
2. **Prevent Hallucinations**:
   - Ground AI answers and Architect Lab audits strictly on live cluster tool outputs and deterministic calculations.
3. **Extension Manifest Hygiene**:
   - Keep `public/manifest.json` minimal and Manifest V3 compliant. Avoid adding unnecessary permissions without justification in your PR.
4. **Tests Required**:
   - All new services or bug fixes require unit tests in `tests/unit/`.
   - Any UI flow or extension integration change must keep `tests/e2e/extension.spec.ts` passing with zero console or uncaught page errors.

---

## Commit Message Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat:` — New user-facing or developer feature
- `fix:` — Bug fix
- `docs:` — Documentation or screenshot updates
- `test:` — Unit or E2E test additions/updates
- `chore:` — Build, CI, or dependency maintenance

Example: `feat(architect): add ILM policy inspector tab`

---

## Submitting Changes

Please review the [Pull Request Guide](docs/PULL_REQUEST_GUIDE.md) before opening your PR so it passes CI and maintainer review on the first try.
