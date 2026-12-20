---
name: ai-sdlc-mcp-vibium-testing
description: Guidance for creating or modifying Vibium Tests.
---

# AI SDLC MCP Webapp Testing Skill

Use this skill when you are modifying the Node + Express app's end-to-end tests. Follow the instructions and guidelines to keep the
behavior and test suites in sync.

## Instructions

- Keep the app running during tests: `npm start` in a separate terminal.
- Validate and preserve the upload flow (multipart form to `/pictures/upload`).
- Ensure uploaded images are served from `/uploads` and appear on `/pictures`.
- Keep health check semantics stable: `GET /health` returns JSON with status
  and timestamp.

## Examples

- "Add a new gallery view" -> update `/pictures` HTML and add tests in only `tests/vibium/`.


## Guidelines

- Only write Vibium tests - do not write playwright tests.
- Use `tests/helpers.ts` for shared logic whenever possible.
- Respect current limits: only image types, 10MB max.
- Prefer stable selectors in tests; avoid brittle DOM queries.
- If adding a new endpoint, add a corresponding test and update docs.

## Vibium 26.x API notes

- Start with `startVibiumWithTimeout()` from `tests/helpers.ts`; it returns `{ bro, vibe }`. Stop with `await bro.stop()` (`launch()` and `quit()` no longer exist).
- `vibe.find('...')` with a plain string is a natural-language description and needs AI configured. For CSS use `vibe.find({ css: '...' })`; prefer semantic locators like `{ role: 'button', name: 'Upload Picture' }`.
- Upload files with `element.setFiles([path])`, mock the network with `vibe.route()`, and collect errors with `vibe.onError('collect')`.
- See `tests/vibium/latest-features.spec.ts` for working examples.
