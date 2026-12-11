// Smoke test for the Storyblok publish webhook handler.
// Runs the compiled handler directly against a stubbed request and fetch,
// so no Azure Functions host or real GitHub API is needed.
//
// Run with: npm test (from the api/ directory)

import { createHmac } from 'node:crypto'
import type {
  HttpRequest,
  HttpResponseInit,
  InvocationContext
} from '@azure/functions'
import { handlePublish } from '../src/functions/storyblok-publish.js'

process.env.STORYBLOK_WEBHOOK_PATH_TOKEN = 'test-path-token'
process.env.STORYBLOK_WEBHOOK_SECRET = 'test-webhook-secret'
process.env.GITHUB_DISPATCH_TOKEN = 'test-github-token'
process.env.GITHUB_REPOSITORY_NAME = 'TheAntro/blog'

interface RecordedDispatch {
  url: string
  headers: Record<string, string>
  body: string
}

let failures = 0
let dispatchRequests: RecordedDispatch[] = []

const originalFetch = globalThis.fetch
globalThis.fetch = async (
  input: string | URL | Request,
  init?: RequestInit
): Promise<Response> => {
  const headers = (init?.headers ?? {}) as Record<string, string>
  const body = init?.body
  dispatchRequests.push({
    url: String(input),
    headers,
    body: typeof body === 'string' ? body : ''
  })
  return { ok: true, status: 204 } as unknown as Response
}

function hmac(body: string, secret: string): string {
  return createHmac('sha1', secret).update(body).digest('hex')
}

function createRequest(options: {
  token?: string
  body: string
  signature?: string
}): HttpRequest {
  const headers = new Headers()
  if (options.signature !== undefined) {
    headers.set('webhook-signature', options.signature)
  }

  const request = {
    params: { token: options.token },
    headers,
    text: async () => options.body
  }

  return request as unknown as HttpRequest
}

const stubContext = {
  log: () => {},
  error: () => {}
} as unknown as InvocationContext

function check(name: string, condition: boolean, details = ''): void {
  if (condition) {
    console.log(`PASS: ${name}`)
  } else {
    failures += 1
    console.error(`FAIL: ${name} ${details}`)
  }
}

function header(response: HttpResponseInit, name: string): string {
  const headers = (response.headers ?? {}) as Record<string, string>
  return headers[name] ?? ''
}

const storyPayload = JSON.stringify({
  text: 'The user published the Story hello-world',
  action: 'published',
  space_id: 123,
  story_id: 456,
  full_slug: 'hello-world'
})

async function run(): Promise<void> {
  // 1. Valid path token and signature triggers a deployment.
  dispatchRequests = []
  let response = await handlePublish(
    createRequest({
      token: 'test-path-token',
      body: storyPayload,
      signature: hmac(storyPayload, 'test-webhook-secret')
    }),
    stubContext
  )
  check('valid request returns 202', response.status === 202)
  check(
    'valid request returns JSON content type',
    header(response, 'Content-Type') === 'application/json'
  )
  check('valid request calls GitHub once', dispatchRequests.length === 1)
  const dispatch = dispatchRequests[0]
  check(
    'dispatch targets the repository dispatches endpoint',
    dispatch.url === 'https://api.github.com/repos/TheAntro/blog/dispatches',
    dispatch.url
  )
  check(
    'dispatch authorizes with the PAT',
    dispatch.headers.Authorization === 'Bearer test-github-token'
  )
  const dispatchBody = JSON.parse(dispatch.body) as {
    event_type?: string
    client_payload?: { action?: string; full_slug?: string }
  }
  check(
    'dispatch sends the storyblok-publish event type',
    dispatchBody.event_type === 'storyblok-publish'
  )
  check(
    'dispatch forwards the story action and slug',
    dispatchBody.client_payload?.action === 'published' &&
      dispatchBody.client_payload?.full_slug === 'hello-world'
  )

  // 2. Wrong path token is rejected.
  dispatchRequests = []
  response = await handlePublish(
    createRequest({
      token: 'wrong-token',
      body: storyPayload,
      signature: hmac(storyPayload, 'test-webhook-secret')
    }),
    stubContext
  )
  check('wrong path token returns 401', response.status === 401)
  check('wrong path token does not call GitHub', dispatchRequests.length === 0)

  // 3. Missing path token is rejected.
  response = await handlePublish(
    createRequest({
      token: undefined,
      body: storyPayload,
      signature: hmac(storyPayload, 'test-webhook-secret')
    }),
    stubContext
  )
  check('missing path token returns 401', response.status === 401)

  // 4. Invalid signature is rejected when a secret is configured.
  dispatchRequests = []
  response = await handlePublish(
    createRequest({
      token: 'test-path-token',
      body: storyPayload,
      signature: 'deadbeef'
    }),
    stubContext
  )
  check('invalid signature returns 401', response.status === 401)
  check('invalid signature does not call GitHub', dispatchRequests.length === 0)

  // 5. Signature is optional when no secret is configured.
  delete process.env.STORYBLOK_WEBHOOK_SECRET
  dispatchRequests = []
  response = await handlePublish(
    createRequest({ token: 'test-path-token', body: storyPayload }),
    stubContext
  )
  check('no secret configured returns 202', response.status === 202)
  process.env.STORYBLOK_WEBHOOK_SECRET = 'test-webhook-secret'

  // 6. Invalid JSON payload is rejected.
  dispatchRequests = []
  response = await handlePublish(
    createRequest({
      token: 'test-path-token',
      body: 'not json',
      signature: hmac('not json', 'test-webhook-secret')
    }),
    stubContext
  )
  check('invalid payload returns 400', response.status === 400)
  check('invalid payload does not call GitHub', dispatchRequests.length === 0)

  // 7. GitHub API failure is surfaced as 502.
  globalThis.fetch = async () => ({ ok: false, status: 401 }) as Response
  response = await handlePublish(
    createRequest({
      token: 'test-path-token',
      body: storyPayload,
      signature: hmac(storyPayload, 'test-webhook-secret')
    }),
    stubContext
  )
  check('GitHub failure returns 502', response.status === 502)
  globalThis.fetch = originalFetch

  // 8. Missing dispatch token is surfaced as 500.
  delete process.env.GITHUB_DISPATCH_TOKEN
  response = await handlePublish(
    createRequest({
      token: 'test-path-token',
      body: storyPayload,
      signature: hmac(storyPayload, 'test-webhook-secret')
    }),
    stubContext
  )
  check('missing dispatch token returns 500', response.status === 500)
  process.env.GITHUB_DISPATCH_TOKEN = 'test-github-token'
}

run()
  .then(() => {
    if (failures > 0) {
      console.error(`\n${failures} check(s) failed`)
      process.exit(1)
    }
    console.log('\nAll checks passed')
  })
  .catch((error: unknown) => {
    console.error(error)
    process.exit(1)
  })
