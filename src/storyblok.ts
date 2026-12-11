import { createApiClient } from '@storyblok/api-client'
import { defineStoryblokBlocks } from '@storyblok/astro'
import AllArticles from './storyblok/AllArticles.astro'
import Article from './storyblok/Article.astro'
import Page from './storyblok/Page.astro'
import Teaser from './storyblok/Teaser.astro'

export const apiClient = createApiClient({
  accessToken:
    import.meta.env.STORYBLOK_TOKEN || process.env.STORYBLOK_TOKEN || '',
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
