// Propuesta de pesos que solo mira el riesgo (covarianzas): mínima volatilidad o riesgo igualado. La rentabilidad pasada no
// entra a propósito: optimizarla elige lo que ya subió.

export type Metodo = 'volatilidad' | 'riesgo'
/** pesos en %, de 0,5 en 0,5 y sumando 100; topado: el tope pedido era imposible y se ha subido lo justo. */
export type Propuesta = { pesos: number[]; topado: boolean }

const PASO = 0.5
const suma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)

/** El punto más cercano a `v` con 0 ≤ w ≤ tope y suma `total` (bisección sobre lo que se resta a todos). */
function proyectar(v: number[], total: number, tope: number): number[] {
  const con = (t: number) => v.map((x) => Math.min(tope, Math.max(0, x - t)))
  let a = Math.min(...v) - tope, b = Math.max(...v)
  for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (suma(con(m)) > total) a = m; else b = m }
  return con((a + b) / 2)
}

/** Pesos (suman 1) con los que cada fondo pone el mismo riesgo: descenso por coordenadas de ½wᵀΣw − Σ ln w. */
function riesgoIgualado(cov: number[][]): number[] {
  const w = cov.map((f, i) => 1 / Math.sqrt(f[i]))
  for (let vuelta = 0; vuelta < 500; vuelta++)
    for (let i = 0; i < w.length; i++) {
      const c = cov[i].reduce((s, x, j) => (j === i ? s : s + x * w[j]), 0)
      w[i] = (-c + Math.sqrt(c * c + 4 * cov[i][i])) / (2 * cov[i][i])
    }
  const t = suma(w)
  return w.map((x) => x / t)
}

/** Redondea a pasos de 0,5 por restos mayores sin cambiar la suma ni pasar del tope; lo que no llega a un paso, al mayor. */
function redondear(w: number[], total: number, tope: number): number[] {
  const n = w.map((x) => Math.floor(x / PASO + 1e-6))
  const justo = Math.floor(tope / PASO + 1e-6)
  const limite = justo * w.length * PASO >= total ? justo : justo + 1 // solo pasa del tope si no cabe de otra forma
  let faltan = Math.floor(total / PASO + 1e-6) - suma(n)
  const orden = w.map((x, i) => [x / PASO - n[i], i]).sort((a, b) => b[0] - a[0])
  while (faltan > 0) for (const [, i] of orden) if (faltan > 0 && n[i] < limite) { n[i]++; faltan-- }
  const out = n.map((x) => x * PASO)
  const resto = total - suma(out)
  const caben = out.filter((x) => x + resto <= tope + 1e-6)
  out[out.indexOf(Math.max(...(caben.length ? caben : out)))] += resto
  return out.map((x) => Math.round(x * 1e6) / 1e6)
}

/** `pesos`: los de partida (dan el peso de cada grupo si `mantener`); `grupos`: tipo de activo de cada fondo; `tope`: % máximo por fondo. */
export function proponer(cov: number[][], pesos: number[], grupos: string[], metodo: Metodo, tope: number, mantener: boolean): Propuesta {
  const total = suma(pesos)
  const s = cov.map((f, i) => f.map((x, j) => (i === j ? Math.max(x, 1e-10) : x))) // un fondo plano no divide entre cero
  const claves = mantener ? grupos : grupos.map(() => '')
  const partes = [...new Set(claves)].map((g) => {
    const is = claves.flatMap((x, i) => (x === g ? [i] : []))
    const peso = Math.round((suma(is.map((i) => pesos[i])) / total) * 1e8) / 1e6
    return { is, peso, tope: Math.max(tope, peso / is.length) }
  })
  let w = pesos.map((p) => (p / total) * 100)
  const poner = (de: (is: number[], peso: number) => number[]) => {
    const nuevo = [...w]
    for (const { is, peso, tope: t } of partes) proyectar(de(is, peso), peso, t).forEach((x, k) => { nuevo[is[k]] = x })
    w = nuevo
  }
  if (metodo === 'riesgo') poner((is, peso) => riesgoIgualado(is.map((i) => is.map((j) => s[i][j]))).map((x) => x * peso))
  else {
    // mínimo de wᵀΣw pasando peso entre cada pareja del mismo grupo, siempre lo justo; converge al óptimo por ser convexo
    poner((is) => is.map((i) => w[i]))
    for (let vuelta = 0, mayor = 1; vuelta < 1000 && mayor > 1e-6; vuelta++) {
      mayor = 0
      for (const { is, tope: t } of partes) for (const i of is) for (const j of is) {
        const curva = s[i][i] + s[j][j] - 2 * s[i][j]
        if (j <= i || curva < 1e-14) continue
        const g = w.reduce((x, wk, k) => x + wk * (s[i][k] - s[j][k]), 0)
        const d = Math.max(-w[i], w[j] - t, Math.min(t - w[i], w[j], -g / curva))
        w[i] += d; w[j] -= d
        mayor = Math.max(mayor, Math.abs(d))
      }
    }
  }
  const out = [...w]
  for (const { is, peso, tope: t } of partes) redondear(is.map((i) => w[i]), peso, t).forEach((x, k) => { out[is[k]] = x })
  return { pesos: out, topado: partes.some((p) => p.tope > tope + 1e-9) }
}

/** Qué ha hecho el cálculo, en palabras. `grupos` y `pesos`, los de `proponer`: con un solo fondo por tipo no hay nada que repartir. */
export function explicar(pesos: number[], grupos: string[], metodo: Metodo, tope: number, mantener: boolean, topado: boolean): string {
  const max = `${String(tope).replace('.', ',')} %`
  const conOtros = (i: number) => (mantener ? grupos.filter((g) => g === grupos[i]).length : grupos.length) > 1
  if (!pesos.some((_, i) => conOtros(i))) {
    return pesos.length === 1 ? 'Solo hay un fondo: no hay nada que repartir.'
      : 'No hay nada que repartir: cada fondo es el único de su tipo de activo. Para mover peso entre tipos, desmarca «Mantener el peso de cada tipo».'
  }
  const enTope = metodo === 'riesgo' && pesos.some((p, i) => conOtros(i) && p >= tope - 1e-6)
  return [
    metodo === 'volatilidad' ? `Es la mezcla que menos se ha movido${mantener ? ' sin cambiar lo que pesa cada tipo de activo' : ''}.`
      : enTope ? `El máximo del ${max} impide igualar del todo el riesgo.`
        : mantener ? 'Los fondos de un mismo tipo de activo ponen un riesgo parecido; entre tipos distintos no se iguala, porque cada tipo mantiene su peso.'
          : 'Todos los fondos ponen un riesgo parecido.',
    topado && (mantener ? `Algún tipo de activo pesa demasiado para cumplir el ${max} con los fondos que tiene: se ha pasado lo justo.`
      : `Con tan pocos fondos no se puede cumplir el ${max}: se ha pasado lo justo.`),
  ].filter(Boolean).join(' ')
}
