# Contributing to OpenFeedback

We use **GitHub Flow (Trunk-Based)** + **Conventional Commits** + **Google Release Please**.

## Branch Strategy

- `main`: always releasable. Every merge into `main` triggers CI and updates the automated Release Please PR.
- Feature/fix branches: create short-lived branches from `main` using descriptive prefixes:
  - `feat/<short-name>` — new capabilities
  - `fix/<short-name>` — bug fixes
  - `docs/<short-name>` — documentation, FAQ, Wiki, thesis updates
  - `chore/<short-name>` — tooling, CI, dependencies

> Note: Do **not** manually bump versions or edit `CHANGELOG.md`. Release Please opens and maintains the Release PR automatically.

## Conventional Commits

Every PR title / commit merged into `main` must follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat(widget): add manual highlight and blackout annotation`
- `fix(server): handle empty XPath in DOM anchor`
- `security(mcp): enforce strict OAuth 2.1 audience check`
- `docs(readme): add Cloudflare Workers 1-click deploy guide`

## Local Verification

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
```
