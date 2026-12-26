/** Portique plan par la méthode de rigidité directe. Unités : m, kN, kN·m. */
export interface FrameInput {
  nodes: number[][]; bars: number[][]; supports: { node: number; type: string }[]
  loads: { node: number; fx: number; fy: number; m: number }[]; udl: { bar: number; q: number }[]; EA: number; EI: number
}
export interface Member { a: number; b: number; L: number; wx: number; wy: number; N0: number; N1: number; V0: number; V1: number; M0: number; M1: number; Mmax: number }
export interface FrameData { nodes: number[][]; displacements: number[][]; reactions: { node: number; rx: number; ry: number; m: number }[]; members: Member[]; residual: [number, number] }

const zeros = (n: number) => new Array<number>(n).fill(0)

function gauss(A: number[][], b: number[]) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]), scale = Math.max(1, ...A.map((r, i) => Math.abs(r[i])))
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < scale * 1e-11) throw new Error('Structure instable (mécanisme) : ajoutez des appuis ou vérifiez les barres.')
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  const x = zeros(n)
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((s, v, k) => s + v * x[i + 1 + k], 0)) / M[i][i]
  return x
}

export function solveFrame({ nodes, bars, supports, loads, udl, EA, EI }: FrameInput): FrameData {
  if (nodes.length < 2 || nodes.length > 60 || !bars.length) throw new Error('Il faut de 2 à 60 nœuds et au moins une barre.')
  const exists = (i: number, what: string) => { if (!Number.isInteger(i) || i < 0 || i >= nodes.length) throw new Error(`${what} : le nœud ${i + 1} n’existe pas.`) }
  const size = 3 * nodes.length
  const K = Array.from({ length: size }, () => zeros(size)), F = zeros(size)
  const elements = bars.map(([a, b], index) => {
    exists(a, 'Barres'); exists(b, 'Barres')
    const dx = nodes[b][0] - nodes[a][0], dy = nodes[b][1] - nodes[a][1], L = Math.hypot(dx, dy)
    if (!(L > 1e-9)) throw new Error(`La barre ${index + 1} a une longueur nulle.`)
    const c = dx / L, s = dy / L
    const a1 = EA / L, b1 = (12 * EI) / L ** 3, b2 = (6 * EI) / L ** 2, b3 = (4 * EI) / L, b4 = (2 * EI) / L
    const k = [[a1, 0, 0, -a1, 0, 0], [0, b1, b2, 0, -b1, b2], [0, b2, b3, 0, -b2, b4], [-a1, 0, 0, a1, 0, 0], [0, -b1, -b2, 0, b1, -b2], [0, b2, b4, 0, -b2, b3]]
    const T = Array.from({ length: 6 }, () => zeros(6))
    for (const o of [0, 3]) { T[o][o] = c; T[o][o + 1] = s; T[o + 1][o] = -s; T[o + 1][o + 1] = c; T[o + 2][o + 2] = 1 }
    const q = udl.filter((u) => u.bar === index).reduce((t, u) => t + u.q, 0)
    const wx = -q * s, wy = -q * c // charge verticale vers le bas, projetée sur la barre
    const feq = [(wx * L) / 2, (wy * L) / 2, (wy * L * L) / 12, (wx * L) / 2, (wy * L) / 2, (-wy * L * L) / 12]
    const dofs = [3 * a, 3 * a + 1, 3 * a + 2, 3 * b, 3 * b + 1, 3 * b + 2]
    for (let i = 0; i < 6; i++) {
      for (let m = 0; m < 6; m++) K[dofs[i]][dofs[m]] += T.reduce((sum, row, p) => sum + row[i] * k[p].reduce((u, v, r) => u + v * T[r][m], 0), 0)
      F[dofs[i]] += T.reduce((sum, row, p) => sum + row[i] * feq[p], 0)
    }
    return { a, b, L, c, s, k, T, feq, dofs, wx, wy, q }
  })
  if (udl.some((u) => !elements[u.bar])) throw new Error('Charges réparties : numéro de barre inexistant.')
  for (const l of loads) { exists(l.node, 'Forces'); F[3 * l.node] += l.fx; F[3 * l.node + 1] += l.fy; F[3 * l.node + 2] += l.m }
  const fixed = new Set<number>()
  for (const { node, type } of supports) {
    exists(node, 'Appuis')
    const held = type === 'E' ? [0, 1, 2] : type === 'A' ? [0, 1] : type === 'R' ? [1] : null
    if (!held) throw new Error(`Appui « ${type} » inconnu : E, A ou R.`)
    held.forEach((d) => fixed.add(3 * node + d))
  }
  const free = [...Array(size).keys()].filter((i) => !fixed.has(i))
  const u = zeros(size)
  if (free.length) gauss(free.map((i) => free.map((j) => K[i][j])), free.map((i) => F[i])).forEach((x, n) => { u[free[n]] = x })
  const R = K.map((row, i) => (fixed.has(i) ? row.reduce((s, v, j) => s + v * u[j], 0) - F[i] : 0))
  const members: Member[] = elements.map(({ a, b, L, k, T, feq, dofs, wx, wy }) => {
    const local = T.map((row) => row.reduce((s, v, j) => s + v * u[dofs[j]], 0))
    const f = k.map((row, i) => row.reduce((s, v, j) => s + v * local[j], 0) - feq[i])
    const M = (x: number) => -f[2] + f[1] * x + (wy * x * x) / 2
    const candidates = [0, L, ...(wy && -f[1] / wy > 0 && -f[1] / wy < L ? [-f[1] / wy] : [])].map(M)
    const Mmax = candidates.reduce((best, m) => (Math.abs(m) > Math.abs(best) ? m : best), 0)
    return { a, b, L, wx, wy, N0: -f[0], N1: f[3], V0: f[1], V1: f[1] + wy * L, M0: -f[2], M1: f[5], Mmax }
  })
  const reactions = [...new Set(supports.map((s) => s.node))].map((node) => ({ node, rx: R[3 * node], ry: R[3 * node + 1], m: R[3 * node + 2] }))
  const residual: [number, number] = [
    loads.reduce((s, l) => s + l.fx, 0) + reactions.reduce((s, r) => s + r.rx, 0),
    loads.reduce((s, l) => s + l.fy, 0) - elements.reduce((s, e) => s + e.q * e.L, 0) + reactions.reduce((s, r) => s + r.ry, 0),
  ]
  return { nodes, displacements: nodes.map((_, i) => u.slice(3 * i, 3 * i + 3)), reactions, members, residual }
}
