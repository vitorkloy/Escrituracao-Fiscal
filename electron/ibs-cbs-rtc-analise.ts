import { XMLParser } from 'fast-xml-parser'
import { extrairLinhasRelatorioNotas } from './relatorio-notas-fsist'

/** Capitais (código IBGE) usadas só quando o XML não traz cMun. */
const UF_IBGE: Record<string, { sigla: string; capital: number }> = {
  '11': { sigla: 'RO', capital: 1100205 },
  '12': { sigla: 'AC', capital: 1200401 },
  '13': { sigla: 'AM', capital: 1302603 },
  '14': { sigla: 'RR', capital: 1400100 },
  '15': { sigla: 'PA', capital: 1501402 },
  '16': { sigla: 'AP', capital: 1600303 },
  '17': { sigla: 'TO', capital: 1721000 },
  '21': { sigla: 'MA', capital: 2111300 },
  '22': { sigla: 'PI', capital: 2211001 },
  '23': { sigla: 'CE', capital: 2304400 },
  '24': { sigla: 'RN', capital: 2408102 },
  '25': { sigla: 'PB', capital: 2507507 },
  '26': { sigla: 'PE', capital: 2611606 },
  '27': { sigla: 'AL', capital: 2704302 },
  '28': { sigla: 'SE', capital: 2800308 },
  '29': { sigla: 'BA', capital: 2927408 },
  '31': { sigla: 'MG', capital: 3106200 },
  '32': { sigla: 'ES', capital: 3205309 },
  '33': { sigla: 'RJ', capital: 3304557 },
  '35': { sigla: 'SP', capital: 3550308 },
  '41': { sigla: 'PR', capital: 4106902 },
  '42': { sigla: 'SC', capital: 4205407 },
  '43': { sigla: 'RS', capital: 4314902 },
  '50': { sigla: 'MS', capital: 5002704 },
  '51': { sigla: 'MT', capital: 5103403 },
  '52': { sigla: 'GO', capital: 5208707 },
  '53': { sigla: 'DF', capital: 5300108 },
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
})

export interface TotaisIbsCbsNota {
  vBc: number | null
  vIbsUf: number | null
  vIbsMun: number | null
  vIbs: number | null
  vCbs: number | null
}

export interface ComponentesBaseXml {
  vProd: number | null
  vFrete: number | null
  vSeg: number | null
  vOutro: number | null
  vII: number | null
  vIS: number | null
  vDesc: number | null
  vPIS: number | null
  vCOFINS: number | null
  vICMS: number | null
  vICMSUFDest: number | null
  vFCP: number | null
  vFCPUFDest: number | null
  vICMSMono: number | null
  vISSQN: number | null
}

export interface ItemIbsCbsXml {
  numero: number
  ncm: string
  cst: string
  cClassTrib: string
  vBc: number | null
  quantidade: number | null
  unidade: string
  pIbsUf: number | null
  pIbsMun: number | null
  pCbs: number | null
  pRedUf: number | null
  pRedMun: number | null
  pRedCbs: number | null
  pEfetUf: number | null
  pEfetMun: number | null
  pEfetCbs: number | null
  vIbsUf: number | null
  vIbsMun: number | null
  vIbs: number | null
  vCbs: number | null
  componentes: ComponentesBaseXml
  grupoPresente: boolean
}

export interface NotaIbsCbsXml {
  modelo: string
  chave: string
  dhEmi: string
  ano: number
  uf: string
  cUf: string
  municipio: number
  municipioOrigem: 'xml' | 'capital-uf'
  itens: ItemIbsCbsXml[]
  totais: TotaisIbsCbsNota
  avisos: string[]
}

export interface OperacaoRtc {
  id: string
  versao: string
  dhFatoGerador: string
  municipio: number
  uf: string
  tpDoc: number
  itens: Array<Record<string, unknown>>
}

function tag(xml: string, nome: string): string {
  const re = new RegExp(`<(?:[\\w.-]+:)?${nome}>([^<]*)</(?:[\\w.-]+:)?${nome}>`, 'i')
  return xml.match(re)?.[1]?.trim() ?? ''
}

function texto(v: unknown): string {
  if (v == null) return ''
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v).trim()
  if (typeof v === 'object' && v && '#text' in (v as object)) return texto((v as { '#text': unknown })['#text'])
  return ''
}

function numDe(v: unknown): number | null {
  const s = texto(v)
  if (!s) return null
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s)
  return Number.isFinite(n) ? n : null
}

