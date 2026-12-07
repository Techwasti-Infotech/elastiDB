## Summary

<!-- Describe what this PR changes and why. Link any related issue. -->

## Type of Change

- [ ] Bug fix (`fix:`)
- [ ] New feature (`feat:`)
- [ ] Documentation / screenshots (`docs:`)
- [ ] Refactor / chore (`chore:` / `refactor:`)

## Security & Read-Only Guard Checklist

- [ ] Verified AI Copilot / chat remains strictly **read-only** (no autonomous `PUT`/`DELETE`/`PATCH` or mutating `POST` execution)
- [ ] Verified any new MCP or LLM tool definitions are vetted by `readonlyGuard.ts`
- [ ] No hardcoded API keys, tokens, or cluster credentials

## Testing Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm run test:unit` passes
- [ ] `npm run build` succeeds (`dist/manifest.json` MV3 valid)
- [ ] `npm run test:e2e` passes with zero console/page errors

## Screenshots (if UI changed)

<!-- Attach before/after screenshots or run `node scripts/capture-screenshots.mjs` -->
