"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  IconAlertCircle,
  IconChevronLeft,
  IconChevronRight,
  IconLoader2,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"
import { getMediaEntryUrl } from "@/lib/actions/media"
import type { PlayableMediaKind } from "@/lib/types"
import {
  createPlayerDebug,
  isPlayerDebugEnabled,
  type PlayerDebug,
} from "./playerDebug"

// Remembered playback positions: keyed by a stable media id (the presigned
// URL changes on every open, so it can't be the key).
const POSITION_PREFIX = "movi-pos:"
// Remembered audio/subtitle picks for a file, keyed the same way.
const TRACKS_PREFIX = "movi-tracks:"
// Positions below this are considered "never really started".
const MIN_RESUME_SECONDS = 3

interface TrackPreference {
  language?: string
  label?: string
  trackId?: string
}

type SubtitlePreference = TrackPreference | "off"

interface SavedTracks {
  audio?: TrackPreference
  subtitles?: SubtitlePreference
}

interface NeriplayerError {
  code: string
  message: string
}

interface NeriplayerTrack {
  id: string
  label: string
  language: string
  codec: string
  external: boolean
  supported: boolean
}

interface NeriplayerEvents {
  ready: undefined
  error: NeriplayerError
  warning: NeriplayerError
  audiochange: NeriplayerTrack | null
  subtitlechange: NeriplayerTrack | null
}

interface NeriplayerOptions {
  src: string
  startTime?: number
  controls?: boolean
}

interface NeriplayerPlayer {
  ready: Promise<void>
  audioTracks: NeriplayerTrack[]
  subtitleTracks: NeriplayerTrack[]
  audioTrack: NeriplayerTrack | null
  subtitleTrack: NeriplayerTrack | null
  setAudioTrack: (id: string) => Promise<void>
  setSubtitleTrack: (id: string | null) => Promise<void>
  on: <K extends keyof NeriplayerEvents>(
    event: K,
    listener: (value: NeriplayerEvents[K]) => void,
  ) => () => void
  destroy: () => void
}

interface NeriplayerGlobal {
  createPlayer: (
    video: HTMLVideoElement,
    options: NeriplayerOptions,
  ) => NeriplayerPlayer
}

declare global {
  interface Window {
    neriplayer?: NeriplayerGlobal
  }
}

let neriplayerPromise: Promise<NeriplayerGlobal> | null = null

function loadNeriplayer(): Promise<NeriplayerGlobal> {
  if (window.neriplayer) return Promise.resolve(window.neriplayer)
  if (neriplayerPromise) return neriplayerPromise
  neriplayerPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "/neriplayer/neriplayer.js"
    script.async = true
    script.addEventListener(
      "load",
      () => {
        if (window.neriplayer) {
          resolve(window.neriplayer)
        } else {
          neriplayerPromise = null
          reject(new Error("neriplayer did not load"))
        }
      },
      { once: true },
    )
    script.addEventListener(
      "error",
      () => {
        neriplayerPromise = null
        reject(new Error("Failed to load neriplayer"))
      },
      { once: true },
    )
    document.head.append(script)
  })
  return neriplayerPromise
}

function readSavedPosition(key?: string): number {
  if (!key || typeof window === "undefined") return 0
  try {
    const raw = window.localStorage.getItem(POSITION_PREFIX + key)
    const seconds = raw ? Number.parseFloat(raw) : 0
    return Number.isFinite(seconds) && seconds >= MIN_RESUME_SECONDS
      ? seconds
      : 0
  } catch {
    return 0
  }
}

function readSavedTracks(key?: string): SavedTracks | null {
  if (!key || typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(TRACKS_PREFIX + key)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as SavedTracks) : null
  } catch {
    return null
  }
}

function matchesPreference(
  preference: TrackPreference,
  language: string | undefined,
  label: string | undefined,
): boolean {
  return (
    (!!preference.language && preference.language === language) ||
    (!!preference.label && preference.label === label)
  )
}

