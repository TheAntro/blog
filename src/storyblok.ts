import { createApiClient } from '@storyblok/api-client'
import { defineStoryblokBlocks } from '@storyblok/astro'
import AllArticles from './storyblok/AllArticles.astro'
import Article from './storyblok/Article.astro'
import Page from './storyblok/Page.astro'
import Teaser from './storyblok/Teaser.astro'

const accessToken =
  import.meta.env.STORYBLOK_TOKEN || process.env.STORYBLOK_TOKEN

if (!accessToken) {
  throw new Error(
    'STORYBLOK_TOKEN is not set (add it to .env or the environment)'
  )
}

export const apiClient = createApiClient({
  accessToken,
  region: 'eu'
})

export const { StoryblokBlock, StoryblokRichText } = defineStoryblokBlocks(
  () => ({
    components: {
      page: Page,
      teaser: Teaser,
      article: Article,
      'all-articles': AllArticles
    }
  })
)
