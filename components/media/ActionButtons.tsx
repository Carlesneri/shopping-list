"use client"

import {
  IconBook,
  IconDownload,
  IconExternalLink,
  IconFolderUp,
  IconHeadphones,
  IconLink,
  IconMaximize,
  IconPlayerPlay,
  IconTrash,
} from "@tabler/icons-react"
import type { MediaKind } from "@/lib/types"

function openTitle(mediaKind: MediaKind) {
  switch (mediaKind) {
    case "image":
      return "Ver imagen en pantalla completa"
    case "audio":
      return "Reproducir audio"
    case "epub":
      return "Leer en el navegador"
    case "document":
      return "Abrir con la aplicación del dispositivo"
    default:
      return "Reproducir vídeo en el navegador"
  }
}

function openLabel(entryName: string, mediaKind: MediaKind) {
  switch (mediaKind) {
    case "image":
      return `Ver ${entryName}`
    case "epub":
      return `Leer ${entryName}`
    case "document":
      return `Abrir ${entryName} con la aplicación del dispositivo`
    default:
      return `Reproducir ${entryName}`
  }
}

interface Props {
  entryName: string
  mediaKind?: MediaKind
  isFile: boolean
  isAdmin: boolean
  /** Folder delete is owner-only; file delete is owner or admin. */
  isOwner: boolean
  loading?: boolean
  onPlay: () => void
  /** Omitted when moving entries is not supported for this storage. */
  onMoveToggle?: () => void
  onDownload: () => void
  onCopyUrl: () => void
  onDelete: () => void
}

export function ActionButtons({
  entryName,
  mediaKind,
  isFile,
  isAdmin,
  isOwner,
  loading = false,
  onPlay,
  onMoveToggle,
  onDownload,
  onCopyUrl,
  onDelete,
}: Props) {
  const isBusy = loading
  const btn =
    "shrink-0 cursor-pointer rounded-md p-1.5 transition-colors disabled:cursor-wait text-primary hover:text-primary-dark disabled:text-primary/40"

  return (
    <div className="ml-auto flex items-center">
      {mediaKind ? (
        <button
          type="button"
          onClick={onPlay}
          disabled={isBusy}
          className={btn}
          title={openTitle(mediaKind)}
          aria-label={openLabel(entryName, mediaKind)}
        >
          {mediaKind === "image" ? (
            <IconMaximize size={20} color="currentColor" />
          ) : mediaKind === "audio" ? (
            <IconHeadphones size={20} color="currentColor" />
          ) : mediaKind === "epub" ? (
            <IconBook size={20} color="currentColor" />
          ) : mediaKind === "document" ? (
            <IconExternalLink size={20} color="currentColor" />
          ) : (
            <IconPlayerPlay size={20} fill="currentColor" />
          )}
        </button>
      ) : null}

      {mediaKind ? (
        <button
          type="button"
          onClick={onDownload}
          disabled={isBusy}
          className={btn}
          title="Descargar archivo al dispositivo"
          aria-label={`Descargar ${entryName}`}
        >
          <IconDownload size={20} color="currentColor" />
        </button>
      ) : null}
      {isFile ? (
        <button
          type="button"
          onClick={onCopyUrl}
          disabled={isBusy}
          className={btn}
          title="Copiar URL de descarga al portapapeles"
          aria-label={`Copiar URL de ${entryName}`}
        >
          <IconLink size={20} />
        </button>
      ) : null}
      {isAdmin && onMoveToggle ? (
        <button
          type="button"
          onClick={onMoveToggle}
          disabled={isBusy}
          className={btn}
          title="Mover a otra carpeta"
          aria-label={`Mover ${entryName}`}
        >
          <IconFolderUp size={20} />
        </button>
      ) : null}
      {isFile && (isOwner || isAdmin) ? (
        <button
          type="button"
          onClick={onDelete}
          disabled={isBusy}
          className="shrink-0 cursor-pointer rounded-md p-1.5 text-red-400 transition-colors hover:text-red-600 disabled:cursor-wait disabled:text-red-400/40"
          title="Eliminar archivo del storage"
          aria-label={`Eliminar ${entryName}`}
        >
          <IconTrash size={20} />
        </button>
      ) : null}
      {!isFile && isOwner ? (
        <button
          type="button"
          onClick={onDelete}
          disabled={isBusy}
          className="shrink-0 cursor-pointer rounded-md p-1.5 text-red-400 transition-colors hover:text-red-600 disabled:cursor-wait disabled:text-red-400/40"
          title="Eliminar carpeta y todo su contenido"
          aria-label={`Eliminar ${entryName}`}
        >
          <IconTrash size={20} />
        </button>
      ) : null}
    </div>
  )
}