function acharObjeto(data: unknown, chave: string, max = 12): unknown {
  if (data == null || max < 0 || typeof data !== 'object') return null
  if (Array.isArray(data)) {
    for (const el of data) {
      const r = acharObjeto(el, chave, max - 1)
      if (r) return r
    }
    return null
  }
  const o = data as Record<string, unknown>
  if (chave in o && o[chave] && typeof o[chave] === 'object') return o[chave]
  for (const [k, v] of Object.entries(o)) {
    if (k.startsWith('@_')) continue
    const r = acharObjeto(v, chave, max - 1)
    if (r) return r
  }
  return null
}

export function extrairTotaisIbscbs(xml: string): TotaisIbsCbsNota {
  const vazio: TotaisIbsCbsNota = { vBc: null, vIbsUf: null, vIbsMun: null, vIbs: null, vCbs: null }
  let parsed: unknown
  try {
    parsed = xmlParser.parse(xml)
  } catch {
    return vazio
  }
  const tot = acharObjeto(parsed, 'IBSCBSTot') as Record<string, unknown> | null
  if (!tot) return vazio
  const gIbs = (tot.gIBS ?? null) as Record<string, unknown> | null
  const gUf = (gIbs?.gIBSUF ?? null) as Record<string, unknown> | null
  const gMun = (gIbs?.gIBSMun ?? null) as Record<string, unknown> | null
  const gCbs = (tot.gCBS ?? null) as Record<string, unknown> | null
  return {
    vBc: numDe(tot.vBCIBSCBS) ?? numDe(tot.vBC),
    vIbsUf: numDe(gUf?.vIBSUF),
    vIbsMun: numDe(gMun?.vIBSMun),
    vIbs: numDe(gIbs?.vIBS),
    vCbs: numDe(gCbs?.vCBS),
  }
}

const CAMPOS_BASE_EXTRA = ['vII', 'vIS', 'vICMSUFDest', 'vFCP', 'vFCPUFDest', 'vICMSMono', 'vISSQN'] as const

function valorTag(data: unknown, nome: string, max = 8): number | null {
  if (data == null || max < 0 || typeof data !== 'object') return null
  if (Array.isArray(data)) {
    for (const el of data) {
      const n = valorTag(el, nome, max - 1)
      if (n != null) return n
    }
    return null
  }
  const o = data as Record<string, unknown>
  if (nome in o) {
    const n = numDe(o[nome])
    if (n != null) return n
  }
  for (const [k, v] of Object.entries(o)) {
    if (k.startsWith('@_') || !v || typeof v !== 'object') continue
    const n = valorTag(v, nome, max - 1)
    if (n != null) return n
  }
  return null
}

/** Componentes da base oficial que não vêm na linha do relatório (II, IS, FCP, DIFAL, monofásico, ISSQN). */
function componentesExtrasPorItem(xml: string): Array<Partial<ComponentesBaseXml>> {
  let parsed: unknown
  try {
    parsed = xmlParser.parse(xml)
  } catch {
    return []
  }
  const inf = acharObjeto(parsed, 'infNFe') as Record<string, unknown> | null
  if (!inf?.det) return []
  const dets = Array.isArray(inf.det) ? inf.det : [inf.det]
  return dets.map((det) => {
    const extra: Partial<ComponentesBaseXml> = {}
    for (const nome of CAMPOS_BASE_EXTRA) {
      const n = valorTag(det, nome)
      if (n != null) extra[nome] = n
    }
    return extra
  })
}

function digitos(valor: string, tamanho: number): string {
  const d = valor.replace(/\D/g, '')
  if (!d) return ''
  return d.padStart(tamanho, '0').slice(-tamanho)
}

