# LRA CloudOps — security and engineering audit

**Date:** 2026-12-05  
**Branch:** `fix/dependency-security-audit`  
**Scope:** dependency security, runtime compatibility, accessibility, static-site security, CI/CD and validation.

## Executive summary

The audit addressed the reported moderate dependency findings without forcing a major upgrade or changing the Lighthouse CI API. The installed dependency tree now contains `@lhci/cli@0.16.1`, `chrome-launcher@1.2.3`, and patched `glob@14.0.6`; the reported `rimraf@3.0.2` and vulnerable `glob@7.2.3` are no longer in the resolved tree. `npm audit --audit-level=moderate` reports zero vulnerabilities.

The Astro 7 / Vite 8 / Tailwind 4 stack resolves without invalid peers on the installed tree. The build, lint, Astro check, webhook TypeScript check, Playwright and axe checks passed after remediation. Lighthouse CI successfully launched Chrome and wrote a local report; its latest performance assertion warned at 0.70 against a 0.75 threshold. The static build encountered GitHub API HTTP 403 rate limits while fetching project metadata and used its fallback path.

I did not run commit, push or deployment commands. At final review, `HEAD` was `a67c6b2` (`fix: complete security audit and accessibility remediation`) and the local branch matched `origin`; that commit was authored as Liquenson and was not created by my commands. Existing local changes in `package.json` and `package-lock.json` were present at the start; they were retained and not reset. No changes were made to Astro, Vite or Tailwind package versions as part of this audit. The root-only language redirect script was deferred so other routes do not fetch it on the render path; Playwright verifies Spanish browser redirection still works.

## Dependency findings and remediation

| Package | Initial finding | Resolved state | Action |
|---|---|---|---|
| `@lhci/cli` | `0.16.1` was the current published latest during review; no safe newer CLI release was available | `0.16.1` | Retained the supported CLI and its current command/API |
| `chrome-launcher` | `0.13.4` arrived through LHCI/Lighthouse | `1.2.3` | Added an npm override scoped to `@lhci/cli`; matches the current Lighthouse dependency line. Verified `lhci autorun` launched Chrome |
| `glob` | `7.2.3` and the patched `14.0.6` advisory range were identified in the prior tree/audit | `14.0.6` | Current tree uses patched version. GHSA-c6wh-w8c3-cv3g affects `glob <=14.0.5`; fixed in `14.0.6` |
| `rimraf` | `3.0.2` appeared in the prior dependency tree | Not present in the current `npm ls` result | Lockfile resolution removed the vulnerable legacy branch; no direct override needed |

The GHSA describes absolute `ignore` patterns being bypassed when glob's root/cwd contains braces. It is fixed in glob `14.0.6`. The Chrome Launcher override is scoped to the LHCI subtree rather than globally replacing unrelated packages. Chrome Launcher 1.2.3 declares ESM (`type: module`) and a Node engine of `>=12.13.0`; its public launcher API worked through the installed Lighthouse CI run on the local runtime. The project engine (`>=22.23.4`) is stricter than these package minimums.

Current resolved compatibility set: Astro `7.4.14`, Vite `8.4.1`, Tailwind CSS / `@tailwindcss/vite` `4.3.5`, `@astrojs/sitemap` `3.7.7`, Lighthouse CI `0.16.1`, Lighthouse `13.6.0`, Chrome Launcher `1.2.3`. `npm ls` showed no invalid peer dependencies for these packages. CI pins Node `22.23.4`; local verification ran on Node `26.14.0`, so the CI Node runtime itself remains to be verified by GitHub Actions.

