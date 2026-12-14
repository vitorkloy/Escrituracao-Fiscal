import { TOLERANCIA_ALIQ, TOLERANCIA_VALOR_NT, quaseIgual } from './ibs-cbs-calculadora'
import type { ItemIbsCbsXml, NotaIbsCbsXml, TotaisIbsCbsNota } from './ibs-cbs-rtc-analise'

export type CodigoDivergenciaRtc =
  | 'cst'
  | 'cclasstrib'
  | 'base'
  | 'aliquota'
  | 'reducao'
  | 'valor'
  | 'totais'
  | 'grupo_ausente'
  | 'entrada'

export interface DivergenciaRtc {
  codigo: CodigoDivergenciaRtc
  campo: string
  xml: string
  oficial: string
  detalhe: string
}

export interface ObjetoObservabilidade {
  nObj?: number
  estadoItem?: string
  erros?: Array<{ code?: string; title?: string; detail?: string; pointer?: string }>
  tribCalc?: {
    IBSCBS?: {
      CST?: string
      cClassTrib?: string
      gIBSCBS?: Record<string, unknown>
    }
  }
}

export interface RespostaObservabilidade {
  objetos?: ObjetoObservabilidade[]
  total?: {
    tribCalc?: {
      IBSCBSTot?: Record<string, unknown>
    }
  }
}

export interface BaseOficialItem {
  baseRG: number | null
  avisos: string[]
}

function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.trim().replace(/\s/g, '').replace(',', '.'))
    return Number.isFinite(n) ? n : null
  }
  return null
}

function txt(v: unknown): string {
  if (v == null) return ''
  return String(v).trim()
}

function fmt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return String(n)
}

function add(
  lista: DivergenciaRtc[],
  codigo: CodigoDivergenciaRtc,
  campo: string,
  xml: string,
  oficial: string,
  detalhe: string
) {
  lista.push({ codigo, campo, xml, oficial, detalhe })
}

function cmpNum(
  lista: DivergenciaRtc[],
  codigo: CodigoDivergenciaRtc,
  campo: string,
  xml: number | null,
  oficial: number | null,
  tol: number,
  detalhe: string
) {
  if (oficial == null) return
  if (!quaseIgual(xml, oficial, tol)) {
    add(lista, codigo, campo, fmt(xml), fmt(oficial), detalhe)
  }
}

function cmpReducao(lista: DivergenciaRtc[], campo: string, xml: number | null, oficial: number | null) {
  if (oficial == null || oficial === 0) {
    if (xml != null && Math.abs(xml) > TOLERANCIA_ALIQ) {
      add(lista, 'reducao', campo, fmt(xml), '0', 'O cálculo oficial não aplica redução neste grupo')
    }
    return
  }
  cmpNum(lista, 'reducao', campo, xml, oficial, TOLERANCIA_ALIQ, 'pRedAliq do cálculo oficial')
}

function grupoAliq(g: unknown): { p: number | null; pRed: number | null; pEfet: number | null; valor: number | null } {
  if (!g || typeof g !== 'object') return { p: null, pRed: null, pEfet: null, valor: null }
  const o = g as Record<string, unknown>
  const red = (o.gRed && typeof o.gRed === 'object' ? o.gRed : null) as Record<string, unknown> | null
  const p =
    num(o.pIBSUF) ?? num(o.pIBSMun) ?? num(o.pCBS) ?? num(o.pAliq)
  return {
    p,
    pRed: num(red?.pRedAliq) ?? num(o.pRedAliq),
    pEfet: num(red?.pAliqEfet) ?? num(o.pAliqEfet),
    valor: num(o.vIBSUF) ?? num(o.vIBSMun) ?? num(o.vCBS) ?? num(o.vIBS),
  }
}

function objetoDoItem(resposta: RespostaObservabilidade, numero: number): ObjetoObservabilidade | undefined {
  return (resposta.objetos ?? []).find((o) => Number(o.nObj) === numero)
}

