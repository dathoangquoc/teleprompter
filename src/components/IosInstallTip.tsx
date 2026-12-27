import { useState } from 'react'
import './ios-install-tip.css'

const dismissedKey = 'teleprompter:ios-install-tip-dismissed'

export function shouldShowIosInstallTip(userAgent: string, platform: string, touchPoints: number, standalone: boolean) {
  const isIos = /iPad|iPhone|iPod/i.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1)
  const isSafari = /Version\/\S+.*Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent)
  return isIos && isSafari && !standalone
}

function shouldShowTip() {
  if (typeof window === 'undefined') return false
  const { userAgent, platform, maxTouchPoints, standalone } = navigator as Navigator & { standalone?: boolean }
  if (!shouldShowIosInstallTip(userAgent, platform, maxTouchPoints, Boolean(standalone || window.matchMedia('(display-mode: standalone)').matches))) {
    return false
  }
  try {
    return window.localStorage.getItem(dismissedKey) !== '1'
  } catch {
    return true
  }
}

export default function IosInstallTip() {
  const [visible, setVisible] = useState(shouldShowTip)
  if (!visible) return null

  function dismiss() {
    setVisible(false)
    try {
      window.localStorage.setItem(dismissedKey, '1')
    } catch {
      // Still hide for this visit if storage isn't available.
    }
  }

  return (
    <aside className="ios-install-tip" aria-label="iOS fullscreen tip">
      <p>Tip: Tap <strong>Share</strong> → <strong>Add to Home Screen</strong> for fullscreen without the address bar.</p>
      <button type="button" aria-label="Dismiss iOS install tip" onClick={dismiss}>Dismiss</button>
    </aside>
  )
}
