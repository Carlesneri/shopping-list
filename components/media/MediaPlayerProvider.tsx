"use client"

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react"
import { EpubReader } from "./EpubReader"
import { MediaPlayer, type PlayerGallery } from "./MediaPlayer"
import type { PlayableMediaKind } from "@/lib/types"

interface PlayingState {
  src: string
  title: string
  kind: PlayableMediaKind
  storageKey: string
  /** Present for images: the folder's images so the player can navigate. */
  gallery?: PlayerGallery
}

interface ReadingState {
  src: string
  title: string
  storageKey?: string
}

interface PlayerContextValue {
  openPlayer: (state: PlayingState) => void
  openEpub: (state: ReadingState) => void
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

export function useMediaPlayer() {
  const ctx = useContext(PlayerContext)
  if (!ctx) {
    throw new Error("useMediaPlayer must be used within MediaPlayerProvider")
  }
  return ctx
}

/**
 * Hosts the video/audio player outside any Suspense boundary so it survives
 * router.refresh() and server action re-renders (e.g. triggered by uploads).
 * If it lived inside one, the fallback swap would unmount the player and
 * interrupt playback.
 */
export function MediaPlayerProvider({ children }: { children: ReactNode }) {
  const [playing, setPlaying] = useState<PlayingState | null>(null)
  const [reading, setReading] = useState<ReadingState | null>(null)

  const openPlayer = useCallback((state: PlayingState) => {
    setReading(null)
    setPlaying(state)
  }, [])

  const closePlayer = useCallback(() => {
    setPlaying(null)
  }, [])

  const openEpub = useCallback((state: ReadingState) => {
    setPlaying(null)
    setReading(state)
  }, [])

  const closeEpub = useCallback(() => {
    setReading(null)
  }, [])

  return (
    <PlayerContext.Provider value={{ openPlayer, openEpub }}>
      {children}
      {playing ? (
        <MediaPlayer
          src={playing.src}
          title={playing.title}
          kind={playing.kind}
          storageKey={playing.storageKey}
          gallery={playing.gallery}
          onClose={closePlayer}
        />
      ) : null}
      {reading ? (
        <EpubReader
          src={reading.src}
          title={reading.title}
          storageKey={reading.storageKey}
          onClose={closeEpub}
        />
      ) : null}
    </PlayerContext.Provider>
  )
}
