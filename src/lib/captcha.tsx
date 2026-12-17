import { useEffect, useRef } from 'react'

/** Public site key of the Cloudflare Turnstile widget. Empty means the check is switched off in the website. */
export const captchaKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

type Turnstile = {
  render: (el: HTMLElement, o: { sitekey: string; callback: (t: string) => void; 'expired-callback': () => void }) => string
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

let loading: Promise<void> | undefined
const load = () =>
  (loading ??= new Promise<void>((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    s.onload = () => ok()
    s.onerror = () => fail(new Error('The security check could not load'))
    document.head.append(s)
  }))

/** Shows the "I am human" check. A token is single use, so mount a fresh one (change `key`) after each attempt. */
export function Captcha({ onToken }: { onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!captchaKey) return
    let id: string | undefined
    let gone = false
    load().then(
      () => {
        if (gone || !box.current || !window.turnstile) return
        id = window.turnstile.render(box.current, { sitekey: captchaKey, callback: onToken, 'expired-callback': () => onToken('') })
      },
      () => onToken(''),
    )
    return () => {
      gone = true
      if (id) window.turnstile?.remove(id)
    }
  }, [onToken])
  return captchaKey ? <div ref={box} /> : null
}
