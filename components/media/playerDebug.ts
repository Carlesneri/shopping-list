/**
 * Playback diagnostics, shown over the video when the page URL has `?debug=1`.
 * Meant for devices without dev tools (Android TV boxes), to tell apart a
 * starved buffer, a decoder that can't keep up and a busy main thread.
 */

const UPDATE_MS = 1000

interface DebugPlayer {
  audioTrack: { codec: string } | null
}

export interface PlayerDebug {
  /** Shows the overlay. Call once the player has wrapped the video. */
  attach: (player: DebugPlayer) => void
  destroy: () => void
}

export function isPlayerDebugEnabled(): boolean {
  return new URLSearchParams(window.location.search).get("debug") === "1"
}

/**
 * The player doesn't expose the video codec nor the format it converts audio
 * to, so read both from the MIME types it hands to Media Source Extensions.
 */
function recordMimeTypes() {
  const mimes = new Map<SourceBuffer, string>()
  if (typeof MediaSource === "undefined") {
    return { mimes, restore: () => {} }
  }

  const original = MediaSource.prototype.addSourceBuffer
  let current: MediaSource | null = null

  MediaSource.prototype.addSourceBuffer = function (mime) {
    const buffer = original.call(this, mime)
    // The player builds a new MediaSource when it restarts its engine.
    if (current !== this) mimes.clear()
    current = this
    mimes.set(buffer, mime)

    if (typeof buffer.changeType === "function") {
      const changeType = buffer.changeType.bind(buffer)
      buffer.changeType = (next) => {
        changeType(next)
        mimes.set(buffer, next)
      }
    }
    return buffer
  }

  return {
    mimes,
    restore: () => {
      MediaSource.prototype.addSourceBuffer = original
    },
  }
}

function bufferedAhead(video: HTMLVideoElement): number {
  const { buffered, currentTime } = video
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.1 && buffered.end(i) > currentTime)
      return buffered.end(i) - currentTime
  }
  return 0
}

/** Must be created before the player, so its source buffers are recorded. */
export function createPlayerDebug(video: HTMLVideoElement): PlayerDebug {
  const { mimes, restore } = recordMimeTypes()

  const overlay = document.createElement("pre")
  overlay.className =
    "pointer-events-none absolute left-2 top-2 z-20 m-0 whitespace-pre-wrap rounded bg-black/80 p-2 text-left font-mono text-xs leading-snug text-white"

  let timer = 0
  let hasPlayed = false
  let stalls = 0
  let stalledMs = 0
  let stalledSince: number | null = null
  let longTaskMs = 0
  let maxBusy = 0
  let lastTick = performance.now()
  let lastTotal = 0
  let lastDropped = 0

  function endStall() {
    if (stalledSince === null) return
    stalledMs += performance.now() - stalledSince
    stalledSince = null
  }
  function onPlaying() {
    hasPlayed = true
    endStall()
  }
  function onWaiting() {
    // Startup and seeks always wait: only count interruptions.
    if (!hasPlayed || video.seeking || stalledSince !== null) return
    stalls++
    stalledSince = performance.now()
  }

  video.addEventListener("playing", onPlaying)
  video.addEventListener("waiting", onWaiting)
  video.addEventListener("seeking", endStall)

  const canObserveLongTasks =
    typeof PerformanceObserver !== "undefined" &&
    !!PerformanceObserver.supportedEntryTypes?.includes("longtask")
  const observer = canObserveLongTasks
    ? new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) longTaskMs += entry.duration
      })
    : null
  observer?.observe({ entryTypes: ["longtask"] })

  function render(player: DebugPlayer) {
    const now = performance.now()
    const elapsed = Math.max(1, now - lastTick)
    lastTick = now

    const formats = [...mimes.values()]
    const codecOf = (type: string) => {
      const mime = formats.find((format) => format.startsWith(`${type}/`))
      return mime ? (/codecs="([^"]+)"/.exec(mime)?.[1] ?? mime) : "?"
    }

    const quality = video.getVideoPlaybackQuality?.()
    let frames = "no disponible"
    if (quality) {
      const { totalVideoFrames: total, droppedVideoFrames: dropped } = quality
      // Counters restart when the player reloads the video element.
      const newTotal = total >= lastTotal ? total - lastTotal : total
      const newDropped =
        dropped >= lastDropped ? dropped - lastDropped : dropped
      lastTotal = total
      lastDropped = dropped
      const fps = Math.max(0, ((newTotal - newDropped) * 1000) / elapsed)
      const percent = total > 0 ? (dropped / total) * 100 : 0
      frames = `${dropped}/${total} perdidos (${percent.toFixed(1)}%), ahora ${newDropped} · ${fps.toFixed(0)} fps`
    }

    let busy = "no disponible"
    if (observer) {
      const percent = Math.min(100, (longTaskMs / elapsed) * 100)
      longTaskMs = 0
      maxBusy = Math.max(maxBusy, percent)
      busy = `${percent.toFixed(0)}% bloqueado (máx. ${maxBusy.toFixed(0)}%)`
    }

    const stalledTotal =
      stalledMs + (stalledSince === null ? 0 : now - stalledSince)
    const { deviceMemory } = navigator as Navigator & { deviceMemory?: number }

    overlay.textContent = [
      `Vídeo: ${codecOf("video")} · ${video.videoWidth}x${video.videoHeight}`,
      `Audio: ${player.audioTrack?.codec || "?"} → ${codecOf("audio")}`,
      `Fotogramas: ${frames}`,
      `Búfer: ${bufferedAhead(video).toFixed(1)} s`,
      `Cortes: ${stalls} (${(stalledTotal / 1000).toFixed(1)} s)`,
      `Hilo principal: ${busy}`,
      `Equipo: ${deviceMemory ?? "?"} GB · ${navigator.hardwareConcurrency ?? "?"} núcleos`,
    ].join("\n")
  }

  return {
    attach(player) {
      // Inside the player's wrapper, which is what its button makes fullscreen.
      video.parentElement?.append(overlay)
      render(player)
      timer = window.setInterval(() => render(player), UPDATE_MS)
    },
    destroy() {
      window.clearInterval(timer)
      observer?.disconnect()
      video.removeEventListener("playing", onPlaying)
      video.removeEventListener("waiting", onWaiting)
      video.removeEventListener("seeking", endStall)
      overlay.remove()
      restore()
    },
  }
}
