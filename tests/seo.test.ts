import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'vite'
import { afterEach, expect, it, vi } from 'vitest'
import { resolveSiteOrigin, seoPlugin } from '../build/seo'
import SeoInfoSection from '../src/components/SeoInfoSection'

let fixtureRoot: string | undefined

afterEach(async () => {
  vi.unstubAllEnvs()
  if (fixtureRoot) await rm(fixtureRoot, { recursive: true, force: true })
})

it('uses a stable local origin when no deployment origin is configured', () => {
  expect(resolveSiteOrigin(undefined)).toBe('http://localhost:5173')
  expect(resolveSiteOrigin('http://127.0.0.1:8787/')).toBe('http://127.0.0.1:8787')
})

it.each([
  'https://host.example/path',
  'https://host.example/?private=true',
  'https://host.example/#fragment',
  'https://user:pass@host.example',
  'https://host".example',
  'http://host.example',
  '//host.example',
])('rejects invalid VITE_SITE_URL: %s', (input) => {
  expect(() => resolveSiteOrigin(input)).toThrow('VITE_SITE_URL')
})

it('builds HTML and crawler files for the configured origin and uses the visible FAQ in JSON-LD', async () => {
  fixtureRoot = await mkdtemp(join(tmpdir(), 'teleprompter-seo-'))
  const sourceHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8')
  await writeFile(join(fixtureRoot, 'index.html'), sourceHtml.replace(/<script type="module"[^>]*><\/script>/, ''))
  vi.stubEnv('VITE_SITE_URL', 'https://first-launch.example.workers.dev/')

  await build({ root: fixtureRoot, configFile: false, logLevel: 'silent', plugins: [seoPlugin()] })

  const origin = 'https://first-launch.example.workers.dev'
  const html = await readFile(join(fixtureRoot, 'dist/index.html'), 'utf8')
  const sitemap = await readFile(join(fixtureRoot, 'dist/sitemap.xml'), 'utf8')
  const robots = await readFile(join(fixtureRoot, 'dist/robots.txt'), 'utf8')
  expect(html).toContain(`rel="canonical" href="${origin}/"`)
  expect(html).toContain(`property="og:url" content="${origin}/"`)
  expect(html).toContain(`property="og:image" content="${origin}/og-image.png"`)
  expect(html).toContain(`name="twitter:image" content="${origin}/og-image.png"`)
  expect(sitemap.match(/<loc>.+<\/loc>/g)).toEqual([`<loc>${origin}/</loc>`])
  expect(sitemap).toContain('<lastmod>2026-12-27</lastmod>')
  expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`)
  for (const path of ['/api/', '/ws/', '/control/', '/prompter/']) {
    expect(robots).toContain(`Disallow: ${path}`)
  }

  const json = html.match(/<script type="application\/ld\+json">\s*([\s\S]+?)\s*<\/script>/)?.[1]
  const { '@graph': [app, faq] } = JSON.parse(json ?? '')
  expect(app).toMatchObject({ '@type': 'WebApplication', url: `${origin}/`, image: `${origin}/og-image.png` })
  expect(faq).toMatchObject({ '@type': 'FAQPage', url: `${origin}/` })
  const markup = renderToStaticMarkup(createElement(SeoInfoSection))
  expect(faq.mainEntity).toHaveLength(3)
  for (const { name, acceptedAnswer } of faq.mainEntity) {
    expect(markup).toContain(`<summary>${name}</summary>`)
    expect(markup).toContain(`<p>${acceptedAnswer.text}</p>`)
  }
  expect(html).not.toContain('localhost')
})