/** Lê CST, cClassTrib, base, alíquotas, valores e IBSCBSTot de um XML 55/65. */
export function analisarXmlIbsCbs(xml: string): NotaIbsCbsXml {
  const avisos: string[] = []
  const extraido = extrairLinhasRelatorioNotas(xml)
  const modelo = extraido.linhas[0]?.modelo || tag(xml, 'mod')
  const chave = extraido.linhas[0]?.chave || ''
  const dhEmi = tag(xml, 'dhEmi')
  const anoMatch = dhEmi.match(/^(\d{4})/)
  const ano = anoMatch ? Number(anoMatch[1]) : new Date().getFullYear()
  const cUf = tag(xml, 'cUF')
  const ufInfo = UF_IBGE[cUf]
  const cMun = tag(xml, 'cMun')
  let municipio = Number(cMun)
  let municipioOrigem: 'xml' | 'capital-uf' = 'xml'
  if (!/^\d{7}$/.test(cMun)) {
    municipio = ufInfo?.capital ?? 3550308
    municipioOrigem = 'capital-uf'
    avisos.push(
      `XML sem cMun. A calculadora recebeu o município ${municipio} (${ufInfo?.sigla ?? 'SP'}, capital) só para localizar a alíquota.`
    )
  }
  const unidades = [...xml.matchAll(/<(?:[\w.-]+:)?uCom>([^<]*)</gi)].map((m) => m[1].trim())
  const extras = componentesExtrasPorItem(xml)

  const itens: ItemIbsCbsXml[] = extraido.linhas.map((l, i) => {
    const cst = digitos(l.ibsCbsCst, 3)
    const cClassTrib = digitos(l.ibsCbsClassTrib, 6)
    const grupoPresente = Boolean(cst || cClassTrib || l.ibsCbsVBc != null)
    return {
      numero: Number(l.item) || i + 1,
      ncm: (l.ncm || '').replace(/\D/g, ''),
      cst,
      cClassTrib,
      vBc: l.ibsCbsVBc,
      quantidade: l.qtd,
      unidade: unidades[i] || '',
      pIbsUf: l.ibsAliqUf,
      pIbsMun: l.ibsAliqMun,
      pCbs: l.cbsAliq,
      pRedUf: l.ibsUfPctRed,
      pRedMun: l.ibsMunPctRed,
      pRedCbs: l.cbsPctRed,
      pEfetUf: l.ibsUfAliqEfet,
      pEfetMun: l.ibsMunAliqEfet,
      pEfetCbs: l.cbsAliqEfet,
      vIbsUf: l.ibsValorUf,
      vIbsMun: l.ibsValorMun,
      vIbs: l.ibsValorTotal,
      vCbs: l.cbsValor,
      componentes: {
        vProd: l.vProd,
        vFrete: l.vFrete,
        vSeg: l.vSeg,
        vOutro: l.vOutro,
        vII: extras[i]?.vII ?? null,
        vIS: extras[i]?.vIS ?? null,
        vDesc: l.vDesc,
        vPIS: l.pisValor,
        vCOFINS: l.cofinsValor,
        vICMS: l.icmsValor,
        vICMSUFDest: extras[i]?.vICMSUFDest ?? null,
        vFCP: extras[i]?.vFCP ?? null,
        vFCPUFDest: extras[i]?.vFCPUFDest ?? null,
        vICMSMono: extras[i]?.vICMSMono ?? null,
        vISSQN: extras[i]?.vISSQN ?? null,
      },
      grupoPresente,
    }
  })

  return {
    modelo,
    chave,
    dhEmi,
    ano,
    uf: ufInfo?.sigla || extraido.linhas[0]?.emitenteUf || '',
    cUf,
    municipio,
    municipioOrigem,
    itens,
    totais: extrairTotaisIbscbs(xml),
    avisos,
  }
}

function componentesPreenchidos(c: ComponentesBaseXml): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(c) as Array<[string, number | null]>) {
    if (v != null && Number.isFinite(v)) out[k] = v
  }
  return out
}

/** Monta o JSON de POST /observabilidade/regime-geral. Em ano < 2027 não envia alíquota nominal. */
export function montarOperacaoRtc(nota: NotaIbsCbsXml): OperacaoRtc {
  const itens = nota.itens
    .filter((item) => item.grupoPresente && item.cst && item.cClassTrib)
    .map((item) => {
      const corpo: Record<string, unknown> = {
        numero: item.numero,
        cst: item.cst,
        cClassTrib: item.cClassTrib,
      }
      if (item.ncm) corpo.ncm = item.ncm
      if (item.vBc != null) corpo.baseCalculo = item.vBc
      if (item.quantidade != null) corpo.quantidade = item.quantidade
      if (item.unidade) corpo.unidade = item.unidade
      if (nota.ano >= 2027) {
        corpo.aliquotasNominais = {
          cbs: item.pCbs ?? 0,
          ibsEstadual: item.pIbsUf ?? 0,
          ibsMunicipal: item.pIbsMun ?? 0,
        }
      }
      return corpo
    })

  const id = (nota.chave || `efis-${nota.modelo}-${nota.ano}`).slice(0, 64)
  const dh = nota.dhEmi || `${nota.ano}-01-01T00:00:00-03:00`
  return {
    id,
    versao: '1.0.0',
    dhFatoGerador: dh,
    municipio: nota.municipio,
    uf: nota.uf || 'SP',
    tpDoc: Number(nota.modelo) || 55,
    itens,
  }
}

/** ISSQN só entra na base oficial quando a natureza é SERVICO. Item com a tag é serviço. */
export function naturezaDaBase(item: ItemIbsCbsXml): 'BEM' | 'SERVICO' {
  return item.componentes.vISSQN != null ? 'SERVICO' : 'BEM'
}

export function montarBaseUnificada(nota: NotaIbsCbsXml, item: ItemIbsCbsXml): Record<string, unknown> {
  return {
    anoFatoGerador: nota.ano,
    tipoDocumento: Number(nota.modelo) || 55,
    natureza: naturezaDaBase(item),
    ...componentesPreenchidos(item.componentes),
  }
}
