import {
  app,
  type HttpRequest,
  type HttpResponseInit,
  type InvocationContext
} from '@azure/functions'
import { createHmac, timingSafeEqual } from 'node:crypto'

const GITHUB_API_VERSION = '2022-11-28'

interface StoryblokWebhookPayload {
  action?: string
  space_id?: number
  story_id?: number
  full_slug?: string
}

interface StoryblokDispatchClientPayload {
  action: string | undefined
  full_slug: string | undefined
}

function jsonResponse(status: number, body: object): HttpResponseInit {
  return {
    status,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }
}

function safeEqual(
  actual: string | undefined,
  expected: string | undefined
): boolean {
  const actualBuffer = Buffer.from(String(actual ?? ''))
  const expectedBuffer = Buffer.from(String(expected ?? ''))

  if (
    actualBuffer.length === 0 ||
    expectedBuffer.length === 0 ||
    actualBuffer.length !== expectedBuffer.length
  ) {
    return false
  }

  return timingSafeEqual(actualBuffer, expectedBuffer)
}

/**
 * Receives a Storyblok publish webhook and triggers the GitHub Actions
 * deploy workflow via a repository dispatch event.
 *
 * Storyblok sends a fixed JSON payload with a `webhook-signature` header
 * (HMAC-SHA1 of the raw body) and expects a 2xx response with a JSON
 * content type. Storyblok webhooks do not retry on failure.
 *
 * Access control:
 * - a secret path token (`STORYBLOK_WEBHOOK_PATH_TOKEN` app setting)
 *   makes the endpoint URL unguessable
 * - when a `STORYBLOK_WEBHOOK_SECRET` app setting exists, the
 *   `webhook-signature` header is verified as well (Storyblok paid plans)
 *
 * Required app settings:
 * - `GITHUB_DISPATCH_TOKEN`: fine-grained GitHub PAT with Contents
 *   read/write permission for the repository
 *
 * Optional app settings:
 * - `GITHUB_REPOSITORY_NAME`: defaults to `TheAntro/blog`
 * - `STORYBLOK_WEBHOOK_SECRET`: Storyblok webhook secret for signature
 *   verification (paid plans only)
 */
async function handlePublish(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  const pathToken = process.env.STORYBLOK_WEBHOOK_PATH_TOKEN
  if (!pathToken || !safeEqual(request.params.token, pathToken)) {
    return jsonResponse(401, { error: 'unauthorized' })
  }

  const rawBody = await request.text()

  const webhookSecret = process.env.STORYBLOK_WEBHOOK_SECRET
  if (webhookSecret) {
    const signature = request.headers.get('webhook-signature') ?? ''
    const expectedSignature = createHmac('sha1', webhookSecret)
      .update(rawBody)
      .digest('hex')

    if (!safeEqual(signature, expectedSignature)) {
      return jsonResponse(401, { error: 'invalid signature' })
    }
  }

  let payload: StoryblokWebhookPayload
  try {
    payload = JSON.parse(rawBody) as StoryblokWebhookPayload
  } catch {
    return jsonResponse(400, { error: 'invalid payload' })
  }

  const githubToken = process.env.GITHUB_DISPATCH_TOKEN
  if (!githubToken) {
    context.error('GITHUB_DISPATCH_TOKEN app setting is not configured')
    return jsonResponse(500, { error: 'dispatch token not configured' })
  }

  const repository = process.env.GITHUB_REPOSITORY_NAME ?? 'TheAntro/blog'
  const clientPayload: StoryblokDispatchClientPayload = {
    action: payload.action,
    full_slug: payload.full_slug
  }

  const response = await fetch(
    `https://api.github.com/repos/${repository}/dispatches`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${githubToken}`,
        'Content-Type': 'application/json',
        'User-Agent': 'blog-storyblok-webhook',
        'X-GitHub-Api-Version': GITHUB_API_VERSION
      },
      body: JSON.stringify({
        event_type: 'storyblok-publish',
        client_payload: clientPayload
      })
    }
  )

  if (!response.ok) {
    context.error(
      `GitHub dispatch request failed with status ${response.status}`
    )
    return jsonResponse(502, { error: 'failed to trigger deployment' })
  }

  context.log(
    `Triggered deployment for Storyblok action '${payload.action}' on story '${payload.full_slug}'`
  )
  return jsonResponse(202, { triggered: true })
}

export { handlePublish }

app.http('storyblok-publish', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'storyblok-publish/{token}',
  handler: handlePublish
})