Reference: [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [Chrome Launcher 1.2.3 changelog](https://github.com/GoogleChrome/chrome-launcher/blob/main/changelog.md), [Chrome Launcher package metadata](https://github.com/GoogleChrome/chrome-launcher/blob/main/package.json).

## Other corrections

- Added moderate-and-higher npm audit as a blocking CI step.
- Improved contrast for brand, warning, muted and technology tag colors, and added underlines to inline mail links.
- Added accessible names to the pricing/contact selects; improved the language menu and chat widget semantics, state announcements and Escape handling.
- Expanded Playwright axe checks to the English and Spanish public route set using WCAG 2.0/2.1/2.2 A and AA tags. Added chat toggle/keyboard behavior coverage.
- Added `noindex` metadata and sitemap exclusions for login, dashboard and payment-success routes in both locales. Removed duplicate Open Graph image metadata and localized the skip link.
- Hardened the contact webhook with origin/content-type/body-size checks, payload validation, control-character normalization, HTML escaping and generic error responses.
- Reduced GitHub Actions token permissions, pinned selected Actions to full commit SHAs, moved workflow-dispatch input handling into environment variables with validation, and replaced a piped Trivy installer with a pinned setup action.
- Updated architecture and CI/CD documentation to match current versions and workflow behavior.

## Validation results

| Command/check | Result |
|---|---|
| `npm ci` | Completed; npm reported 733 packages audited and zero vulnerabilities. npm 11 omitted install scripts for `workerd` and `esbuild` under its script policy; the build and worker type check still completed |
| `npm audit --audit-level=moderate` | Passed: `found 0 vulnerabilities` |
| `npm ls astro vite @astrojs/sitemap @tailwindcss/vite tailwindcss @lhci/cli chrome-launcher rimraf glob --all` | Passed; compatible resolved set listed above, no `rimraf@3` and no `glob@7` in current tree |
| `npm run lint` | Passed |
| `npx astro check` | Passed: 74 files, 0 errors, 0 warnings, 0 hints |
| `npx tsc --noEmit -p workers/webhook/tsconfig.json` | Passed |
| `npm run build` | Passed: 39 static pages. Public GitHub API requests returned 403 rate-limit responses; fallback data permitted completion |
| `npm test -- --reporter=dot` | Passed: 58/58 Playwright tests, including axe-core checks on 38 English/Spanish routes, chat state/keyboard behavior and Spanish browser-language redirection |
| Local `lhci autorun` with filesystem output | Chrome launched and a local report was written. Successive local performance scores were 0.65, 0.68 and 0.70 against the configured 0.75 warning threshold. No upload to temporary public storage was performed |
| Parse all `.github/workflows/*.yml` using the `yaml` parser | Passed: all nine workflow files parsed |
| `git diff --check` | Passed at initial review; rerun before handoff |

Latest local Lighthouse metrics: LCP 9.7 s, FCP 2.5 s, TBT 140 ms, with 452 ms estimated savings from render-blocking CSS; unused-JavaScript findings included Google Tag Manager. These single-run local measurements are variable and are not a production baseline. The weekly workflow's thresholds are advisory warnings, not gates.

## Risks and follow-up

1. **Production Lighthouse report storage:** the weekly workflow sends reports to temporary public storage. Confirm this is acceptable for the public URLs being scanned.
2. **Dependabot merge safety:** the workflow queues eligible minor/patch PRs with `gh pr merge --auto`. Configure repository branch protection/rulesets to require the build, audit, lint, Astro and Playwright checks; repository settings could not be verified from this local checkout.
3. **Smart-scan supply chain:** `smart-scan.yml` installs Python packages from the external scanner repository's requirements file and executes its script with API secrets. Pin the scanner checkout to a reviewed commit and pin/hash Python dependencies before treating the job as a trusted secret-bearing boundary. This was not changed because no reviewed external commit/dependency lock was present in the repository.
4. **Webhook abuse control:** request validation is in place, but the public endpoint has no rate limit or bot challenge. Adding one needs Cloudflare-side configuration and operational testing.
5. **CSP inline styles:** `public/_headers` retains `style-src 'unsafe-inline'` for current inline Astro/page styles. Removing it requires a site-wide style migration and CSP validation.
6. **Build-time GitHub API:** project metadata can fall back under unauthenticated API rate limits. Configure a least-privilege build token if current metadata freshness is required.
7. **Node CI runtime:** local tests ran on Node 26.14.0, while CI is configured for 22.23.4. Confirm the full matrix on GitHub Actions before release.
8. **Deprecation:** `node-domexception@1.0.0` was reported deprecated during `npm ci`, but it is not reported vulnerable by `npm audit`; identify its owning dependency before making a potentially breaking replacement.

## Working-tree note

At audit start, `package.json` and `package-lock.json` already contained local edits, including the Astro 7 migration and removal of the earlier Vite override. Those changes were preserved. The audit added the scoped Chrome Launcher override and updated the lockfile resolution; therefore the package manifest/lock diff includes both pre-existing work and audit changes. All other modified files listed by the final Git status were edited during the remediation described here.
