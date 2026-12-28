import { tinteMetrica } from './calculo/formato'
import { expect, test } from 'vitest'
// @ts-expect-error el proyecto no trae @types/node; Vitest corre en Node y ?raw lo procesaría Tailwind
import { readdirSync, readFileSync } from 'node:fs'

const css = readFileSync(new URL('./estilos.css', import.meta.url), 'utf8') as string

const colores = (bloque: string): Record<string, string> =>
  Object.fromEntries([...bloque.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2].toLowerCase()]))

const claro = colores(css.match(/@theme static \{([\s\S]*?)\n\}/)![1])
const oscuro = { ...claro, ...colores(css.match(/:root\[data-tema="oscuro"\] \{([\s\S]*?)\n  \}/)![1]) }

const lineal = (h: string) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
const luminancia = (h: string) => { const [r, g, b] = lineal(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
const oklab = (h: string) => {
  const [r, g, b] = lineal(h)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
const deltaE = (a: string, b: string) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i])) * 100

test('contraste del texto ≥ 4,5:1 en los dos temas', () => {
  for (const tema of [claro, oscuro])
    for (const t of ['texto', 'suave', 'acento', 'sube', 'baja', 'aviso'])
      for (const f of ['fondo', 'panel']) expect(contraste(tema[t], tema[f])).toBeGreaterThanOrEqual(4.5)
})
test('sobre-acento legible sobre el acento', () => { for (const tema of [claro, oscuro]) expect(contraste(tema['sobre-acento'], tema.acento)).toBeGreaterThanOrEqual(4.5) })
test('aviso y baja se distinguen', () => { for (const tema of [claro, oscuro]) expect(deltaE(tema.aviso, tema.baja)).toBeGreaterThanOrEqual(15) })
test('las tarjetas de cartera: texto legible sobre el panel y sobre el relleno del gráfico, y líneas que se ven sobre el panel', () => {
  for (const tema of [claro, oscuro]) for (const c of ['cartera1', 'cartera2', 'cartera3', 'cartera4', 'cartera5', 'sincartera']) {
    for (const e of ['a', 'b']) expect(contraste(tema[`${c}-t`], tema[`${c}-${e}`])).toBeGreaterThanOrEqual(4.5)
    expect(contraste(tema[c], tema.panel)).toBeGreaterThanOrEqual(3)
  }
})
test('una línea que compara no se confunde con el color de una cartera', () => {
  for (const tema of [claro, oscuro]) for (const s of ['serie1', 'serie2', 'serie3']) for (const c of ['cartera1', 'cartera2', 'cartera3', 'cartera4', 'cartera5']) expect(deltaE(tema[s], tema[c])).toBeGreaterThanOrEqual(12)
})
test('la tinta y lo que sube se distinguen', () => { for (const tema of [claro, oscuro]) expect(deltaE(tema.acento, tema.sube)).toBeGreaterThanOrEqual(15) })
test('texto legible sobre los tintes de las métricas', () => {
  for (const tema of [claro, oscuro]) for (const f of ['tinte-sube', 'tinte-baja']) for (const t of ['texto', 'suave']) expect(contraste(tema[t], tema[f])).toBeGreaterThanOrEqual(4.5)
})

test('texto legible sobre los mapas de calor en petróleo (55 % de cantidad, lo más fuerte que llegan)', () => {
  const mezcla = (a: string, b: string, p: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * p + parseInt(b.slice(i, i + 2), 16) * (1 - p)).toString(16).padStart(2, '0')).join('')
  for (const tema of [claro, oscuro]) expect(contraste(tema.texto, mezcla(tema.cantidad, tema.panel, 0.55))).toBeGreaterThanOrEqual(4.5)
})

test('tinte fuerte: cifra legible', () => {
  for (const tema of [claro, oscuro]) for (const f of ['tinte-sube-fuerte', 'tinte-baja-fuerte']) expect(contraste(tema.texto, tema[f])).toBeGreaterThanOrEqual(4.5)
})
test('tinteMetrica: más intenso solo en el 10 % de cada extremo', () => {
  const t = (p: number | null) => tinteMetrica(p)?.background.replace('var(--color-tinte-', '').replace(')', '')
  expect([100, 90, 89, 75, 74, 25, 24, 10, 9, 0, null].map(t)).toEqual(['sube-fuerte', 'sube-fuerte', 'sube', 'sube', undefined, undefined, 'baja', 'baja', 'baja-fuerte', 'baja-fuerte', undefined])
})
test('percentiles y pestañas legibles sobre su tinte', () => {
  for (const tema of [claro, oscuro]) for (const [t, f] of [['sube', 'tinte-sube'], ['baja', 'tinte-baja'], ['suave', 'segmento'], ['texto', 'pastilla'], ['suave', 'tuyo']]) expect(contraste(tema[t], tema[f])).toBeGreaterThanOrEqual(4.5)
})

test('escala tipográfica: sin tamaños sueltos en px en los componentes (el informe A4 va aparte, en puntos)', () => {
  const dir = new URL('./', import.meta.url)
  const sueltos = (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.tsx') && !f.endsWith('Informe.tsx'))
    .flatMap((f) => [...(readFileSync(new URL(f, dir), 'utf8') as string).matchAll(/text-\[\d+(?:\.\d+)?px\]/g)].map((m) => `${f}: ${m[0]}`))
  expect(sueltos).toEqual([])
})

const pantallas = (() => {
  const dir = new URL('./', import.meta.url)
  return (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.endsWith('Informe.tsx')).map((f) => [f, readFileSync(new URL(f, dir), 'utf8') as string] as const)
})()
const hallados = (r: RegExp) => pantallas.flatMap(([f, s]) => [...s.matchAll(r)].map((m) => `${f}: ${m[0]}`))

test('radios: solo panel, control, celda y la píldora', () => {
  expect(hallados(/\brounded(?:-(?!panel\b|control\b|celda\b|full\b|none\b|[tblr]-none\b)[\w[\]-]+|(?=[\s"'`]))/g)).toEqual([])
})
test('iconos: los de Icono.tsx, no símbolos de texto (▲ y ▼ sí, que dicen algo)', () => {
  expect(hallados(/[★☆✕✖↺▾▸●‹›]|>×</g)).toEqual([])
})
