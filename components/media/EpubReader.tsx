"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  IconAlertCircle,
  IconChevronLeft,
  IconChevronRight,
  IconLoader2,
  IconMaximize,
  IconMinimize,
  IconX,
} from "@tabler/icons-react"
import type { Book, Location, Rendition } from "epubjs"

const POSITION_PREFIX = "movi-epub:"

function readPosition(key?: string): string | null {
  if (!key || typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(POSITION_PREFIX + key)
  } catch {
    return null
  }
}

function savePosition(key: string | undefined, cfi: string) {
  if (!key) return
  try {
    window.localStorage.setItem(POSITION_PREFIX + key, cfi)
  } catch {
    // Ignore storage quota/private-mode errors.
  }
}

interface Props {
  src: string
  title: string
  /** Stable identifier used to remember the reading position. */
  storageKey?: string
  onClose: () => void
}

export function EpubReader({ src, title, storageKey, onClose }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const renditionRef = useRef<Rendition | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [position, setPosition] = useState<{ index: number; total: number }>()
  const [atStart, setAtStart] = useState(true)
  const [atEnd, setAtEnd] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    function onChange() {
      setFullscreen(document.fullscreenElement === modalRef.current)
    }
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  async function toggleFullscreen() {
    const element = modalRef.current
    if (!element) return

    // iOS Safari has no element fullscreen; use the CSS full-viewport mode.
    if (!element.requestFullscreen) {
      setFullscreen((value) => !value)
      return
    }

    try {
      if (document.fullscreenElement === element) {
        await document.exitFullscreen()
      } else {
        await element.requestFullscreen()
      }
    } catch (error) {
      console.error("[media:epub] fullscreen failed", error)
    }
  }

  useEffect(() => {
    let cancelled = false
    let book: Book | null = null
    let rendition: Rendition | null = null
    setStatus("loading")
    setPosition(undefined)
    setAtStart(true)
    setAtEnd(false)

    async function load() {
      try {
        const { default: ePub } = await import("epubjs")
        if (cancelled || !containerRef.current) return

        book = ePub(src)
        rendition = book.renderTo(containerRef.current, {
          width: "100%",
          height: "100%",
          flow: "paginated",
          spread: "auto",
        })
        renditionRef.current = rendition

        const saved = readPosition(storageKey)
        try {
          await rendition.display(saved ?? undefined)
        } catch {
          // A stale/invalid CFI must not prevent opening the book.
          await rendition.display()
        }
        if (cancelled) return
        setStatus("ready")

        const spineItems = (book.spine as unknown as { spineItems?: unknown[] })
          .spineItems
        const total = spineItems?.length ?? 0

        rendition.on("relocated", (location: Location) => {
          const cfi = location?.start?.cfi
          if (cfi) savePosition(storageKey, cfi)
          setAtStart(Boolean(location?.atStart))
          setAtEnd(Boolean(location?.atEnd))
          if (total > 0) {
            setPosition({ index: (location?.start?.index ?? 0) + 1, total })
          }
        })
      } catch (error) {
        console.error("[media:epub] failed to open", error)
        if (!cancelled) setStatus("error")
      }
    }

    void load()

    return () => {
      cancelled = true
      renditionRef.current = null
      try {
        rendition?.destroy()
      } catch {
        // Already torn down.
      }
      try {
        book?.destroy()
      } catch {
        // Already torn down.
      }
    }
  }, [src, storageKey])

  const next = useCallback(() => {
    void renditionRef.current?.next()
  }, [])

  const previous = useCallback(() => {
    void renditionRef.current?.prev()
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        // Let the browser exit native fullscreen before closing the reader.
        if (document.fullscreenElement) return
        if (fullscreen) {
          setFullscreen(false)
          return
        }
        onClose()
        return
      }
      if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault()
        next()
        return
      }
      if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault()
        previous()
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [fullscreen, next, onClose, previous])

  const ready = status === "ready"

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/70 ${
        fullscreen ? "p-0" : "p-4"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={(event) => {
        if (
          event.key === "Escape" &&
          !fullscreen &&
          !document.fullscreenElement
        )
          onClose()
      }}
    >
      <div
        ref={modalRef}
        className={`flex w-full flex-col overflow-hidden bg-white ${
          fullscreen
            ? "h-full max-w-none rounded-none border-0"
            : "h-[90svh] max-w-4xl rounded-xl border-2 border-black/20"
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/10 px-4 py-3">
          <p className="min-w-0 truncate text-sm font-medium text-text">
            {title}
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="cursor-pointer text-text/50 transition-colors hover:text-text"
              title={
                fullscreen ? "Salir de pantalla completa" : "Pantalla completa"
              }
              aria-label={
                fullscreen ? "Salir de pantalla completa" : "Pantalla completa"
              }
            >
              {fullscreen ? (
                <IconMinimize size={20} />
              ) : (
                <IconMaximize size={20} />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer text-text/50 transition-colors hover:text-text"
              aria-label="Cerrar"
            >
              <IconX size={20} />
            </button>
          </div>
        </div>
        <div className="relative min-h-0 flex-1">
          {status === "loading" ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white">
              <IconLoader2
                size={36}
                className="animate-spin text-text/40"
                aria-label="Cargando"
              />
              <span className="sr-only">Cargando libro</span>
            </div>
          ) : null}
          {status === "error" ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white p-4 text-center">
              <IconAlertCircle size={28} className="text-amber-500" />
              <p className="text-sm font-medium text-text">
                No se pudo abrir el EPUB
              </p>
              <p className="text-xs text-text/60">
                Descárgalo y ábrelo con tu aplicación de lectura.
              </p>
            </div>
          ) : null}
          <div ref={containerRef} className="h-full w-full" />
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-black/10 px-4 py-2">
          <button
            type="button"
            onClick={previous}
            disabled={!ready || atStart}
            title="Página anterior (←)"
            aria-label="Página anterior"
            className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-text/70 transition-colors hover:bg-black/5 hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <IconChevronLeft size={16} />
            Anterior
          </button>
          <span className="text-xs text-text/50">
            {position ? `${position.index} / ${position.total}` : null}
          </span>
          <button
            type="button"
            onClick={next}
            disabled={!ready || atEnd}
            title="Página siguiente (→)"
            aria-label="Página siguiente"
            className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-text/70 transition-colors hover:bg-black/5 hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            Siguiente
            <IconChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
