/**
 * Public contact/audit endpoint. Scan requests require a one-use Turnstile
 * token, an IP rate-limit allowance, strict input validation, and server-side
 * dispatch credentials. Contact-only acknowledgements do not invoke services.
 */

export interface RateLimitBinding {
  limit(input: { key: string; delta?: number }): Promise<{ success: boolean }>
}

export interface Env {
  GITHUB_TOKEN: string
  RESEND_API_KEY?: string
  TURNSTILE_SECRET_KEY?: string
  TURNSTILE_EXPECTED_HOSTNAME?: string
  RATE_LIMITER: RateLimitBinding
}

interface WebhookPayload {
  name?: string
  email?: string
  github_repo?: string
  topic?: string
  turnstile_token?: string
}

interface TurnstileResult {
  success?: boolean
  hostname?: string
  action?: string
}

const ALLOWED_ORIGIN = 'https://lracloudops.com'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9_.-]+$/
const MAX_BODY_BYTES = 8 * 1024
const MAX_TURNSTILE_TOKEN_LENGTH = 2048

function logEvent(level: 'info' | 'warn' | 'error', event: string, fields: Record<string, string | number> = {}): void {
  // Deliberately omit payload values, tokens, email addresses, and credentials.
  console[level](JSON.stringify({ event, ...fields }))
}

function corsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders() })
}

async function readBodyWithinLimit(request: Request): Promise<{ text?: string; tooLarge: boolean }> {
  if (!request.body) return { text: '', tooLarge: false }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_BODY_BYTES) {
        await reader.cancel()
        return { tooLarge: true }
      }
      chunks.push(value)
    }
  } catch {
    return { text: undefined, tooLarge: false }
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), tooLarge: false }
  } catch {
    return { text: undefined, tooLarge: false }
  }
}

async function verifyTurnstile(token: string, request: Request, env: Env): Promise<boolean | null> {
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_EXPECTED_HOSTNAME) return false

  const form = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
    idempotency_key: crypto.randomUUID(),
  })
  const sourceIp = request.headers.get('CF-Connecting-IP')
  if (sourceIp) form.set('remoteip', sourceIp)

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return null

    const result = await response.json() as TurnstileResult
    return result.success === true &&
      result.hostname === env.TURNSTILE_EXPECTED_HOSTNAME &&
      result.action === 'smart_scan'
  } catch {
    return null
  }
}

async function triggerSmartScan(repo: string, email: string, name: string, env: Env): Promise<number> {
  const response = await fetch(
    'https://api.github.com/repos/Liquenson/lracloudops/actions/workflows/smart-scan.yml/dispatches',
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json',
        'User-Agent': 'LRA-CloudOps-Webhook/1.0',
      },
      body: JSON.stringify({
        ref: 'main',
        inputs: { repo_url: repo, client_email: email, client_name: name },
      }),
      signal: AbortSignal.timeout(8000),
    },
  )

  return response.status
}

