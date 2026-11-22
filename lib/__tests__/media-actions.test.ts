import { beforeEach, describe, expect, it, vi } from "vitest"

const sendMock = vi.fn()

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => ({
    user: { email: "user@example.com" },
  })),
}))

vi.mock("@/lib/crypto", () => ({
  decryptSecret: vi.fn(() => "super-secret"),
}))

vi.mock("@/lib/firebase-admin", () => ({
  getDB: vi.fn(() => ({
    collection: () => ({
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => ({
            allowedUsers: [{ email: "user@example.com", role: "owner" }],
            memberEmails: ["user@example.com"],
            config: {
              accountId: "account-123",
              accessKeyId: "access-key",
              bucket: "mi-bucket",
              secretEnc: "iv:tag:secret",
              S3APIendpoint: "https://account-123.r2.cloudflarestorage.com",
            },
          }),
          ref: { update: vi.fn() },
        }),
      }),
    }),
  })),
}))

// Command mocks are constructed with `new`, so they cannot be arrow functions.
function commandMock(input: unknown) {
  return input
}

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn(function (this: { send: typeof sendMock }) {
    this.send = sendMock
  }),
  ListObjectsV2Command: vi.fn(commandMock),
}))

import { listMediaStorageEntries } from "../actions/media"

describe("listMediaStorageEntries", () => {
  beforeEach(() => {
    sendMock.mockReset()
    sendMock.mockResolvedValue({
      CommonPrefixes: [{ Prefix: "images/" }, { Prefix: "docs/" }],
      Contents: [
        {
          Key: "images/photo.jpg",
          Size: 120,
          LastModified: new Date("2024-01-01"),
        },
        { Key: "readme.txt", Size: 42, LastModified: new Date("2024-01-02") },
        { Key: "archive.zip", Size: 7, LastModified: new Date("2024-01-03") },
      ],
    })
  })

  it("lists folders and files from the configured bucket", async () => {
    const entries = await listMediaStorageEntries("media-1")

    expect(entries).toEqual([
      expect.objectContaining({ key: "docs/", name: "docs", type: "folder" }),
      expect.objectContaining({
        key: "images/",
        name: "images",
        type: "folder",
      }),
      expect.objectContaining({
        key: "images/photo.jpg",
        name: "photo.jpg",
        type: "file",
        size: 120,
      }),
      expect.objectContaining({
        key: "readme.txt",
        name: "readme.txt",
        type: "file",
        mediaKind: "document",
        size: 42,
      }),
    ])
  })

  it("lists text/document files and hides unsupported ones", async () => {
    const entries = await listMediaStorageEntries("media-1")

    expect(entries.some((e) => e.key === "readme.txt")).toBe(true)
    expect(entries.some((e) => e.key === "archive.zip")).toBe(false)
  })

  it("throws a timeout error if the bucket request fails", async () => {
    sendMock.mockRejectedValueOnce(new Error("timeout"))

    await expect(listMediaStorageEntries("media-1")).rejects.toThrow(
      "Timeout al conectar con el storage",
    )
  })
})
