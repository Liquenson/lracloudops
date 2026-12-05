# GitHub API token configuration

LRA CloudOps reads `GITHUB_TOKEN` only during the Astro server-side build to retrieve public project metadata and the optional `.lracloudops.json` file. The value is not sent to browser code or rendered into HTML. If the variable is missing or GitHub is unavailable, the build uses the site's static project data.

The client limits GitHub requests to four concurrent calls, retries transient network/time-out failures once, and retries rate-limit responses at most once after GitHub's requested delay. Successful and fallback data are memoized in process for up to 10 minutes; a new build starts with an empty cache.

## Local development

Create an ignored `.env.local` file in the repository root and set:

```dotenv
GITHUB_TOKEN=your-fine-grained-token
```

Do not commit `.env.local` or paste a token into logs. To check presence without revealing the value in PowerShell:

```powershell
if ($env:GITHUB_TOKEN) { 'GITHUB_TOKEN is set' } else { 'GITHUB_TOKEN is missing' }
```

Vite loads `.env.local` for `npm run build`. A token is optional for public repositories, but authenticated requests provide the token's applicable rate limit.

## GitHub Actions

Add an Actions secret named `LRA_GITHUB_TOKEN` in the repository settings. The build workflow maps it to `GITHUB_TOKEN` only for the build and prints only whether it is present. Builds from forked pull requests do not receive repository secrets; they continue with static project fallbacks.

To verify authentication without printing the secret, check the workflow's `GitHub API token availability` step. A configured variable confirms presence only; successful authentication is reflected by the build's sanitized API status logs. Those logs never include request headers or token values.

## Cloudflare Pages

In **Workers & Pages → lracloudops → Settings → Environment variables**, add `GITHUB_TOKEN` to both Production and Preview build environments. Trigger a build and confirm the build log reports sanitized GitHub API responses without a rate-limit or permission classification. Do not put this value in a `PUBLIC_` variable.

## Minimum permissions

Use a fine-grained personal access token restricted to the four repositories under `lra-cloud-ops`:

- **Metadata: read** for repository metadata and language statistics.
- **Contents: read** for commit history and `.lracloudops.json`.

No organization Members permission is used by this integration. The token must be approved by organization policy where required. For public repository data, GitHub permits unauthenticated REST calls; the token is used to authenticate and avoid the lower anonymous rate limit.

## Safe verification

The workflow's presence check does not reveal the token. To inspect the authenticated rate-limit bucket manually, use GitHub CLI without printing or putting the token on the command line:

```powershell
gh api rate_limit --jq '.resources.core | {limit, remaining, reset}'
```

For diagnosis, the client logs only the HTTP status, a bounded/redacted API message, and these allowlisted response headers: `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset`, `x-ratelimit-resource`, and `retry-after`. Never enable verbose HTTP logging that prints `Authorization`.