async function notifyInternal(name: string, email: string, repo: string, env: Env): Promise<void> {
  if (!env.RESEND_API_KEY) return

  const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'LRA CloudOps Alerts <info@lracloudops.com>',
        to: ['info@lracloudops.com'],
        subject: 'New Smart Scan request',
        html: `<h2>New Smart Scan Request</h2><p><strong>Client:</strong> ${escapeHtml(name)}</p><p><strong>Email:</strong> ${escapeHtml(email)}</p><p><strong>Repo:</strong> ${escapeHtml(repo)}</p><p><strong>Time:</strong> ${new Date().toISOString()}</p><a href="https://github.com/Liquenson/lracloudops/actions">View Actions</a>`,
      }),
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) logEvent('warn', 'internal_notification_failed', { status: response.status })
  } catch {
    logEvent('warn', 'internal_notification_failed', { reason: 'network_error' })
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin')
    if (origin && origin !== ALLOWED_ORIGIN) {
      logEvent('warn', 'request_rejected', { reason: 'origin' })
      return jsonResponse({ ok: false, error: 'forbidden' }, 403)
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders() })
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405)
    }

    const contentType = request.headers.get('Content-Type') || ''
    if (contentType.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return jsonResponse({ ok: false, error: 'unsupported_media_type' }, 415)
    }

    const declaredLengthHeader = request.headers.get('Content-Length')
    if (declaredLengthHeader && !/^\d+$/.test(declaredLengthHeader)) {
      return jsonResponse({ ok: false, error: 'invalid_content_length' }, 400)
    }
    if (declaredLengthHeader && Number(declaredLengthHeader) > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, error: 'payload_too_large' }, 413)
    }

    let rateLimit: { success: boolean }
    try {
      // CF-Connecting-IP is set by Cloudflare; never trust caller-supplied XFF.
      const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown'
      rateLimit = await env.RATE_LIMITER.limit({ key: clientIp })
    } catch {
      logEvent('error', 'rate_limiter_unavailable')
      return jsonResponse({ ok: false, error: 'service_unavailable' }, 503)
    }
    if (!rateLimit.success) {
      logEvent('warn', 'request_rejected', { reason: 'rate_limit' })
      const response = jsonResponse({ ok: false, error: 'rate_limited' }, 429)
      response.headers.set('Retry-After', '60')
      return response
    }

    const body = await readBodyWithinLimit(request)
    if (body.tooLarge) return jsonResponse({ ok: false, error: 'payload_too_large' }, 413)

    let payload: WebhookPayload
    try {
      payload = JSON.parse(body.text || '') as WebhookPayload
    } catch {
      return jsonResponse({ ok: false, error: 'invalid_json' }, 400)
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return jsonResponse({ ok: false, error: 'invalid_payload' }, 400)
    }

    const allowedKeys = new Set(['name', 'email', 'github_repo', 'topic', 'turnstile_token'])
    if (Object.keys(payload).some((key) => !allowedKeys.has(key)) ||
      Object.values(payload).some((value) => value !== undefined && typeof value !== 'string')) {
      return jsonResponse({ ok: false, error: 'invalid_payload' }, 400)
    }

    const name = (payload.name || 'Client').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || 'Client'
    const email = (payload.email || '').trim()
    const repo = (payload.github_repo || '').trim()

    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return jsonResponse({ ok: false, error: 'invalid_email' }, 400)
    }

    if (!repo) {
      logEvent('info', 'contact_acknowledged')
      return jsonResponse({ ok: true, action: 'contact_only' }, 200)
    }

    const [owner, repository] = repo.split('/')
    if (repo.length > 150 || !REPO_RE.test(repo) || owner.length > 39 || repository === '.' || repository === '..') {
      return jsonResponse({ ok: false, error: 'invalid_repo_format' }, 400)
    }

    const token = payload.turnstile_token || ''
    if (!token || token.length > MAX_TURNSTILE_TOKEN_LENGTH) {
      logEvent('warn', 'scan_rejected', { reason: 'turnstile_token_missing_or_invalid' })
      return jsonResponse({ ok: false, error: 'turnstile_required' }, 403)
    }
    if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_EXPECTED_HOSTNAME) {
      logEvent('error', 'scan_rejected', { reason: 'turnstile_not_configured' })
      return jsonResponse({ ok: false, error: 'scan_temporarily_unavailable' }, 503)
    }

    const turnstileValid = await verifyTurnstile(token, request, env)
    if (turnstileValid === null) {
      logEvent('error', 'turnstile_verification_unavailable')
      return jsonResponse({ ok: false, error: 'verification_unavailable' }, 503)
    }
    if (!turnstileValid) {
      logEvent('warn', 'scan_rejected', { reason: 'turnstile_invalid_or_replayed' })
      return jsonResponse({ ok: false, error: 'turnstile_invalid' }, 403)
    }

    try {
      const status = await triggerSmartScan(repo, email, name, env)
      if (status !== 204) {
        logEvent('error', 'smart_scan_dispatch_failed', { status })
        return jsonResponse({ ok: false, error: 'dispatch_failed' }, 502)
      }

      logEvent('info', 'smart_scan_dispatched')
      await notifyInternal(name, email, repo, env)
      return jsonResponse({ ok: true, action: 'smart_scan_triggered' }, 200)
    } catch (error) {
      logEvent('error', 'smart_scan_dispatch_error', {
        reason: error instanceof Error ? error.name.slice(0, 40) : 'unknown',
      })
      return jsonResponse({ ok: false, error: 'internal_error' }, 502)
    }
  },
}
