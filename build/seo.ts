import { loadEnv, type Plugin } from 'vite'
import { teleprompterFaq, teleprompterFeatures } from '../src/components/seoContent.ts'

const localOrigin = 'http://localhost:5173'
// Update when landing content changes; using the build date would break reproducibility.
const landingLastModified = '2026-12-27'
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]'])

export function resolveSiteOrigin(input: string | undefined): string {
  const value = input?.trim()
  if (!value) return localOrigin

  const url = URL.parse(value)
  if (
    !url ||
    !/^https?:\/\/(?:[\w.\p{L}\p{N}-]+|\[[\da-f:]+\])(?::\d+)?\/?$/iu.test(value) ||
    !/^(?:[a-z\d.-]+|\[[\da-f:]+\])$/i.test(url.hostname) ||
    (url.protocol !== 'https:' && !localHosts.has(url.hostname))
  ) {
    throw new Error('VITE_SITE_URL must be an HTTPS origin (HTTP is allowed for localhost), without a path, credentials, query or fragment.')
  }
  return url.origin
}

function structuredData(origin: string): string {
  const url = `${origin}/`
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'Teleprompter',
        url,
        image: `${origin}/og-image.png`,
        description: 'Free browser teleprompter with mirror mode for beam-splitter glass and two-device remote control.',
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'Web, iOS, Android',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: teleprompterFeatures.map(({ title }) => title),
      },
      {
        '@type': 'FAQPage',
        url,
        mainEntity: teleprompterFaq.map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
    ],
  }).replaceAll('<', '\\u003c')
}

function crawlFiles(origin: string) {
  return {
    '/robots.txt': {
      contentType: 'text/plain; charset=utf-8',
      source: [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /ws/',
        'Disallow: /control/',
        'Disallow: /prompter/',
        `Sitemap: ${origin}/sitemap.xml`,
        '',
      ].join('\n'),
    },
    '/sitemap.xml': {
      contentType: 'application/xml; charset=utf-8',
      source: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${landingLastModified}</lastmod>
  </url>
</urlset>
`,
    },
  }
}

export function seoPlugin(): Plugin {
  let origin = localOrigin

  return {
    name: 'teleprompter-seo',
    configResolved({ mode, envDir }) {
      origin = resolveSiteOrigin(loadEnv(mode, envDir, 'VITE_SITE_URL').VITE_SITE_URL)
      const url = new URL(origin)
      if (mode === 'deploy' && (url.protocol !== 'https:' || localHosts.has(url.hostname))) {
        throw new Error('Set VITE_SITE_URL to the public HTTPS origin before deploying.')
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html.replaceAll('__SITE_ORIGIN__', origin).replace(
          '<!-- seo:structured-data -->',
          () => `<script type="application/ld+json">${structuredData(origin)}</script>`,
        )
      },
    },
    configureServer(server) {
      const files = new Map(Object.entries(crawlFiles(origin)))
      server.middlewares.use((req, res, next) => {
        const file = files.get(req.url?.split('?')[0] ?? '')
        if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
        res.setHeader('Content-Type', file.contentType)
        res.end(req.method === 'HEAD' ? undefined : file.source)
      })
    },
    generateBundle() {
      if (this.environment.name !== 'client') return
      for (const [path, { source }] of Object.entries(crawlFiles(origin))) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source })
      }
    },
  }
}
