import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

const publicRoot = new URL('../public/', import.meta.url)

async function expectPngSize(path: string, width: number, height: number) {
  const png = await readFile(new URL(path, publicRoot))
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(png.subarray(12, 16).toString('ascii')).toBe('IHDR')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([width, height])
}

it('ships the install manifest with correctly sized PNG icons and a maskable large icon', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', publicRoot), 'utf8'))
  expect(manifest).toMatchObject({
    start_url: '/', scope: '/', display: 'standalone', background_color: '#000000', theme_color: '#000000',
  })
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(({ sizes }: { sizes: string }) => sizes === `${size}x${size}`)
    expect(icon).toMatchObject({ src: `/icons/icon-${size}.png`, type: 'image/png' })
    if (size === 512) expect(icon.purpose.split(' ')).toContain('maskable')
    await expectPngSize(icon.src.slice(1), size, size)
  }
  await expectPngSize('icons/apple-touch-icon.png', 180, 180)
})

it('ships a 1200 by 630 PNG social preview', async () => {
  await expectPngSize('og-image.png', 1200, 630)
})
