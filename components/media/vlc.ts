/**
 * Hands a video over to the VLC app on Android. Old TV boxes can play files in
 * VLC (it uses the hardware decoder) that stutter inside the browser.
 */

function isAndroid(): boolean {
  // TV browsers often send a desktop user agent; the platform still tells an
  // ARM Linux device, which in practice is Android.
  return (
    /android/i.test(navigator.userAgent) ||
    /^Linux (arm|aarch)/i.test(navigator.platform)
  )
}

/** Same-origin files (the Drive proxy) need the session cookie, which VLC
 * doesn't have; presigned storage URLs work anywhere. */
export function canOpenInVlc(src: string): boolean {
  const url = new URL(src, window.location.href)
  return (
    isAndroid() &&
    url.protocol === "https:" &&
    url.origin !== window.location.origin
  )
}

/** Android intent URL: https://developer.chrome.com/docs/android/intents */
export function vlcIntentUrl(
  src: string,
  title: string,
  positionSeconds = 0,
): string {
  const url = new URL(src)
  const position = Math.floor(positionSeconds * 1000)
  const intent = [
    `scheme=${url.protocol.slice(0, -1)}`,
    "package=org.videolan.vlc",
    "action=android.intent.action.VIEW",
    // An explicit type makes VLC open its video player and read the extras.
    `type=${encodeURIComponent("video/*")}`,
    `S.title=${encodeURIComponent(title)}`,
    // "l." marks a long: VLC expects the position in milliseconds.
    ...(position > 0 ? [`l.position=${position}`] : []),
    "end",
  ]
  return `intent://${url.host}${url.pathname}${url.search}#Intent;${intent.join(";")}`
}
