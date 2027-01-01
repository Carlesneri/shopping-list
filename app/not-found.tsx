import type { Metadata } from "next"
import Link from "next/link"
import { IconArrowLeft, IconUfoFilled } from "@tabler/icons-react"

export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: false },
}

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-20 text-center">
      <div className="relative pt-24">
        <span className="absolute -bottom-2 -right-4 text-5xl font-black text-text/40 select-none">
          404
        </span>
      </div>
      <h1 className="text-3xl font-extrabold mt-8 mb-3 text-balance">
        Esta página se ha perdido en el espacio
      </h1>
      <p className="text-text/60 max-w-md mx-auto mb-8 leading-relaxed">
        No encontramos lo que buscabas. Puede que el enlace sea incorrecto, que
        se haya eliminado o que no tengas acceso.
      </p>
      <Link
        href="/"
        className="inline-flex items-center gap-2 rounded-2xl bg-primary-dark px-5 py-3 font-bold text-white shadow-[0_4px_0_0_#3a8a00] transition-transform hover:bg-primary hover:translate-y-px hover:shadow-[0_3px_0_0_#3a8a00] active:translate-y-1 active:shadow-none"
      >
        <IconArrowLeft size={18} strokeWidth={2.5} />
        Volver al inicio
      </Link>
    </div>
  )
}
