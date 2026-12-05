import { test, expect } from '@playwright/test'
import webhook, { type Env, type RateLimitBinding } from '../workers/webhook/index'

const ORIGIN = 'https://lracloudops.com'
const originalFetch = globalThis.fetch

function makeEnv(options: {
  rateLimit?: boolean
  turnstileSecret?: string
  hostname?: string
} = {}): Env {
  const rateLimiter: RateLimitBinding = {
    limit: async () => ({ success: options.rateLimit ?? true }),
  }
  return {
    GITHUB_TOKEN: 'test-github-token',
    TURNSTILE_SECRET_KEY: options.turnstileSecret ?? 'test-turnstile-secret',
    TURNSTILE_EXPECTED_HOSTNAME: options.hostname ?? 'lracloudops.com',
    RATE_LIMITER: rateLimiter,
  }
}

function makeRequest(body: unknown, init: { method?: string; origin?: string; contentType?: string } = {}): Request {
  const headers = new Headers()
  if (init.origin !== '') headers.set('Origin', init.origin ?? ORIGIN)
  if (init.contentType !== '') headers.set('Content-Type', init.contentType ?? 'application/json')
  headers.set('CF-Connecting-IP', '203.0.113.10')
  return new Request('https://worker.test/', {
    method: init.method ?? 'POST',
    headers,
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })
}

function makeScanPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Test User',
    email: 'test@example.com',
    github_repo: 'owner/repo',
    turnstile_token: 'one-use-test-token',
    ...overrides,
  }
}

async function callWorker(request: Request, env = makeEnv()): Promise<Response> {
  return webhook.fetch(request, env)
}

test.describe('Webhook security controls', () => {
  test.afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('rejects disallowed browser origins', async () => {
    const response = await callWorker(makeRequest({ email: 'test@example.com' }, { origin: 'https://evil.example' }))
    expect(response.status).toBe(403)
  })

  test('supports CORS preflight without invoking downstream services', async () => {
    const response = await callWorker(makeRequest(undefined, { method: 'OPTIONS' }))
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
  })

  test('returns 429 with Retry-After when the IP rate limit is exhausted', async () => {
    const response = await callWorker(makeRequest({ email: 'test@example.com' }), makeEnv({ rateLimit: false }))
    expect(response.status).toBe(429)
    expect(response.headers.get('Retry-After')).toBe('60')
  })

  test('rejects unsupported content types and malformed payloads', async () => {
    const method = await callWorker(makeRequest(undefined, { method: 'GET' }))
    expect(method.status).toBe(405)

    const contentType = await callWorker(makeRequest('{}', { contentType: 'text/plain' }))
    expect(contentType.status).toBe(415)

    const invalidJson = await callWorker(makeRequest('{'))
    expect(invalidJson.status).toBe(400)

    const invalidEmail = await callWorker(makeRequest({ email: 'not-an-email' }))
    expect(invalidEmail.status).toBe(400)
  })

  test('enforces the body size limit while reading the request stream', async () => {
    const response = await callWorker(makeRequest('x'.repeat(8 * 1024 + 1)))
    expect(response.status).toBe(413)
  })

  test('fails closed when Turnstile is absent or not configured', async () => {
    const missingToken = await callWorker(makeRequest(makeScanPayload({ turnstile_token: '' })))
    expect(missingToken.status).toBe(403)

    const missingSecret = await callWorker(
      makeRequest(makeScanPayload()),
      makeEnv({ turnstileSecret: '' }),
    )
    expect(missingSecret.status).toBe(503)
  })

  test('rejects a wrong-host Turnstile token before dispatch', async () => {
    let githubCalls = 0
    globalThis.fetch = async (input) => {
      if (String(input).includes('siteverify')) return Response.json({ success: true, hostname: 'attacker.example', action: 'smart_scan' })
      githubCalls += 1
      return new Response(null, { status: 204 })
    }

    const response = await callWorker(makeRequest(makeScanPayload()))
    expect(response.status).toBe(403)
    expect(githubCalls).toBe(0)
  })

  test('rejects a replayed Turnstile token before a second GitHub dispatch', async () => {
    let tokenRedeemed = false
    let githubCalls = 0
    globalThis.fetch = async (input) => {
      const url = String(input)
      if (url.includes('siteverify')) {
        if (tokenRedeemed) return Response.json({ success: false })
        tokenRedeemed = true
        return Response.json({ success: true, hostname: 'lracloudops.com', action: 'smart_scan' })
      }
      githubCalls += 1
      return new Response(null, { status: 204 })
    }

    const first = await callWorker(makeRequest(makeScanPayload()))
    const replay = await callWorker(makeRequest(makeScanPayload()))
    expect(first.status).toBe(200)
    expect(replay.status).toBe(403)
    expect(githubCalls).toBe(1)
  })

  test('dispatches only after valid Turnstile verification and does not log personal data', async () => {
    const events: string[] = []
    const originalInfo = console.info
    console.info = (message?: unknown) => events.push(String(message))
    let githubCalls = 0
    globalThis.fetch = async (input) => {
      const url = String(input)
      if (url.includes('siteverify')) {
        return Response.json({ success: true, hostname: 'lracloudops.com', action: 'smart_scan' })
      }
      if (url.includes('api.github.com')) {
        githubCalls += 1
        return new Response(null, { status: 204 })
      }
      throw new Error('unexpected downstream call')
    }

    try {
      const response = await callWorker(makeRequest(makeScanPayload()))
      expect(response.status).toBe(200)
      expect(githubCalls).toBe(1)
      expect(events.join('\n')).not.toContain('test@example.com')
      expect(events.join('\n')).not.toContain('owner/repo')
      expect(events.join('\n')).not.toContain('one-use-test-token')
    } finally {
      console.info = originalInfo
    }
  })

  test('returns a gateway error when GitHub refuses the workflow dispatch', async () => {
    globalThis.fetch = async (input) => {
      if (String(input).includes('siteverify')) {
        return Response.json({ success: true, hostname: 'lracloudops.com', action: 'smart_scan' })
      }
      return new Response(null, { status: 403 })
    }

    const response = await callWorker(makeRequest(makeScanPayload()))
    expect(response.status).toBe(502)
    expect((await response.json()).error).toBe('dispatch_failed')
  })

  test('allows contact-only submissions without invoking scan verification', async () => {
    globalThis.fetch = async () => {
      throw new Error('contact-only request must not invoke a remote service')
    }

    const response = await callWorker(makeRequest({ name: 'Test User', email: 'test@example.com' }))
    expect(response.status).toBe(200)
    expect((await response.json()).action).toBe('contact_only')
  })
})
