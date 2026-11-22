import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { StorageEntry } from "@/lib/types"
import { MediaFileList } from "./MediaFileList"

const listMediaStorageEntries = vi.fn()
const getMediaEntryUrl = vi.fn()
const openEpub = vi.fn()

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
  }),
}))

vi.mock("./MediaPlayerProvider", () => ({
  useMediaPlayer: () => ({ openPlayer: vi.fn(), openEpub }),
}))

vi.mock("@/lib/actions/media", () => ({
  listMediaStorageEntries: (...args: unknown[]) =>
    listMediaStorageEntries(...args),
  listMediaFolders: vi.fn().mockResolvedValue([]),
  createMediaFolder: vi.fn(),
  deleteMediaEntry: vi.fn(),
  deleteMediaFolder: vi.fn(),
  getMediaEntryUrl: (...args: unknown[]) => getMediaEntryUrl(...args),
  moveMediaEntry: vi.fn(),
}))

const rootEntries: StorageEntry[] = [
  { key: "movie.mp4", name: "movie.mp4", type: "file", mediaKind: "video" },
]

const folderEntries: StorageEntry[] = [
  {
    key: "videos/clip.mp4",
    name: "clip.mp4",
    type: "file",
    mediaKind: "video",
  },
]

function renderList(overrides: {
  currentPath: string
  serverPath?: string
  entries: StorageEntry[]
}) {
  return render(
    <MediaFileList
      mediaId="storage-1"
      entries={overrides.entries}
      isAdmin={false}
      isOwner={false}
      provider="cloudflare-r2"
      currentPath={overrides.currentPath}
      serverPath={overrides.serverPath ?? ""}
      onPathChange={() => {}}
    />,
  )
}

describe("MediaFileList deep-linked folder", () => {
  beforeEach(() => {
    getMediaEntryUrl.mockReset()
    openEpub.mockReset()
    listMediaStorageEntries.mockReset()
    listMediaStorageEntries.mockImplementation(
      async (_mediaId: string, prefix = "") =>
        prefix === "" ? rootEntries : folderEntries,
    )
  })

  it("renders the server snapshot of the ?p folder without fetching it", async () => {
    renderList({
      currentPath: "videos/",
      serverPath: "videos/",
      entries: folderEntries,
    })

    expect(screen.getByText("clip.mp4")).toBeInTheDocument()
    expect(screen.queryByText("movie.mp4")).not.toBeInTheDocument()
    expect(listMediaStorageEntries).not.toHaveBeenCalledWith(
      "storage-1",
      "videos/",
    )
  })

  it("fetches the root when navigating back from the deep-linked folder", async () => {
    const { rerender } = renderList({
      currentPath: "videos/",
      serverPath: "videos/",
      entries: folderEntries,
    })

    rerender(
      <MediaFileList
        mediaId="storage-1"
        entries={folderEntries}
        isAdmin={false}
        isOwner={false}
        provider="cloudflare-r2"
        currentPath=""
        serverPath="videos/"
        onPathChange={() => {}}
      />,
    )

    await waitFor(() =>
      expect(listMediaStorageEntries).toHaveBeenCalledWith("storage-1", ""),
    )
    expect(await screen.findByText("movie.mp4")).toBeInTheDocument()
  })
})

describe("MediaFileList EPUB files", () => {
  beforeEach(() => {
    getMediaEntryUrl.mockResolvedValue("https://example.com/book.epub")
    openEpub.mockReset()
  })

  it("opens EPUB files in the in-app reader", async () => {
    renderList({
      currentPath: "",
      entries: [
        {
          key: "books/novel.epub",
          name: "novel.epub",
          type: "file",
          mediaKind: "epub",
        },
      ],
    })

    fireEvent.click(screen.getByRole("button", { name: "Leer novel.epub" }))

    await waitFor(() =>
      expect(openEpub).toHaveBeenCalledWith({
        src: "https://example.com/book.epub",
        title: "novel.epub",
        storageKey: "storage-1:books/novel.epub",
      }),
    )
  })
})