export function compararItemComOficial(
  item: ItemIbsCbsXml,
  oficial: ObjetoObservabilidade | undefined,
  base: BaseOficialItem | undefined,
  ano: number
): { divergencias: DivergenciaRtc[]; avisos: string[]; simulado: boolean } {
  const divergencias: DivergenciaRtc[] = []
  const avisos = [...(base?.avisos ?? [])]

  if (!item.grupoPresente) {
    if (ano >= 2026) {
      add(
        divergencias,
        'grupo_ausente',
        'IBSCBS',
        'ausente',
        'grupo no item',
        'Emissão a partir de 2026 sem CST, cClassTrib ou base no item'
      )
    }
    return { divergencias, avisos, simulado: false }
  }

  if (item.cClassTrib && item.cst && item.cst !== item.cClassTrib.slice(0, 3)) {
    add(
      divergencias,
      'cst',
      'CST',
      item.cst,
      item.cClassTrib.slice(0, 3),
      'CST deve ser os 3 primeiros dígitos do cClassTrib enviado à calculadora'
    )
  }

  if (base?.baseRG != null) {
    cmpNum(
      divergencias,
      'base',
      'vBC',
      item.vBc,
      base.baseRG,
      TOLERANCIA_VALOR_NT,
      'Base unificada oficial (POST /base-calculo/base-calculo-unificada)'
    )
  }

  if (!oficial) {
    avisos.push(`Item ${item.numero}: a calculadora não devolveu objeto correspondente.`)
    return { divergencias, avisos, simulado: false }
  }

  const estado = txt(oficial.estadoItem)
  const simulado = estado === 'CALCULO_SIMULADO'
  if (simulado) {
    avisos.push(
      `Item ${item.numero}: cálculo simulado. As alíquotas nominais saíram do XML e não foram validadas pela calculadora.`
    )
  }
  if (estado === 'INCONSISTENCIA_ENTRADA' || estado === 'FALHA_TECNICA' || estado === 'NAO_IMPLEMENTADO') {
    const erros = (oficial.erros ?? [])
      .map((e) => [e.code, e.title, e.detail].filter(Boolean).join(' — '))
      .filter(Boolean)
    add(
      divergencias,
      'entrada',
      'item',
      item.cClassTrib || item.cst || '—',
      estado,
      erros.join(' ') || 'A calculadora oficial recusou o item'
    )
  }

  const ibs = oficial.tribCalc?.IBSCBS
  const g = (ibs?.gIBSCBS ?? null) as Record<string, unknown> | null
  if (!g) return { divergencias, avisos, simulado }

  const cstOficial = txt(ibs?.CST).replace(/\D/g, '').padStart(3, '0')
  const classOficial = txt(ibs?.cClassTrib).replace(/\D/g, '').padStart(6, '0')
  if (ibs?.CST && item.cst && item.cst !== cstOficial && item.cst === item.cClassTrib.slice(0, 3)) {
    add(divergencias, 'cst', 'CST', item.cst, cstOficial, 'CST devolvido pela calculadora oficial')
  }
  if (ibs?.cClassTrib && item.cClassTrib && item.cClassTrib !== classOficial) {
    add(
      divergencias,
      'cclasstrib',
      'cClassTrib',
      item.cClassTrib,
      classOficial,
      'cClassTrib devolvido pela calculadora oficial'
    )
  }

  const uf = grupoAliq(g.gIBSUF)
  const mun = grupoAliq(g.gIBSMun)
  const cbs = grupoAliq(g.gCBS)
  const vBcOficial = num(g.vBC)
  const vIbsOficial = num(g.vIBS)

  cmpNum(divergencias, 'base', 'vBC item', item.vBc, vBcOficial, TOLERANCIA_VALOR_NT, 'vBC do grupo gIBSCBS oficial')
  cmpNum(divergencias, 'aliquota', 'pIBSUF', item.pIbsUf, uf.p, TOLERANCIA_ALIQ, 'Alíquota IBS UF do cálculo oficial')
  cmpNum(divergencias, 'aliquota', 'pIBSMun', item.pIbsMun, mun.p, TOLERANCIA_ALIQ, 'Alíquota IBS municipal do cálculo oficial')
  cmpNum(divergencias, 'aliquota', 'pCBS', item.pCbs, cbs.p, TOLERANCIA_ALIQ, 'Alíquota CBS do cálculo oficial')
  cmpReducao(divergencias, 'pRedAliq UF', item.pRedUf, uf.pRed)
  cmpReducao(divergencias, 'pRedAliq Mun', item.pRedMun, mun.pRed)
  cmpReducao(divergencias, 'pRedAliq CBS', item.pRedCbs, cbs.pRed)
  const efetUf = item.pEfetUf ?? (uf.pRed == null || uf.pRed === 0 ? item.pIbsUf : null)
  const efetMun = item.pEfetMun ?? (mun.pRed == null || mun.pRed === 0 ? item.pIbsMun : null)
  const efetCbs = item.pEfetCbs ?? (cbs.pRed == null || cbs.pRed === 0 ? item.pCbs : null)
  if (uf.pEfet != null) {
    cmpNum(divergencias, 'aliquota', 'pAliqEfet UF', efetUf, uf.pEfet, TOLERANCIA_ALIQ, 'pAliqEfet UF oficial')
  }
  if (mun.pEfet != null) {
    cmpNum(divergencias, 'aliquota', 'pAliqEfet Mun', efetMun, mun.pEfet, TOLERANCIA_ALIQ, 'pAliqEfet municipal oficial')
  }
  if (cbs.pEfet != null) {
    cmpNum(divergencias, 'aliquota', 'pAliqEfet CBS', efetCbs, cbs.pEfet, TOLERANCIA_ALIQ, 'pAliqEfet CBS oficial')
  }
  cmpNum(divergencias, 'valor', 'vIBSUF', item.vIbsUf, uf.valor, TOLERANCIA_VALOR_NT, 'vIBSUF do cálculo oficial')
  cmpNum(divergencias, 'valor', 'vIBSMun', item.vIbsMun, mun.valor, TOLERANCIA_VALOR_NT, 'vIBSMun do cálculo oficial')
  cmpNum(divergencias, 'valor', 'vIBS', item.vIbs, vIbsOficial, TOLERANCIA_VALOR_NT, 'vIBS do cálculo oficial')
  cmpNum(divergencias, 'valor', 'vCBS', item.vCbs, cbs.valor, TOLERANCIA_VALOR_NT, 'vCBS do cálculo oficial')

  return { divergencias, avisos, simulado }
}

