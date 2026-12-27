import { expect, it } from 'vitest'
import { shouldShowIosInstallTip } from '../src/components/IosInstallTip'

const iphoneSafari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const desktopSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const iphoneChrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1'

it('shows the tip in ordinary iPhone Safari and desktop-mode iPad Safari', () => {
  expect(shouldShowIosInstallTip(iphoneSafari, 'iPhone', 5, false)).toBe(true)
  expect(shouldShowIosInstallTip(desktopSafari, 'MacIntel', 5, false)).toBe(true)
})

it('omits the instruction in standalone mode, desktop Safari, and iPhone Chrome', () => {
  expect(shouldShowIosInstallTip(iphoneSafari, 'iPhone', 5, true)).toBe(false)
  expect(shouldShowIosInstallTip(desktopSafari, 'MacIntel', 0, false)).toBe(false)
  expect(shouldShowIosInstallTip(iphoneChrome, 'iPhone', 5, false)).toBe(false)
})
