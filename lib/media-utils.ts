import type { MediaKind, StorageEntry } from "./types"

/** Single-shot CopyObject and PUT top out at 5 GB in S3/R2. Moving (copy +
 * delete) is rejected above this size. */
export const MOVE_MAX_SIZE = 5 * 1024 * 1024 * 1024

const VIDEO_EXTENSIONS = [
  "mp4",
  "mov",
  "webm",
  "mkv",
  "avi",
  "m4v",
  "mpeg",
  "mpg",
]

const IMAGE_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "heic",
  "heif",
  "avif",
  "svg",
  "bmp",
]

const AUDIO_EXTENSIONS = [
  "mp3",
  "wav",
  "ogg",
  "aac",
  "flac",
  "m4a",
  "opus",
  "wma",
]

/** EPUB books are read in the in-app reader. */
const EPUB_EXTENSIONS = ["epub"]

/** Text/document formats shown in the list and opened with the device's
 * default application instead of the in-browser player. */
const DOCUMENT_EXTENSIONS = [
  "pdf",
  "mobi",
  "azw",
  "azw3",
  "fb2",
  "djvu",
  "cbz",
  "cbr",
  "txt",
  "md",
  "markdown",
  "rtf",
  "odt",
  "ods",
  "odp",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "csv",
  "json",
  "xml",
  "html",
  "htm",
  "yaml",
  "yml",
  "log",
  "tex",
  "org",
  "srt",
  "vtt",
  "ass",
  "ssa",
  "sub",
]

/** Sorts storage entries for listings: folders first, then by name. Mirrors
 * the server-side ordering of listMediaStorageEntries. */
export function compareStorageEntries(a: StorageEntry, b: StorageEntry) {
  if (a.type !== b.type) return a.type === "folder" ? -1 : 1
  return a.name.localeCompare(b.name)
}

/**
 * Detects the media kind from a file name / object key extension. Returns
 * undefined for anything that is not a recognized video, image, audio or
 * document file.
 */
export function detectMediaKind(key: string): MediaKind | undefined {
  const ext = key.split(".").at(-1)?.toLowerCase() ?? ""
  if (VIDEO_EXTENSIONS.includes(ext)) return "video"
  if (IMAGE_EXTENSIONS.includes(ext)) return "image"
  if (AUDIO_EXTENSIONS.includes(ext)) return "audio"
  if (EPUB_EXTENSIONS.includes(ext)) return "epub"
  if (DOCUMENT_EXTENSIONS.includes(ext)) return "document"
  return undefined
}
