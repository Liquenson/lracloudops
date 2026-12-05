# CI/CD Pipeline — LRA Cloud Operations

## Overview

CI is handled by GitHub Actions. Deployment is handled automatically by Cloudflare Pages via direct GitHub integration — no deploy step lives in the workflow.

## Workflow: `.github/workflows/build.yml`

**Triggers:**
- Push to `main` and `v3/clean-slate`
- Pull requests targeting `main`

**Concurrency:** one run per `workflow + ref` — in-progress runs are cancelled when a new commit is pushed.

## Steps

| Step | Tool | Purpose |
|---|---|---|
| Checkout | `actions/checkout` pinned to a full commit SHA | Clone repo |
| Setup Node.js | `actions/setup-node` pinned to a full commit SHA (Node 22.23.4, npm cache) | Runtime + cache |
| Install dependencies | `npm ci` | Reproducible install from `package-lock.json` |
| Security audit | `npm audit --audit-level=moderate` | Fail CI on moderate, high or critical advisories |
| Lint | `npm run lint` | ESLint on `src` |
| Type check | `npx astro check` | TypeScript + Astro template type errors |
| Build | `npm run build` | Astro static build → `./dist/` |
| Verify output | Count generated HTML pages | Ensure the build produced pages |
| Browser tests | Playwright + Chromium | Page/navigation and axe-core WCAG 2.2 AA checks |

All workflows declare minimal top-level `GITHUB_TOKEN` permissions. The build workflow and Lighthouse/SEO workflows pin GitHub Actions by full commit SHA. `auto-merge-dependabot.yml` uses `pull_request_target`, does not check out PR code, and requests auto-merge only for minor/patch updates. Repository branch protection must require the build checks for auto-merge to wait for them.

The weekly Lighthouse workflow scans production URLs and currently uploads reports to Lighthouse CI's temporary public storage. Do not put sensitive page data into those runs. Local verification can override the upload target to filesystem.

## How to Add a New Step

1. Edit `.github/workflows/build.yml`
2. Add your step under `jobs.build.steps` in the correct position (after `npm ci`, before `Build` is typical for validators)
3. Use `continue-on-error: true` for advisory checks that should not block merges
4. Commit and push — GitHub Actions picks up the change automatically

Example step template:
```yaml
- name: My new check
  run: npx my-tool --flag
  continue-on-error: true   # remove if this should be a hard gate
```

## Secrets

The build workflow requires no repository secrets. Other automation uses configured secrets only in their respective workflows: Cloudflare deploy hook, Resend, Anthropic, and the scanner's GitHub token. The production Lighthouse workflow uses public temporary report storage; it does not require `GITHUB_TOKEN`.

If you add steps that need AWS, SonarCloud, or other external services:

| Secret name | Purpose | Where to add |
|---|---|---|
| `CLOUDFLARE_DEPLOY_HOOK_URL` | Trigger a Pages rebuild | Actions secrets |
| `RESEND_API_KEY` | Send contact follow-ups and scan reports | Actions secrets |
| `ANTHROPIC_API_KEY` | Smart-scan report generation | Actions secrets |
| `AGENT_GITHUB_TOKEN` | Read scanner repositories | Actions secrets |

Secrets are configured in **Settings → Secrets and variables → Actions** on the GitHub repository.

## Deployment

Deployment is **not** part of the GitHub Actions workflow. Cloudflare Pages monitors the `main` branch directly:

1. `main` receives a new commit
2. Cloudflare Pages triggers an automatic build using its own Node.js environment
3. The site is deployed to `https://lracloudops.com`

Preview deployments are created automatically for pull requests.

## Dependabot

Configured in `.github/dependabot.yml`:
- **Schedule:** weekly
- **Ecosystem:** npm
- **Max open PRs:** 5
- **Ignored:** major version bumps (to avoid breaking changes without review)
- **Labels:** `dependencies`

## Local Validation Before Push

```bash
npm ci                           # clean install
npm audit --audit-level=moderate # security check
npm run lint                     # ESLint
npx astro check                  # type check
npm run build                    # production build
npm test                         # Playwright + axe-core
```
