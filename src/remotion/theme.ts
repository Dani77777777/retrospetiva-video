import { loadFont } from '@remotion/fonts'
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff2'
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff2'
import inter800 from '@fontsource/inter/files/inter-latin-800-normal.woff2'
import bricolage700 from '@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-700-normal.woff2'
import bricolage800 from '@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff2'

// Cores e tipos de letra do site (RetroSlideView): azul-escuro, dourado, cores das classes.

export const C = {
  navy: '#172554',
  navyDeep: '#0b1433',
  navyMid: '#1e3a8a',
  gold: '#facc15',
  goldSoft: '#fde68a',
  goldDeep: '#f59e0b',
  white: '#ffffff',
  muted: 'rgba(219,234,254,0.78)',
  faint: 'rgba(219,234,254,0.5)',
  card: 'rgba(255,255,255,0.07)',
  cardStrong: 'rgba(255,255,255,0.11)',
  line: 'rgba(255,255,255,0.14)',
}

export const SECTION_COLORS: Record<string, string> = {
  rebentos: '#059669',
  ticoes: '#991b1b',
  exploradores: '#eab308',
  companheiros: '#2563eb',
  embaixadores: '#64748b',
  lideres: '#7c3aed',
}

/** Pódio: as mesmas cores do site (ouro, prata, bronze). */
export const PODIUM_STYLE = [
  { ring: C.gold, pedestal: `linear-gradient(180deg, ${C.goldSoft}, ${C.goldDeep})`, text: '#451a03' },
  { ring: '#cbd5e1', pedestal: 'linear-gradient(180deg, #f1f5f9, #94a3b8)', text: '#1e293b' },
  { ring: '#fb923c', pedestal: 'linear-gradient(180deg, #fdba74, #b45309)', text: '#431407' },
]

export const DISPLAY = '"Bricolage Grotesque", "Inter", sans-serif'
export const BODY = '"Inter", "Helvetica Neue", Arial, sans-serif'

// Os tipos de letra vão dentro da app (sem internet). loadFont espera que carreguem
// antes de cada fotograma ser capturado.
let fontsPromise: Promise<unknown> | null = null
export function ensureFonts() {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      loadFont({ family: 'Inter', url: inter400, weight: '400' }),
      loadFont({ family: 'Inter', url: inter600, weight: '600' }),
      loadFont({ family: 'Inter', url: inter800, weight: '800' }),
      loadFont({ family: 'Bricolage Grotesque', url: bricolage700, weight: '700' }),
      loadFont({ family: 'Bricolage Grotesque', url: bricolage800, weight: '800' }),
    ]).catch(() => undefined)
  }
  return fontsPromise
}
ensureFonts()

const nf = new Intl.NumberFormat('pt-PT')
/** Números em pt-PT ("184 520"). */
export const fmt = (n: number) => nf.format(Math.round(n))
