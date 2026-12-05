import { expect, test } from '@playwright/test'
import { createGitHubClient } from '../src/lib/github'

const REPO = 'lra-ai-platform'

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers })
}

function repoResponse(status = 200, headers?: Record<string, string>) {
  return jsonResponse({
    name: REPO,
    description: 'Repository description',
    stargazers_count: 7,
    forks_count: 2,
    pushed_at: '2026-01-02T03:04:05Z',
    html_url: `https://github.com/lra-cloud-ops/${REPO}`,
  }, status, headers)
}

function successfulFetcher() {
  return async (input: string | URL | Request) => {
    const url = String(input)
    if (url.endsWith('/commits?per_page=1')) {
      return jsonResponse([{ sha: 'abc' }], 200, { Link: '<https://api.github.com?page=9>; rel="last"' })
    }
    if (url.endsWith('/languages')) return jsonResponse({ TypeScript: 100, Astro: 50 })
    if (url.endsWith('/contents/.lracloudops.json')) return jsonResponse({ content: btoa('{"name":"LRA"}') })
    return repoResponse()
  }
}

function silentLogger() {
  const entries: Array<{ message: string; details: unknown }> = []
  return {
    entries,
    logger: { warn: (message: string, details: unknown) => entries.push({ message, details }) },
  }
}

