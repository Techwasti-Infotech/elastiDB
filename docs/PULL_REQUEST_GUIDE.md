# Pull Request Guide

This guide explains how to prepare, validate, and submit a high-quality Pull Request (PR) for **ElastiDB**.

---

## 1. Branching Strategy

1. Sync your fork or local `main` branch:
   ```bash
   git checkout main
   git pull origin main
   ```
2. Create a descriptive feature or fix branch:
   ```bash
   git checkout -b feat/your-feature-name
   # or
   git checkout -b fix/issue-description
   ```

---

## 2. Pre-PR Verification Checklist

Before pushing and opening a PR, verify all four checks pass locally:

```bash
npm run typecheck
npm run test:unit
npm run build
npm run test:e2e
```

If your PR modifies UI screens or adds major visual features, regenerate screenshots and inspect them:

```bash
node scripts/capture-screenshots.mjs
```

---

## 3. What Reviewers Look For

- **Focused Scope**: Keep PRs small and single-purpose. Split unrelated refactors into separate PRs.
- **Read-Only Copilot Safety**: Any changes touching `src/services/readonlyGuard.ts`, `src/services/llmClient.ts`, or `src/services/mcpClient.ts` must include explicit tests proving write/mutating actions remain blocked in chat.
- **No Unhandled Errors**: E2E tests assert zero `pageerror` and zero `console.error` events. Handle offline/CORS/API errors gracefully in the UI.
- **Documentation**: Update [README.md](README.md), [docs/USAGE_GUIDE.md](USAGE_GUIDE.md), or [docs/ARCHITECTURE.md](ARCHITECTURE.md) when adding user-facing features or configuration options.

---

## 4. CI Pipeline Checks

Every PR targeting `main` or `master` automatically triggers [.github/workflows/ci.yml](../.github/workflows/ci.yml):
1. `npm ci` & `npm run typecheck`
2. `npm run test:unit` (Vitest)
3. `npm run build` + `manifest.json` MV3 check
4. `npm run test:e2e` (Playwright loading `dist/` into Chromium)
5. Packaging `elastidb-chrome-extension.zip` artifact for manual QA testing.

Once CI is green and review comments are resolved, maintainers will squash-merge your PR into `main`.
