// Server-side GitHub API client used while Astro prerenders the projects pages.
// Never import this module into a client-side script or component.

export interface RepoData {
  name: string
  description: string
  stars: number | null
  forks: number | null
  commits: number | null
  pushedAt: string | null
  languages: string[]
  url: string
}

const GITHUB_API = 'https://api.github.com'
const ORG = 'lra-cloud-ops'
const REPOS = ['lra-ai-platform', 'aws-devops-agent', 'aws-terraform-devops', 'k8s-on-premise'] as const
const RATE_LIMIT_HEADERS = [
  'x-ratelimit-limit',
  'x-ratelimit-remaining',
  'x-ratelimit-reset',
  'x-ratelimit-resource',
  'retry-after',
] as const
const CACHE_TTL_MS = 10 * 60 * 1000

type LogDetails = Record<string, string | number | null>
type Logger = Pick<Console, 'warn'>

export interface GitHubClientOptions {
  token?: string
  fetcher?: typeof fetch
  concurrency?: number
  timeoutMs?: number
  cacheTtlMs?: number
  maxRetries?: number
  // eslint-disable-next-line no-unused-vars -- the callback's parameter is part of its public contract.
  sleep?: (milliseconds: number) => Promise<void>
  now?: () => number
  logger?: Logger
}

export interface ProjectConfig {
  name: string
  description: string
  descriptionES: string
  status: 'Active' | 'PoC' | 'Lab' | 'Archive'
  stats: Record<string, string | number>
  tags: string[]
  features: string[]
  featuresES: string[]
}

type GitHubErrorKind = 'unauthorized' | 'rate_limit' | 'forbidden' | 'not_found' | 'http_error'
interface ApiResult {
  body: unknown
  headers: Headers
}

class GitHubResponseError extends Error {
  readonly status: number
  readonly kind: GitHubErrorKind

  constructor(
    status: number,
    kind: GitHubErrorKind,
  ) {
    super(`GitHub API ${kind} (HTTP ${status})`)
    this.name = 'GitHubResponseError'
    this.status = status
    this.kind = kind
  }
}

class Semaphore {
  private active = 0
  private readonly waiters: Array<() => void> = []
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  async run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      await new Promise<void>((resolve) => this.waiters.push(resolve))
    } else {
      this.active += 1
    }

    try {
      return await operation()
    } finally {
      const next = this.waiters.shift()
      if (next) next()
      else this.active -= 1
    }
  }
}

function fallbackRepoData(repo: string): RepoData {
  return {
    name: repo,
    description: '',
    stars: null,
    forks: null,
    commits: null,
    pushedAt: null,
    languages: [],
    url: `https://github.com/${ORG}/${repo}`,
  }
}

function parseRetryAfter(response: Response, now: number): number {
  const retryAfter = response.headers.get('retry-after')
  if (retryAfter) {
    const seconds = Number(retryAfter)
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
    const date = Date.parse(retryAfter)
    if (Number.isFinite(date)) return Math.max(0, date - now)
  }

  if (response.headers.get('x-ratelimit-remaining') === '0') {
    const reset = Number(response.headers.get('x-ratelimit-reset'))
    if (Number.isFinite(reset)) return Math.max(0, reset * 1000 - now)
  }

  // GitHub asks clients to wait at least one minute for secondary limits
  // when Retry-After and a primary reset time are both absent.
  return 60_000
}

function classifyResponse(status: number, message: string, remaining: string | null): GitHubErrorKind {
  if (status === 401) return 'unauthorized'
  if (status === 404) return 'not_found'
  if (status === 429) return 'rate_limit'
  if (status === 403 && (remaining === '0' || /rate.?limit|secondary rate/i.test(message))) return 'rate_limit'
  if (status === 403) return 'forbidden'
  return 'http_error'
}

function safeResponseMessage(body: unknown): string {
  if (!body || typeof body !== 'object' || !('message' in body)) return ''
  const message = (body as { message?: unknown }).message
  return typeof message === 'string' ? message.slice(0, 240) : ''
}

