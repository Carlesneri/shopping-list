import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createPlayerDebug, isPlayerDebugEnabled } from "./playerDebug"

class FakeMediaSource {
  addSourceBuffer(_mime: string) {
    return { changeType: vi.fn() }
  }
}

function setup() {
  const wrapper = document.createElement("div")
  const video = document.createElement("video")
  wrapper.append(video)
  document.body.append(wrapper)
  return { wrapper, video }
}

describe("playerDebug", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal("MediaSource", FakeMediaSource)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
    window.history.replaceState(null, "", "/")
  })

  it("is only enabled with ?debug=1", () => {
    expect(isPlayerDebugEnabled()).toBe(false)
    window.history.replaceState(null, "", "/?debug=0")
    expect(isPlayerDebugEnabled()).toBe(false)
    window.history.replaceState(null, "", "/?p=videos&debug=1")
    expect(isPlayerDebugEnabled()).toBe(true)
  })

  it("shows codecs, dropped frames and stalls, following audio changes", () => {
    const { wrapper, video } = setup()
    let quality = { totalVideoFrames: 0, droppedVideoFrames: 0 }
    video.getVideoPlaybackQuality = () => quality as VideoPlaybackQuality

    const debug = createPlayerDebug(video)
    const source = new MediaSource()
    source.addSourceBuffer('video/mp4; codecs="hvc1.2.4.L153.B0"')
    const audio = source.addSourceBuffer('audio/mp4; codecs="mp4a.40.2"')
    debug.attach({ audioTrack: { codec: "eac3" } })

    expect(wrapper.textContent).toContain("hvc1.2.4.L153.B0")
    expect(wrapper.textContent).toContain("eac3 → mp4a.40.2")

    // Waiting before the first frame is startup, not a stall.
    video.dispatchEvent(new Event("waiting"))
    video.dispatchEvent(new Event("playing"))
    video.dispatchEvent(new Event("waiting"))
    audio.changeType('audio/mp4; codecs="flac"')
    quality = { totalVideoFrames: 24, droppedVideoFrames: 6 }
    vi.advanceTimersByTime(1000)

    expect(wrapper.textContent).toContain("eac3 → flac")
    expect(wrapper.textContent).toContain("6/24 perdidos (25.0%)")
    expect(wrapper.textContent).toContain("18 fps")
    expect(wrapper.textContent).toContain("Cortes: 1 (1.0 s)")

    debug.destroy()
  })

  it("removes the overlay and restores MediaSource on destroy", () => {
    const { wrapper, video } = setup()
    const original = MediaSource.prototype.addSourceBuffer
    const debug = createPlayerDebug(video)
    expect(MediaSource.prototype.addSourceBuffer).not.toBe(original)
    debug.attach({ audioTrack: null })
    debug.destroy()

    expect(wrapper.querySelector("pre")).toBeNull()
    expect(MediaSource.prototype.addSourceBuffer).toBe(original)
    expect(vi.getTimerCount()).toBe(0)
  })
})