function totaisOficiais(resposta: RespostaObservabilidade): TotaisIbsCbsNota {
  const tot = resposta.total?.tribCalc?.IBSCBSTot
  if (!tot) return { vBc: null, vIbsUf: null, vIbsMun: null, vIbs: null, vCbs: null }
  const gIbs = (tot.gIBS && typeof tot.gIBS === 'object' ? tot.gIBS : null) as Record<string, unknown> | null
  const gUf = (gIbs?.gIBSUF && typeof gIbs.gIBSUF === 'object' ? gIbs.gIBSUF : null) as Record<string, unknown> | null
  const gMun = (gIbs?.gIBSMun && typeof gIbs.gIBSMun === 'object' ? gIbs.gIBSMun : null) as Record<string, unknown> | null
  const gCbs = (tot.gCBS && typeof tot.gCBS === 'object' ? tot.gCBS : null) as Record<string, unknown> | null
  return {
    vBc: num(tot.vBCIBSCBS),
    vIbsUf: num(gUf?.vIBSUF),
    vIbsMun: num(gMun?.vIBSMun),
    vIbs: num(gIbs?.vIBS),
    vCbs: num(gCbs?.vCBS),
  }
}

export function compararTotaisComOficial(xml: TotaisIbsCbsNota, resposta: RespostaObservabilidade): DivergenciaRtc[] {
  const oficial = totaisOficiais(resposta)
  const divergencias: DivergenciaRtc[] = []
  const campos: Array<[keyof TotaisIbsCbsNota, string]> = [
    ['vBc', 'vBCIBSCBS'],
    ['vIbsUf', 'vIBSUF'],
    ['vIbsMun', 'vIBSMun'],
    ['vIbs', 'vIBS'],
    ['vCbs', 'vCBS'],
  ]
  for (const [k, nome] of campos) {
    cmpNum(
      divergencias,
      'totais',
      nome,
      xml[k],
      oficial[k],
      0,
      'IBSCBSTot do XML comparado ao total da calculadora oficial (sem tolerância)'
    )
  }
  return divergencias
}

export function compararNotaComOficial(
  nota: NotaIbsCbsXml,
  resposta: RespostaObservabilidade,
  bases: Map<number, BaseOficialItem>
): {
  itens: Array<{ numero: number; divergencias: DivergenciaRtc[]; avisos: string[]; simulado: boolean }>
  totais: DivergenciaRtc[]
} {
  const itens = nota.itens.map((item) => {
    const { divergencias, avisos, simulado } = compararItemComOficial(
      item,
      objetoDoItem(resposta, item.numero),
      bases.get(item.numero),
      nota.ano
    )
    return { numero: item.numero, divergencias, avisos, simulado }
  })
  const recusouItem = itens.some((item) => item.divergencias.some((d) => d.codigo === 'entrada'))
  return { itens, totais: recusouItem ? [] : compararTotaisComOficial(nota.totais, resposta) }
}