function findTrack(
  preference: TrackPreference,
  tracks: NeriplayerTrack[],
): NeriplayerTrack | null {
  return (
    tracks.find(
      (track) =>
        preference.trackId !== undefined && track.id === preference.trackId,
    ) ??
    tracks.find((track) =>
      matchesPreference(preference, track.language, track.label),
    ) ??
    null
  )
}

function corsRuleSnippet(): string {
  // The bucket must allow the exact origin the app is served from, since
  // presigned URLs already gate access to the files.
  const origin = window.location.origin
  return `[
  {
    "AllowedOrigins": ["${origin}"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["range"],
    "ExposeHeaders": ["Content-Range", "Content-Length", "ETag"],
    "MaxAgeSeconds": 3600
  }
]`
}

function preloadImage(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () => reject(new Error("Image failed to load"))
    image.src = src
  })
}

/** Images of the current folder, so the image view can browse prev/next. */
export interface PlayerGallery {
  mediaId: string
  images: { key: string; name: string }[]
  index: number
}

interface Props {
  src: string
  title: string
  kind: PlayableMediaKind
  /** Stable identifier (e.g. `${mediaId}:${entryKey}`) used to remember the playback position. */
  storageKey?: string
  gallery?: PlayerGallery
  onClose: () => void
}

interface GalleryNav {
  index: number
  src: string
  title: string
  loading: boolean
}

