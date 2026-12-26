import { afterEach, describe, expect, it, vi } from "vitest"
import { canOpenInVlc, vlcIntentUrl } from "./vlc"

const R2_URL =
  "https://acc.r2.cloudflarestorage.com/bucket/Serie%201x08.mkv?X-Amz-Credential=a%2Fb&X-Amz-Signature=abc"

function stubDevice(userAgent: string, platform: string) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent)
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform)
}

describe("canOpenInVlc", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("accepts presigned URLs on Android, even with a desktop user agent", () => {
    stubDevice("Mozilla/5.0 (Linux; Android 9; V9m)", "Linux armv8l")
    expect(canOpenInVlc(R2_URL)).toBe(true)
    stubDevice("Mozilla/5.0 (X11; Linux x86_64)", "Linux armv8l")
    expect(canOpenInVlc(R2_URL)).toBe(true)
  })

  it("rejects other devices and files behind the session", () => {
    stubDevice("Mozilla/5.0 (Macintosh)", "MacIntel")
    expect(canOpenInVlc(R2_URL)).toBe(false)
    stubDevice("Mozilla/5.0 (Linux; Android 9; V9m)", "Linux armv8l")
    expect(canOpenInVlc("/api/media/1/file?key=a.mkv")).toBe(false)
  })
})

describe("vlcIntentUrl", () => {
  it("keeps the signed URL intact and escapes the extras", () => {
    const [data, intent] = vlcIntentUrl(R2_URL, "A; b=c #1.mkv", 90.5).split(
      "#Intent;",
    )
    expect(data.replace(/^intent:/, "https:")).toBe(R2_URL)
    expect(intent.split(";")).toEqual([
      "scheme=https",
      "package=org.videolan.vlc",
      "action=android.intent.action.VIEW",
      "type=video%2F*",
      "S.title=A%3B%20b%3Dc%20%231.mkv",
      "l.position=90500",
      "end",
    ])
  })

  it("omits the position when starting from the beginning", () => {
    expect(vlcIntentUrl(R2_URL, "a.mkv")).not.toContain("position")
  })
})