test.describe('GitHub API client (mocked)', () => {
  test('maps successful repository, commit, language, and config responses', async () => {
    const headersSeen: Headers[] = []
    const fetcher = async (input: string | URL | Request, init?: RequestInit) => {
      headersSeen.push(new Headers(init?.headers))
      return successfulFetcher()(input)
    }
    const client = createGitHubClient({ token: 'test-token', fetcher })
    const repo = await client.getRepoData(REPO)
    const config = await client.getProjectConfig(REPO)

    expect(repo).toMatchObject({ stars: 7, forks: 2, commits: 9, languages: ['TypeScript', 'Astro'] })
    expect(config).toMatchObject({ name: 'LRA' })
    expect(headersSeen[0]?.get('Authorization')).toBe('Bearer test-token')
  })

  test('omits Authorization when the token is absent and still reads public data', async () => {
    const headersSeen: Headers[] = []
    const fetcher = async (input: string | URL | Request, init?: RequestInit) => {
      headersSeen.push(new Headers(init?.headers))
      return successfulFetcher()(input)
    }
    const client = createGitHubClient({ token: '', fetcher })
    const data = await client.getRepoData(REPO)

    expect(data.stars).toBe(7)
    expect(headersSeen.length).toBe(3)
    expect(headersSeen.every((headers) => !headers.has('Authorization'))).toBe(true)
  })

  test('classifies invalid-token 401 without retrying and falls back', async () => {
    let requests = 0
    const log = silentLogger()
    const client = createGitHubClient({
      token: 'do-not-log-this-token',
      fetcher: async () => { requests += 1; return jsonResponse({ message: 'Bad credentials' }, 401) },
      logger: log.logger,
    })
    const data = await client.getRepoData(REPO)

    expect(requests).toBe(1)
    expect(data.stars).toBeNull()
    expect(log.entries[0]?.message).toContain('unauthorized')
    expect(JSON.stringify(log.entries)).not.toContain('do-not-log-this-token')
  })

  test('classifies primary rate-limit 403 and retries after the reset delay', async () => {
    let repoRequests = 0
    const waits: number[] = []
    const client = createGitHubClient({
      token: 'token',
      maxRetries: 1,
      now: () => 1_000_000,
      sleep: async (milliseconds) => { waits.push(milliseconds) },
      fetcher: async (input) => {
        if (String(input).endsWith(`/repos/lra-cloud-ops/${REPO}`)) {
          repoRequests += 1
          if (repoRequests === 1) return jsonResponse({ message: 'API rate limit exceeded' }, 403, {
            'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': '1002', 'x-ratelimit-resource': 'core',
          })
          return repoResponse()
        }
        return successfulFetcher()(input)
      },
    })
    const data = await client.getRepoData(REPO)

    expect(data.stars).toBe(7)
    expect(repoRequests).toBe(2)
    expect(waits).toEqual([2_000])
  })

  test('classifies permissions 403 separately and does not retry', async () => {
    let requests = 0
    const log = silentLogger()
    const client = createGitHubClient({
      token: 'token',
      fetcher: async () => {
        requests += 1
        return jsonResponse({ message: 'Resource not accessible by integration' }, 403, { 'x-ratelimit-remaining': '100' })
      },
      logger: log.logger,
    })
    await client.getRepoData(REPO)

    expect(requests).toBe(1)
    expect(log.entries[0]?.message).toContain('forbidden')
  })

  test('classifies secondary rate-limit 403 and respects Retry-After', async () => {
    let repoRequests = 0
    const waits: number[] = []
    const log = silentLogger()
    const client = createGitHubClient({
      token: 'token',
      maxRetries: 1,
      sleep: async (milliseconds) => { waits.push(milliseconds) },
      logger: log.logger,
      fetcher: async (input) => {
        if (String(input).endsWith(`/repos/lra-cloud-ops/${REPO}`)) {
          repoRequests += 1
          if (repoRequests === 1) return jsonResponse(
            { message: 'You have exceeded a secondary rate limit.' }, 403,
            { 'retry-after': '2', 'x-ratelimit-remaining': '50' },
          )
          return repoResponse()
        }
        return successfulFetcher()(input)
      },
    })

    expect((await client.getRepoData(REPO)).stars).toBe(7)
    expect(repoRequests).toBe(2)
    expect(waits).toEqual([2_000])
    expect(log.entries[0]?.message).toContain('rate_limit')
  })

  test('honors Retry-After for 429 and makes only one retry', async () => {
    let repoRequests = 0
    const waits: number[] = []
    const client = createGitHubClient({
      token: 'token',
      maxRetries: 1,
      sleep: async (milliseconds) => { waits.push(milliseconds) },
      fetcher: async (input) => {
        if (String(input).endsWith(`/repos/lra-cloud-ops/${REPO}`)) {
          repoRequests += 1
          if (repoRequests === 1) return jsonResponse({ message: 'Too many requests' }, 429, { 'retry-after': '3' })
          return repoResponse()
        }
        return successfulFetcher()(input)
      },
    })

    expect((await client.getRepoData(REPO)).stars).toBe(7)
    expect(repoRequests).toBe(2)
    expect(waits).toEqual([3_000])
  })

  test('classifies 404 and returns null for an absent optional project config', async () => {
    let requests = 0
    const log = silentLogger()
    const client = createGitHubClient({
      token: 'token',
      fetcher: async () => { requests += 1; return jsonResponse({ message: 'Not Found' }, 404) },
      logger: log.logger,
    })

    expect(await client.getProjectConfig(REPO)).toBeNull()
    expect(requests).toBe(1)
    expect(log.entries[0]?.message).toContain('not_found')
  })

  test('classifies a request timeout and uses static repository fallback data', async () => {
    const log = silentLogger()
    const client = createGitHubClient({
      token: 'token',
      timeoutMs: 5,
      maxRetries: 0,
      logger: log.logger,
      fetcher: (_input, init) => new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      }),
    })
    const data = await client.getRepoData(REPO)

    expect(data).toMatchObject({ name: REPO, stars: null, forks: null, commits: null, pushedAt: null })
    expect(data.url).toBe(`https://github.com/lra-cloud-ops/${REPO}`)
    expect(log.entries[0]?.message).toContain('timeout')
  })

  test('classifies network errors and falls back without exposing the token', async () => {
    const log = silentLogger()
    const client = createGitHubClient({
      token: 'never-log-this-token',
      maxRetries: 0,
      fetcher: async () => { throw new TypeError('network unavailable') },
      logger: log.logger,
    })
    const data = await client.getRepoData(REPO)

    expect(data.stars).toBeNull()
    expect(log.entries[0]?.message).toContain('network_error')
    expect(JSON.stringify(log.entries)).not.toContain('never-log-this-token')
  })

  test('memoizes page requests, limits concurrency, and expires cache entries', async () => {
    let now = 100
    let inFlight = 0
    let maxInFlight = 0
    let requests = 0
    const fetcher = async (input: string | URL | Request) => {
      requests += 1
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 2))
      inFlight -= 1
      return successfulFetcher()(input)
    }
    const client = createGitHubClient({
      token: 'token', fetcher, now: () => now, cacheTtlMs: 100, concurrency: 2,
    })

    await Promise.all([
      client.getAllRepos(), client.getAllProjectConfigs(), // English page
      client.getAllRepos(), client.getAllProjectConfigs(), // Spanish page
    ])
    expect(requests).toBe(16)
    expect(maxInFlight).toBeLessThanOrEqual(2)

    now += 101
    await client.getAllRepos()
    expect(requests).toBe(28)
  })
})