export function createGitHubClient(options: GitHubClientOptions = {}) {
  const token = options.token ?? import.meta.env?.GITHUB_TOKEN
  const fetcher = options.fetcher ?? fetch
  const timeoutMs = options.timeoutMs ?? 8_000
  const maxRetries = options.maxRetries ?? 1
  const cacheTtlMs = options.cacheTtlMs ?? CACHE_TTL_MS
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)))
  const logger = options.logger ?? console
  if (!token) logger.warn('[github.ts] GITHUB_TOKEN is not configured; anonymous public API limits apply')
  const semaphore = new Semaphore(Math.max(1, options.concurrency ?? 4))
  const repoCache = new Map<string, { expiresAt: number; promise: Promise<RepoData> }>()
  const configCache = new Map<string, { expiresAt: number; promise: Promise<ProjectConfig | null> }>()

  function getHeaders(): HeadersInit {
    return {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'LRA-CloudOps-static-site',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }
  }

  function logFailure(kind: string, endpoint: string, details: LogDetails) {
    // Deliberately never log request headers, the token, or arbitrary response bodies.
    logger.warn(`[github.ts] ${kind} for ${endpoint}`, details)
  }

  async function getJson(endpoint: string): Promise<ApiResult> {
    const url = `${GITHUB_API}${endpoint}`

    for (let attempt = 0; ; attempt += 1) {
      const controller = new AbortController()
      let timedOut = false
      const timeout = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, timeoutMs)

      let response: Response
      try {
        response = await semaphore.run(() => fetcher(url, { headers: getHeaders(), signal: controller.signal }))
      } catch (error) {
        clearTimeout(timeout)
        const kind = timedOut ? 'timeout' : 'network_error'
        if (attempt < maxRetries) {
          await sleep(Math.min(500 * (2 ** attempt), 4_000))
          continue
        }
        logFailure(kind, endpoint, { attempt: attempt + 1, errorName: error instanceof Error ? error.name : 'unknown' })
        throw new Error(`GitHub API ${kind}`)
      }
      clearTimeout(timeout)

      let body: unknown
      try {
        body = await response.json()
      } catch {
        body = null
      }

      if (response.ok) return { body, headers: response.headers }

      const message = safeResponseMessage(body)
      const kind = classifyResponse(response.status, message, response.headers.get('x-ratelimit-remaining'))
      const rateHeaders = Object.fromEntries(
        RATE_LIMIT_HEADERS.map((name) => [name, response.headers.get(name)]),
      ) as LogDetails
      const safeMessage = token ? message.replaceAll(token, '[REDACTED]') : message
      const retryAfterMs = kind === 'rate_limit' ? parseRetryAfter(response, now()) : 0

      logFailure(kind, endpoint, {
        status: response.status,
        message: safeMessage,
        ...rateHeaders,
      })

      if (kind === 'rate_limit' && attempt < maxRetries) {
        await sleep(retryAfterMs)
        continue
      }

      throw new GitHubResponseError(response.status, kind)
    }
  }

  function getRepoData(repo: string): Promise<RepoData> {
    const cached = repoCache.get(repo)
    if (cached && cached.expiresAt > now()) return cached.promise

    const promise = (async (): Promise<RepoData> => {
      try {
        const { body: repoBody } = await getJson(`/repos/${ORG}/${repo}`)
        const data = repoBody as Record<string, unknown>
        const [commits, languages] = await Promise.all([
          getJson(`/repos/${ORG}/${repo}/commits?per_page=1`).then(({ body, headers }) => {
            const link = headers.get('Link') || ''
            const page = link?.match(/[?&]page=(\d+)>; rel="last"/)
            const items = body
            return page ? Number.parseInt(page[1], 10) : Array.isArray(items) ? items.length : null
          }).catch(() => null),
          getJson(`/repos/${ORG}/${repo}/languages`)
            .then(({ body }) => body && typeof body === 'object' ? Object.keys(body).slice(0, 5) : [])
            .catch(() => [] as string[]),
        ])

        return {
          name: typeof data.name === 'string' ? data.name : repo,
          description: typeof data.description === 'string' ? data.description : '',
          stars: typeof data.stargazers_count === 'number' ? data.stargazers_count : null,
          forks: typeof data.forks_count === 'number' ? data.forks_count : null,
          commits,
          pushedAt: typeof data.pushed_at === 'string' ? data.pushed_at : null,
          languages,
          url: typeof data.html_url === 'string' ? data.html_url : `https://github.com/${ORG}/${repo}`,
        }
      } catch {
        return fallbackRepoData(repo)
      }
    })()

    repoCache.set(repo, { expiresAt: now() + cacheTtlMs, promise })
    return promise
  }

  function getProjectConfig(repo: string): Promise<ProjectConfig | null> {
    const cached = configCache.get(repo)
    if (cached && cached.expiresAt > now()) return cached.promise

    const promise = getJson(`/repos/${ORG}/${repo}/contents/.lracloudops.json`)
      .then(({ body }) => {
        const result = body
        if (!result || typeof result !== 'object' || !('content' in result)) return null
        const encoded = (result as { content?: unknown }).content
        if (typeof encoded !== 'string') return null
        const decoded = atob(encoded.replace(/\n/g, ''))
        return JSON.parse(decoded) as ProjectConfig
      })
      .catch(() => null)

    configCache.set(repo, { expiresAt: now() + cacheTtlMs, promise })
    return promise
  }

  async function getAllRepos(): Promise<Record<string, RepoData>> {
    const results = await Promise.all(REPOS.map(async (repo) => [repo, await getRepoData(repo)] as const))
    return Object.fromEntries(results)
  }

  async function getAllProjectConfigs(): Promise<Record<string, ProjectConfig | null>> {
    const results = await Promise.all(REPOS.map(async (repo) => [repo, await getProjectConfig(repo)] as const))
    return Object.fromEntries(results)
  }

  return { getRepoData, getProjectConfig, getAllRepos, getAllProjectConfigs }
}

// Astro prerenders EN and ES routes in the same build process. Module-level
// promise caches let both pages share each repository/config fetch (10 min TTL).
const client = createGitHubClient()

export const getRepoData = client.getRepoData
export const getProjectConfig = client.getProjectConfig
export const getAllRepos = client.getAllRepos
export const getAllProjectConfigs = client.getAllProjectConfigs

export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function formatDateES(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
}
