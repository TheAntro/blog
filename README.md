# blog

A project to create a personal blog site.

You can read the blog at [blog.antro.dev](https://blog.antro.dev).

## Development environment

The blog site uses Astro as a framework. Refer to [Astro documentation](https://docs.astro.build/en/getting-started/) for more details on Astro.

[Prettier](https://prettier.io/) is used for code formatting purposes.

Package manager for this project is [npm](https://www.npmjs.com/). Node version is managed with [nvm](https://github.com/nvm-sh/nvm) — run `nvm use` in the project root to pick up the version from `.nvmrc`.

## Publishing

The site is deployed to Azure Static Web Apps by the [Build and publish blog](.github/workflows/publish.yml) workflow, which is triggered by:

- a push to `main` (code changes)
- the **Publish** button in Storyblok (content changes), via a webhook
- a manual run from GitHub Actions

### How the Storyblok integration works

Storyblok has no direct GitHub Actions integration, so a managed Azure Functions API (in [`api/`](api)), deployed with the site, bridges the two:

```
Storyblok publish webhook → /api/storyblok-publish/<token> → GitHub repository_dispatch → build & deploy workflow
```

The function (`api/src/functions/storyblok-publish.ts`) validates the request, triggers a `storyblok-publish` repository dispatch event on this repository, and Storyblok content changes go live on the next build, a few minutes later.

### One-time setup

1. **Create a GitHub fine-grained personal access token** with `Contents: Read and write` permission for the `TheAntro/blog` repository ([docs](https://docs.github.com/en/rest/repos/repos#create-a-repository-dispatch-event)).

2. **Configure the Static Web App app settings** (replace the placeholder values with your own):

   ```bash
   openssl rand -hex 20 # use the output as the path token below

   az staticwebapp appsettings set \
     --name blog \
     --resource-group blog \
     --setting-names \
       "GITHUB_DISPATCH_TOKEN=<the fine-grained PAT>" \
       "STORYBLOK_WEBHOOK_PATH_TOKEN=<random value from openssl>"
   ```

   On a paid Storyblok plan you can also set `STORYBLOK_WEBHOOK_SECRET` (the webhook secret from Storyblok) to enable webhook signature verification.

3. **Add the webhook in Storyblok**: open your space's **Settings → Webhooks → + New Webhook**, set the endpoint URL to `https://blog.antro.dev/api/storyblok-publish/<path token>` and select the **published**, **unpublished**, **deleted** and **moved** story events. Give the webhook a **Webhook secret** if you set `STORYBLOK_WEBHOOK_SECRET` above.

From now on, pressing **Publish** in Storyblok deploys the site. Webhook deliveries can be inspected under **Settings → Webhooks → View logs**; failed deliveries are not retried, so check the logs if publishing stops working (for example after the PAT expires).

### Working on the API

The API is written in erasable-syntax-only TypeScript and compiled with `tsc` during the workflow. From the `api/` directory you can run `npm run build`, `npm test` (compile and run the smoke test suite) or `npm start` (local Azure Functions host).

Once a code change is merged to `main`, the workflow installs dependencies, compiles the API, builds the site and uploads both to the Static Web App, so the webhook endpoint is kept up to date with the rest of the site.
