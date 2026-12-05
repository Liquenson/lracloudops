# LRA CloudOps — Architecture

## Overview

lracloudops.com is a static site (Astro 7 + Cloudflare Pages)
with two external Cloudflare Workers and GitHub Actions automation.

## Site Architecture

```
Visitor
  │
  ▼
Cloudflare Pages (lracloudops.com)
  │
  ├── ChatWidget → lracloudops-agent.liquenson-cloud.workers.dev
  │                (Claude Haiku — DevOps advisor)
  │
  └── /contact form → lracloudops-webhook.liquenson-cloud.workers.dev
                       │
                       └── GitHub Actions smart-scan.yml
                             │
                             ├── lra-ai-platform/scripts/smart_scan.py
                             ├── Trivy + Checkov
                             └── Resend email → client
```

## GitHub Actions

| Workflow | Trigger | Purpose |
|----------|---------|---------|
| build.yml | push to `main` / `v3/clean-slate`; PRs to `main` | npm audit, ESLint, Astro check, static build, Playwright and page count |
| lighthouse-weekly.yml | Monday 09:00 UTC / manual | Lighthouse audit against production |
| seo-monitor.yml | Tuesday 07:00 UTC / manual | HTTP status, hreflang and security-header checks |
| smart-scan.yml | Monday 08:00 UTC / manual | Repository scans using the `lra-ai-platform` scanner |
| lead-nurturing.yml | manual | Resend follow-up email |
| sync-github.yml | daily 06:00 UTC / manual | Trigger Cloudflare Pages rebuild and health check |
| notify-lracloudops.yml | push to `main` / release | Trigger Cloudflare Pages rebuild |
| stripe-monitor.yml | daily 10:00 UTC / manual | Check public payment-related pages |
| auto-merge-dependabot.yml | Dependabot PR activity | Queue minor/patch auto-merge |

## Runtime and build stack

- Node.js engine: `>=22.23.4`; CI pins Node.js `22.23.4`.
- Astro `7.4.14`, Vite `8.4.1`, Tailwind CSS and `@tailwindcss/vite` `4.3.5`.
- `@astrojs/sitemap` `3.7.7`; static output is deployed by Cloudflare Pages without an Astro server adapter.
- TypeScript `6.0.3`; `astro check` runs in CI.
- English routes use the root path; Spanish routes use `/es/`.
- Sitemap excludes login, dashboard and payment-success pages in both locales; those routes are marked `noindex`.
- Cloudflare Pages headers and CSP are maintained in `public/_headers`.

## Data Flow

```
Build time:
  src/lib/github.ts → GitHub API → project stats injected into pages

Runtime:
  ChatWidget → Cloudflare Worker → Anthropic API → response
  Contact form → Cloudflare Worker → GitHub Actions → scan → email
```

## i18n

- English: root (/) — no prefix
- Spanish: /es/ prefix
- Route mapping: hardcoded routeMap in src/layouts/Layout.astro
- hreflang: generated from routeMap

## Design System v4

- Primary: #1557B0 (hover #0D47A1)
- Text: #202124 / #5F6368; muted text #555B63
- Border: #DADCE0 / Background: #F8F9FA
- Success: #137333 / Warning: #F29900 / Error: #C5221F
- Fonts: Red Hat Display + Red Hat Text + Red Hat Mono
- Animations: Lenis + GSAP ScrollTrigger

## Project Maturity

| Project | Maturity | Layer |
|---------|---------|-------|
| lra-ai-platform | Core Platform | AI Orchestration |
| aws-terraform-devops | Core Platform | Infrastructure |
| k8s-on-premise | Supporting | Runtime |
| aws-devops-agent | Lab | Automation |

## Security

- CSP in public/_headers
- rel="noopener noreferrer" on all external links
- No secrets in codebase (.env.local in .gitignore)
- Secrets in Cloudflare Pages + Workers environment variables
- CI dependency audit blocks moderate and higher npm advisories.
- Lighthouse CI runs in the weekly workflow; local report generation can use filesystem output.
- `workers/webhook` validates request size, origin, content type and payload fields, and escapes user values before including them in email HTML.

## Known issues resolved (July 2026)

- CSS variables in :root updated to Design System v4 (#1A73E8)
- Red Hat fonts: single source via @fontsource (Google Fonts link removed)
- GA4 ID: now read from PUBLIC_GA_ID environment variable
- CI pipeline: astro check added as explicit step before build
- Home and pricing meta descriptions updated to Platform Engineering narrative