export function MediaPlayer({
  src,
  title,
  kind,
  storageKey,
  gallery,
  onClose,
}: Props) {
  const [playerReady, setPlayerReady] = useState(false)
  const [playerInstance, setPlayerInstance] = useState<NeriplayerPlayer | null>(
    null,
  )
  const [corsBlocked, setCorsBlocked] = useState(false)
  // Images pop in only after the full file is fetched; until then the modal
  // would be an empty black box, so track the load explicitly.
  const [imageState, setImageState] = useState<"loading" | "ready" | "error">(
    "loading",
  )
  // Gallery navigation (images only): the URL of each neighbor is resolved on
  // demand so no other image is fetched until the user moves to it.
  const [nav, setNav] = useState<GalleryNav | null>(() =>
    gallery ? { index: gallery.index, src, title, loading: false } : null,
  )
  const displaySrc = nav ? nav.src : src
  const displayTitle = nav ? nav.title : title
  // Reopening the player with a different file must not show the old image:
  // reset the load state when the source changes (React's render-time reset).
  const [imageSrc, setImageSrc] = useState(displaySrc)
  if (imageSrc !== displaySrc) {
    setImageSrc(displaySrc)
    setImageState("loading")
  }
  // Previous image kept underneath while the next one fades in.
  const [outgoingSrc, setOutgoingSrc] = useState<string | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: restart the fade timer whenever the displayed image changes
  useEffect(() => {
    if (!outgoingSrc) return
    const timer = window.setTimeout(() => setOutgoingSrc(null), 400)
    return () => window.clearTimeout(timer)
  }, [outgoingSrc, displaySrc])
  const playerRef = useRef<HTMLVideoElement | null>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const videoContainerRef = useRef<HTMLDivElement>(null)

  const seekBy = useCallback((delta: number) => {
    const video = playerRef.current
    if (!video) return
    const next = video.currentTime + delta
    const max = Number.isFinite(video.duration) ? video.duration : next
    video.currentTime = Math.min(Math.max(next, 0), max)
  }, [])

  const savedSeconds = useMemo(
    () => readSavedPosition(storageKey),
    [storageKey],
  )
  const savedTracks = useMemo(() => readSavedTracks(storageKey), [storageKey])
  const lastTimeRef = useRef(0)
  const endedRef = useRef(false)
  const lastSaveAtRef = useRef(0)

  // Persist the last known position (called on pause, throttled on
  // timeupdate, and once when the player closes).
  const savePosition = useCallback(() => {
    if (!storageKey || endedRef.current) return
    const seconds = lastTimeRef.current
    if (seconds < MIN_RESUME_SECONDS) return
    try {
      window.localStorage.setItem(
        POSITION_PREFIX + storageKey,
        String(Math.floor(seconds)),
      )
    } catch {
      // Storage unavailable (private mode, quota) — position just isn't kept.
    }
  }, [storageKey])

  // Save when the player closes.
  useEffect(() => {
    return () => savePosition()
  }, [savePosition])

  useEffect(() => {
    if (kind !== "video") return
    const container = videoContainerRef.current
    if (!container) return
    let cancelled = false
    let player: NeriplayerPlayer | null = null
    let debug: PlayerDebug | null = null

    setPlayerReady(false)
    setCorsBlocked(false)
    setPlayerInstance(null)

    // The player wraps its video element and moves it in the DOM, so React
    // must not own the video itself: only the container is rendered by JSX.
    const video = document.createElement("video")
    video.playsInline = true
    video.style.width = "100%"
    video.style.height = "100%"
    video.style.opacity = "0"
    container.prepend(video)
    playerRef.current = video

    const reveal = () => {
      const wrapper = video.parentElement
      if (wrapper?.classList.contains("neri")) {
        wrapper.style.opacity = "1"
      } else {
        video.style.opacity = "1"
      }
    }

    void (async () => {
      try {
        // Load the player from the static copy in /public (kept in sync by
        // scripts/copy-neriplayer.mjs). Its codec files are loaded on demand
        // from the same folder.
        const neriplayer = await loadNeriplayer()
        if (cancelled) return

        if (isPlayerDebugEnabled()) debug = createPlayerDebug(video)
        player = neriplayer.createPlayer(video, {
          src,
          startTime: savedSeconds > 0 ? savedSeconds : undefined,
        })
        setPlayerInstance(player)
        debug?.attach(player)

        const wrapper = video.parentElement
        if (wrapper?.classList.contains("neri")) {
          wrapper.style.width = "100%"
          wrapper.style.height = "100%"
          wrapper.style.opacity = "0"
          wrapper.style.transition = "opacity 150ms"
          video.style.opacity = "1"
        }

        player.on("ready", () => {
          if (cancelled) return
          reveal()
          setPlayerReady(true)
          video.play().catch(() => {})
        })
        player.on("error", (error) => {
          if (cancelled) return
          // Reveal the player so its own error screen is visible for non-CORS
          // failures instead of an endless spinner.
          reveal()
          setPlayerReady(true)
          if (/cors|failed to fetch/i.test(error.message)) {
            setCorsBlocked(true)
          }
        })
        player.on("warning", (error) => {
          console.warn("[media:player] neriplayer warning", error)
        })
      } catch (error) {
        console.error("[media:player] failed to load neriplayer", error)
        if (cancelled) return
        setPlayerReady(true)
        toast.error("No se pudo cargar el reproductor")
      }
    })()

    return () => {
      cancelled = true
      debug?.destroy()
      player?.destroy()
      video.remove()
      if (playerRef.current === video) playerRef.current = null
    }
  }, [kind, src, savedSeconds])

  const canNavigate = !!gallery && gallery.images.length > 1

  const navigate = useCallback(
    async (delta: number) => {
      if (!gallery || !nav || nav.loading) return
      const count = gallery.images.length
      const index = (nav.index + delta + count) % count
      const target = gallery.images[index]
      // Keep the current image visible (dimmed) while the URL is resolved.
      setNav({ index, src: nav.src, title: target.name, loading: true })
      try {
        const url = await getMediaEntryUrl(gallery.mediaId, target.key)
        // Decode the image before swapping so the view never collapses to an
        // empty box or flashes black between gallery entries.
        await preloadImage(url)
        setOutgoingSrc(nav.src)
        setNav((prev) =>
          prev && prev.index === index
            ? { ...prev, src: url, loading: false }
            : prev,
        )
      } catch (error) {
        console.error("[media:gallery] failed to load image", error)
        toast.error("No se pudo cargar la imagen")
        setNav((prev) =>
          prev && prev.index === index ? { ...prev, loading: false } : prev,
        )
      }
    },
    [gallery, nav],
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
      if (!canNavigate) return
      if (event.key === "ArrowLeft") void navigate(-1)
      if (event.key === "ArrowRight") void navigate(1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose, canNavigate, navigate])

  // Track the media position: update the ref on every timeupdate, persist on
  // pause (and throttled while playing), clear on end.
  useEffect(() => {
    if (!storageKey || kind === "image") return
    const media = kind === "video" ? playerRef.current : audioRef.current
    if (!media) return

    const currentTime = () => {
      const seconds = (media as unknown as { currentTime?: unknown })
        .currentTime
      return typeof seconds === "number" && Number.isFinite(seconds)
        ? seconds
        : 0
    }

    function onTimeUpdate() {
      lastTimeRef.current = currentTime()
      if (Date.now() - lastSaveAtRef.current > 5000) {
        lastSaveAtRef.current = Date.now()
        savePosition()
      }
    }
    function onPause() {
      lastTimeRef.current = currentTime()
      savePosition()
    }
    function onEnded() {
      endedRef.current = true
      try {
        window.localStorage.removeItem(POSITION_PREFIX + storageKey)
      } catch {
        // Ignore storage failures — worst case the video resumes near the end.
      }
    }

    media.addEventListener("timeupdate", onTimeUpdate)
    media.addEventListener("pause", onPause)
    media.addEventListener("ended", onEnded)

    return () => {
      media.removeEventListener("timeupdate", onTimeUpdate)
      media.removeEventListener("pause", onPause)
      media.removeEventListener("ended", onEnded)
    }
  }, [kind, storageKey, savePosition])

  // Remember the audio and subtitle tracks the viewer picks for this file, and
  // put them back on the next play. Track ids are only stable within a file, so
  // the preference is keyed by the same stable media id as the position.
  useEffect(() => {
    if (kind !== "video" || !storageKey || !playerInstance || !playerReady) {
      return
    }
    const player = playerInstance

    let restored = !savedTracks
    let applying = false

    async function restoreTracks() {
      if (restored) return
      restored = true

      const preference: SavedTracks = savedTracks ?? {}
      const selections: Promise<void>[] = []
      applying = true
      try {
        if (preference.audio) {
          const track = findTrack(preference.audio, player.audioTracks)
          if (track?.supported) selections.push(player.setAudioTrack(track.id))
        }

        const subtitlePreference = preference.subtitles
        if (subtitlePreference === "off") {
          selections.push(player.setSubtitleTrack(null))
        } else if (subtitlePreference) {
          const track = findTrack(subtitlePreference, player.subtitleTracks)
          if (track?.supported) {
            selections.push(player.setSubtitleTrack(track.id))
          }
        }

        await Promise.allSettled(selections)
      } finally {
        applying = false
      }
    }

    function patchSavedTracks(patch: SavedTracks) {
      try {
        window.localStorage.setItem(
          TRACKS_PREFIX + storageKey,
          JSON.stringify({ ...readSavedTracks(storageKey), ...patch }),
        )
      } catch {
        // Storage unavailable — track choices just aren't kept.
      }
    }

    function saveAudioTrack(track: NeriplayerTrack | null) {
      if (!restored || applying || !track) return
      patchSavedTracks({
        audio: {
          language: track.language || undefined,
          label: track.label || undefined,
          trackId: track.id,
        },
      })
    }

    function saveSubtitleTrack(track: NeriplayerTrack | null) {
      if (!restored || applying) return
      patchSavedTracks({
        subtitles: track
          ? {
              language: track.language || undefined,
              label: track.label || undefined,
              trackId: track.id,
            }
          : "off",
      })
    }

    const offs = [
      player.on("audiochange", saveAudioTrack),
      player.on("subtitlechange", saveSubtitleTrack),
    ]
    void restoreTracks()

    return () => {
      for (const off of offs) off()
    }
  }, [kind, storageKey, savedTracks, playerInstance, playerReady])

  useEffect(() => {
    if (kind !== "video") return

    // On touch devices, rotate to landscape → fullscreen, back to portrait → exit.
    const landscape = window.matchMedia(
      "(orientation: landscape) and (pointer: coarse)",
    )
    const container = () => videoContainerRef.current

    function onChange(event: MediaQueryListEvent) {
      if (event.matches) {
        container()
          ?.requestFullscreen()
          .catch(() => {})
      } else if (document.fullscreenElement === container()) {
        document.exitFullscreen().catch(() => {})
      }
    }

    landscape.addEventListener("change", onChange)
    return () => {
      landscape.removeEventListener("change", onChange)
      if (document.fullscreenElement === container()) {
        document.exitFullscreen().catch(() => {})
      }
    }
  }, [kind])

  // Each click after the first (rapid multi-click) on the right half seeks
  // forward 10s and on the left half seeks back 10s.
  useEffect(() => {
    if (kind !== "video") return
    const container = videoContainerRef.current
    if (!container) return
    const element = container

    let lastClickAt = 0
    let singleClickTimer: number | null = null

    function onClick(event: MouseEvent) {
      if (event.target !== playerRef.current) return
      // Always swallow the player's own click handler; single clicks toggle
      // playback ourselves after a short delay so a double click never does.
      event.preventDefault()
      event.stopPropagation()

      const now = Date.now()
      // event.detail is unreliable for touch taps, so fall back to timing.
      const multiClick = event.detail >= 2 || now - lastClickAt < 500
      lastClickAt = now
      if (singleClickTimer !== null) {
        window.clearTimeout(singleClickTimer)
        singleClickTimer = null
      }

      if (multiClick) {
        const rect = element.getBoundingClientRect()
        const onRight = event.clientX >= rect.left + rect.width / 2
        seekBy(onRight ? 10 : -10)
        return
      }

      const video = playerRef.current
      if (!video) return
      singleClickTimer = window.setTimeout(() => {
        singleClickTimer = null
        if (video.paused) {
          video.play().catch(() => {})
        } else {
          video.pause()
        }
      }, 400)
    }

    element.addEventListener("click", onClick, true)
    return () => {
      element.removeEventListener("click", onClick, true)
      if (singleClickTimer !== null) window.clearTimeout(singleClickTimer)
    }
  }, [kind, seekBy])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose()
      }}
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-xl border-2 border-black/20 bg-black">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <p className="min-w-0 truncate text-sm font-medium text-white">
            {displayTitle}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 cursor-pointer text-white/70 transition-colors hover:text-white"
            aria-label="Cerrar"
          >
            <IconX size={20} />
          </button>
        </div>
        {kind === "image" ? (
          <div className="relative flex max-h-[75vh] min-h-48 items-center justify-center bg-black p-2">
            {imageState !== "ready" && !outgoingSrc ? (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2">
                {imageState === "loading" ? (
                  <>
                    <IconLoader2
                      size={36}
                      className="animate-spin text-white/60"
                      aria-label="Cargando"
                    />
                    <span className="sr-only">Cargando imagen</span>
                  </>
                ) : (
                  <>
                    <IconAlertCircle size={28} className="text-amber-400" />
                    <p className="text-sm text-white/70">
                      No se pudo cargar la imagen
                    </p>
                  </>
                )}
              </div>
            ) : null}
            {outgoingSrc ? (
              // biome-ignore lint/performance/noImgElement: presigned R2 image, next/image can't fetch cross-origin
              <img
                src={outgoingSrc}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 h-full w-full object-contain p-2"
              />
            ) : null}
            {/* biome-ignore lint/a11y/useAltText: title is rendered in the modal header */}
            {/* biome-ignore lint/performance/noImgElement: presigned R2 image, next/image can't fetch cross-origin */}
            <img
              src={displaySrc}
              onLoad={() => setImageState("ready")}
              onError={() => setImageState("error")}
              className={`relative z-10 max-h-[75vh] w-auto max-w-full object-contain transition-opacity duration-300 ease-out ${
                imageState === "ready" ? "opacity-100" : "opacity-0"
              }`}
            />
            {canNavigate && gallery ? (
              <>
                {nav?.loading ? (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50">
                    <IconLoader2
                      size={36}
                      className="animate-spin text-white/60"
                      aria-label="Cargando"
                    />
                  </div>
                ) : null}
                <span className="absolute right-2 top-2 z-10 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white/80">
                  {nav ? nav.index + 1 : gallery.index + 1} /{" "}
                  {gallery.images.length}
                </span>
                <button
                  type="button"
                  onClick={() => void navigate(-1)}
                  disabled={Boolean(nav?.loading)}
                  title="Imagen anterior (←)"
                  aria-label="Imagen anterior"
                  className="absolute left-2 top-1/2 z-10 -translate-y-1/2 cursor-pointer rounded-full bg-black/60 p-2 text-white/80 transition-colors hover:bg-black/80 hover:text-white disabled:cursor-wait disabled:opacity-50"
                >
                  <IconChevronLeft size={22} />
                </button>
                <button
                  type="button"
                  onClick={() => void navigate(1)}
                  disabled={Boolean(nav?.loading)}
                  title="Imagen siguiente (→)"
                  aria-label="Imagen siguiente"
                  className="absolute right-2 top-1/2 z-10 -translate-y-1/2 cursor-pointer rounded-full bg-black/60 p-2 text-white/80 transition-colors hover:bg-black/80 hover:text-white disabled:cursor-wait disabled:opacity-50"
                >
                  <IconChevronRight size={22} />
                </button>
              </>
            ) : null}
          </div>
        ) : kind === "audio" ? (
          <div className="flex items-center justify-center bg-black px-4 py-8">
            <audio
              ref={audioRef}
              src={src}
              controls
              autoPlay
              onLoadedMetadata={(event) => {
                if (savedSeconds > 0) {
                  event.currentTarget.currentTime = savedSeconds
                }
              }}
              className="w-full"
            />
          </div>
        ) : (
          <div
            ref={videoContainerRef}
            className="relative aspect-video max-h-[calc(100svh-5.5rem)] w-full bg-black [&:fullscreen]:aspect-auto [&:fullscreen]:h-full"
          >
            {!playerReady && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
                <IconLoader2
                  size={36}
                  className="animate-spin text-white/60"
                  aria-label="Cargando"
                />
              </div>
            )}
            {corsBlocked && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 overflow-auto bg-black p-4 text-center">
                <IconAlertCircle size={28} className="text-amber-400" />
                <p className="text-sm font-bold text-white">
                  El navegador bloqueó el vídeo por CORS
                </p>
                <p className="max-w-md text-xs leading-relaxed text-white/70">
                  Añade esta regla CORS a tu bucket de Cloudflare R2 (Settings →
                  CORS policy) para permitir la lectura de archivos:
                </p>
                <pre className="max-w-full overflow-x-auto rounded-lg border border-white/20 bg-white/10 p-3 text-left font-mono text-[11px] leading-relaxed text-white">
                  {corsRuleSnippet()}
                </pre>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(corsRuleSnippet())
                      .then(() => toast.success("Regla CORS copiada"))
                      .catch(() => toast.error("No se pudo copiar"))
                  }}
                  className="cursor-pointer rounded-full border border-white/30 px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/10"
                >
                  Copiar regla
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
