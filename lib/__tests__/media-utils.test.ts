import { describe, expect, it } from "vitest"
import { detectMediaKind } from "../media-utils"

describe("detectMediaKind", () => {
  it("detects video, image and audio files", () => {
    expect(detectMediaKind("videos/clip.mp4")).toBe("video")
    expect(detectMediaKind("photos/pic.JPG")).toBe("image")
    expect(detectMediaKind("music/song.flac")).toBe("audio")
  })

  it("detects text and document files", () => {
    expect(detectMediaKind("book.pdf")).toBe("document")
    expect(detectMediaKind("notes/readme.txt")).toBe("document")
    expect(detectMediaKind("subs/movie.srt")).toBe("document")
  })

  it("detects EPUB books separately from documents", () => {
    expect(detectMediaKind("books/novel.epub")).toBe("epub")
    expect(detectMediaKind("BOOK.EPUB")).toBe("epub")
  })

  it("returns undefined for unsupported files", () => {
    expect(detectMediaKind("archive.zip")).toBeUndefined()
    expect(detectMediaKind("folder/")).toBeUndefined()
  })
})
