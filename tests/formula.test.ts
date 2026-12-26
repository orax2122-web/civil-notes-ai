import { describe, expect, it } from 'vitest'
import { evaluate, type Value } from '../src/office/formula'
import { shiftFormula, toCsv, readCsv } from '../src/office/xlsx'

const data: Record<string, Value> = { A1: 2, A2: 3, A3: 'texte' }
const run = (f: string) => evaluate(f, (_, c, r) => data[String.fromCharCode(65 + c) + (r + 1)] ?? null)

describe('formules', () => {
  it('priorités Excel', () => { expect(run('A1+A2*4')).toBe(14); expect(run('-A1^2')).toBe(4); expect(run('50%*A2')).toBe(1.5) })
  it('plages et fonctions', () => { expect(run('SUM(A1:A3)')).toBe(5); expect(run('ROUND(AVERAGE(A1:A2),0)')).toBe(3); expect(run('MAX(A1:A2,10)')).toBe(10) })
  it('SI et comparaisons', () => { expect(run('IF(A1>1,"oui",1/0)')).toBe('oui'); expect(run('IF(A1>5,1/0,SUM(A1,A2))')).toBe(5) })
  it('ne devine jamais', () => {
    for (const f of ['VLOOKUP(A1,A1:A2,1)', '1/0', 'A3*2', 'SQRT(-1)', 'Total+1']) expect(() => run(f)).toThrow()
  })
  it('formules partagées', () => expect(shiftFormula('$A$1+B2&"C3"', 1, 1)).toBe('$A$1+C3&"C3"'))
  it('CSV : guillemets, virgule décimale, injection', () => {
    const s = readCsv('a;b\n"x;y";1,5\n=cmd();2\n')
    expect(s.cells.get('B2')!.num).toBe(1.5)
    expect(toCsv(s)).toContain('"x;y";1,5')
    expect(toCsv(s)).toContain("'=cmd()")
  })
})
