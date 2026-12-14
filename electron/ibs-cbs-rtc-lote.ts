import fs from 'fs'
import path from 'path'
import ExcelJS from 'exceljs'
import {
  analisarXmlIbsCbs,
  montarBaseUnificada,
  montarOperacaoRtc,
  type NotaIbsCbsXml,
  type OperacaoRtc,
} from './ibs-cbs-rtc-analise'
import {
  compararNotaComOficial,
  type BaseOficialItem,
  type DivergenciaRtc,
  type RespostaObservabilidade,
} from './ibs-cbs-rtc-comparar'
import {
  CalculadoraIndisponivel,
  CalculadoraRespostaHttp,
  postBaseCalculoUnificada,
  postObservabilidadeRegimeGeral,
  urlCalculadoraRtc,
  verificarCalculadoraRtc,
  type FetchRtc,
} from './ibs-cbs-rtc-cliente'
import { listarXmlsValidacaoIbsCbs } from './relatorio-validacao-ibs-cbs'

export interface ItemRelatorioOficial {
  numero: number
  cstXml: string
  cClassTribXml: string
  divergencias: DivergenciaRtc[]
  avisos: string[]
}

export interface NotaRelatorioOficial {
  arquivo: string
  disponivel: boolean
  comparado: boolean
  chave: string
  modelo: string
  itens: ItemRelatorioOficial[]
  totais: DivergenciaRtc[]
  erros: string[]
  avisos: string[]
}

export interface ResultadoLoteOficial {
  disponivel: boolean
  comparado: boolean
  url: string
  mensagem?: string
  arquivoXlsx?: string
  notas: NotaRelatorioOficial[]
  resumo: {
    notas: number
    itens: number
    divergencias: number
    notasComDivergencia: number
  }
}

export interface OpcoesRtc {
  fetchImpl?: FetchRtc
  env?: NodeJS.ProcessEnv
}

function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.trim().replace(',', '.'))
    return Number.isFinite(n) ? n : null
  }
  return null
}

function comoObservabilidade(data: unknown): RespostaObservabilidade {
  if (!data || typeof data !== 'object') return {}
  return data as RespostaObservabilidade
}

function resumoDe(notas: NotaRelatorioOficial[]): ResultadoLoteOficial['resumo'] {
  let itens = 0
  let divergencias = 0
  let notasComDivergencia = 0
  for (const nota of notas) {
    itens += nota.itens.length
    const daNota =
      nota.totais.length + nota.itens.reduce((acc, item) => acc + item.divergencias.length, 0)
    divergencias += daNota
    if (daNota > 0) notasComDivergencia += 1
  }
  return { notas: notas.length, itens, divergencias, notasComDivergencia }
}

function notaVazia(arquivo: string, parcial: Partial<NotaRelatorioOficial>): NotaRelatorioOficial {
  return {
    arquivo,
    disponivel: true,
    comparado: false,
    chave: '',
    modelo: '',
    itens: [],
    totais: [],
    erros: [],
    avisos: [],
    ...parcial,
  }
}

async function basesDaNota(
  nota: NotaIbsCbsXml,
  fetchImpl: FetchRtc,
  env: NodeJS.ProcessEnv
): Promise<{ bases: Map<number, BaseOficialItem>; erros: string[] }> {
  const bases = new Map<number, BaseOficialItem>()
  const erros: string[] = []
  for (const item of nota.itens) {
    if (!item.grupoPresente) continue
    const temComponente = Object.values(item.componentes).some((v) => v != null)
    if (!temComponente) continue
    try {
      const data = await postBaseCalculoUnificada(montarBaseUnificada(nota, item), fetchImpl, env)
      const o = (data ?? {}) as { baseRG?: unknown; avisos?: unknown }
      const avisos = Array.isArray(o.avisos) ? o.avisos.map((a) => String(a)) : []
      if (num(o.baseRG) == null) {
        erros.push(`Item ${item.numero}: a calculadora não devolveu baseRG.`)
      }
      bases.set(item.numero, { baseRG: num(o.baseRG), avisos })
    } catch (err) {
      if (err instanceof CalculadoraIndisponivel) throw err
      const msg = err instanceof Error ? err.message : String(err)
      const texto = `Base unificada do item ${item.numero}: ${msg}`
      erros.push(texto)
      bases.set(item.numero, { baseRG: null, avisos: [texto] })
    }
  }
  return { bases, erros }
}

function itensForaDaCalculadora(nota: NotaIbsCbsXml): string[] {
  return nota.itens
    .filter((item) => item.grupoPresente && !(item.cst && item.cClassTrib))
    .map(
      (item) =>
        `Item ${item.numero}: sem CST ou cClassTrib completos. Este item não foi enviado à calculadora oficial.`
    )
}

function itemRecusado(estado: string | undefined): boolean {
  return estado === 'INCONSISTENCIA_ENTRADA' || estado === 'FALHA_TECNICA' || estado === 'NAO_IMPLEMENTADO'
}

function coberturaDaResposta(operacao: OperacaoRtc, resposta: RespostaObservabilidade): string[] {
  const erros: string[] = []
  if (!Array.isArray(resposta.objetos)) {
    return ['A calculadora oficial não devolveu a lista de itens. A conferência não foi concluída.']
  }
  const objetos = operacao.itens.map((item) => {
    const numero = Number(item.numero)
    return { numero, objeto: resposta.objetos?.find((o) => Number(o.nObj) === numero) }
  })
  for (const { numero, objeto } of objetos) {
    if (!objeto) erros.push(`Item ${numero}: a calculadora não devolveu o objeto deste item.`)
  }
  const todosRecusados = objetos.length > 0 && objetos.every(({ objeto }) => itemRecusado(objeto?.estadoItem))
  if (!resposta.total?.tribCalc?.IBSCBSTot && !todosRecusados) {
    erros.push('A calculadora oficial não devolveu os totais IBSCBSTot.')
  }
  return erros
}

export async function validarXmlIbsCbsOficial(
  xml: string,
  arquivo: string,
  opcoes: OpcoesRtc = {}
): Promise<NotaRelatorioOficial> {
  const fetchImpl = opcoes.fetchImpl ?? fetch
  const env = opcoes.env ?? process.env
  const nota = analisarXmlIbsCbs(xml)
  if (nota.modelo !== '55' && nota.modelo !== '65') {
    return notaVazia(arquivo, {
      chave: nota.chave,
      modelo: nota.modelo,
      erros: ['XML ignorado: a validação oficial aceita só os modelos 55 (NF-e) e 65 (NFC-e).'],
      avisos: nota.avisos,
    })
  }
  if (nota.itens.length === 0) {
    return notaVazia(arquivo, {
      chave: nota.chave,
      modelo: nota.modelo,
      erros: ['XML sem itens de produto.'],
      avisos: nota.avisos,
    })
  }

  const fora = itensForaDaCalculadora(nota)
  const operacao = montarOperacaoRtc(nota)
  if (operacao.itens.length === 0) {
    return notaVazia(arquivo, {
      chave: nota.chave,
      modelo: nota.modelo,
      itens: nota.itens.map((item) => ({
        numero: item.numero,
        cstXml: item.cst,
        cClassTribXml: item.cClassTrib,
        divergencias: [],
        avisos: fora.filter((e) => e.startsWith(`Item ${item.numero}:`)),
      })),
      erros: fora.length
        ? fora
        : ['Nenhum item com CST e cClassTrib para enviar à calculadora oficial.'],
      avisos: nota.avisos,
    })
  }

  const { bases, erros: errosBase } = await basesDaNota(nota, fetchImpl, env)
  let resposta: RespostaObservabilidade
  try {
    resposta = comoObservabilidade(await postObservabilidadeRegimeGeral(operacao, fetchImpl, env))
  } catch (err) {
    if (err instanceof CalculadoraIndisponivel) throw err
    const msg = err instanceof CalculadoraRespostaHttp ? err.message : err instanceof Error ? err.message : String(err)
    return notaVazia(arquivo, {
      disponivel: true,
      comparado: false,
      chave: nota.chave,
      modelo: nota.modelo,
      erros: [...fora, ...errosBase, msg],
      avisos: nota.avisos,
    })
  }

  const errosCobertura = coberturaDaResposta(operacao, resposta)
  const comparado = compararNotaComOficial(nota, resposta, bases)
  const erros = [...fora, ...errosBase, ...errosCobertura]
  const recusouItem = comparado.itens.some((item) => item.divergencias.some((d) => d.codigo === 'entrada'))
  const simulouAliquota = comparado.itens.some((item) => item.simulado)
  return {
    arquivo,
    disponivel: true,
    comparado: erros.length === 0 && !recusouItem && !simulouAliquota,
    chave: nota.chave,
    modelo: nota.modelo,
    itens: nota.itens.map((item, i) => ({
      numero: item.numero,
      cstXml: item.cst,
      cClassTribXml: item.cClassTrib,
      divergencias: comparado.itens[i]?.divergencias ?? [],
      avisos: [...(comparado.itens[i]?.avisos ?? []), ...fora.filter((e) => e.startsWith(`Item ${item.numero}:`))],
    })),
    totais: comparado.totais,
    erros,
    avisos: nota.avisos,
  }
}

async function gravarXlsx(destino: string, notas: NotaRelatorioOficial[]): Promise<void> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'eFis'
  const sh = wb.addWorksheet('Divergências')
  sh.addRow(['Arquivo', 'Chave', 'Modelo', 'Item', 'Campo', 'No XML', 'Cálculo oficial', 'Detalhe'])
  sh.getRow(1).font = { bold: true }
  let linhas = 0
  for (const nota of notas) {
    for (const item of nota.itens) {
      for (const d of item.divergencias) {
        sh.addRow([nota.arquivo, nota.chave, nota.modelo, item.numero, d.campo, d.xml, d.oficial, d.detalhe])
        linhas += 1
      }
    }
    for (const d of nota.totais) {
      sh.addRow([nota.arquivo, nota.chave, nota.modelo, 'IBSCBSTot', d.campo, d.xml, d.oficial, d.detalhe])
      linhas += 1
    }
    for (const erro of nota.erros) {
      sh.addRow([nota.arquivo, nota.chave, nota.modelo, '', 'erro', '', '', erro])
      linhas += 1
    }
    for (const aviso of nota.avisos) {
      sh.addRow([nota.arquivo, nota.chave, nota.modelo, '', 'aviso', '', '', aviso])
      linhas += 1
    }
    for (const item of nota.itens) {
      for (const aviso of item.avisos) {
        sh.addRow([nota.arquivo, nota.chave, nota.modelo, item.numero, 'aviso', '', '', aviso])
        linhas += 1
      }
    }
  }
  if (linhas === 0) {
    sh.addRow(['', '', '', '', '', '', '', 'Nenhuma divergência em relação ao cálculo oficial.'])
  }
  sh.columns.forEach((col) => {
    col.width = 22
  })
  const buf = await wb.xlsx.writeBuffer()
  fs.writeFileSync(destino, Buffer.from(buf))
}

export async function validarPastaIbsCbsOficial(
  pasta: string,
  opcoes: OpcoesRtc = {}
): Promise<ResultadoLoteOficial> {
  const fetchImpl = opcoes.fetchImpl ?? fetch
  const env = opcoes.env ?? process.env
  let url = ''
  try {
    url = urlCalculadoraRtc(env)
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : String(err)
    return {
      disponivel: false,
      comparado: false,
      url,
      mensagem,
      notas: [],
      resumo: { notas: 0, itens: 0, divergencias: 0, notasComDivergencia: 0 },
    }
  }

  const status = await verificarCalculadoraRtc(fetchImpl, env)
  if (!status.disponivel) {
    return {
      disponivel: false,
      comparado: false,
      url: status.url,
      mensagem: status.mensagem,
      notas: [],
      resumo: { notas: 0, itens: 0, divergencias: 0, notasComDivergencia: 0 },
    }
  }

  const lista = listarXmlsValidacaoIbsCbs(pasta)
  if (!lista.ok) {
    return {
      disponivel: true,
      comparado: false,
      url: status.url,
      mensagem: lista.xMotivo,
      notas: [],
      resumo: { notas: 0, itens: 0, divergencias: 0, notasComDivergencia: 0 },
    }
  }

  const notas: NotaRelatorioOficial[] = []
  for (const relativo of lista.arquivos) {
    const caminho = path.join(pasta, relativo)
    let xml = ''
    try {
      xml = fs.readFileSync(caminho, 'utf8')
    } catch (err) {
      notas.push(
        notaVazia(relativo, {
          erros: [`Não foi possível ler o XML: ${err instanceof Error ? err.message : String(err)}`],
        })
      )
      continue
    }
    try {
      notas.push(await validarXmlIbsCbsOficial(xml, relativo, { fetchImpl, env }))
    } catch (err) {
      if (err instanceof CalculadoraIndisponivel) {
        return {
          disponivel: false,
          comparado: false,
          url: status.url,
          mensagem: err.message,
          notas,
          resumo: resumoDe(notas),
        }
      }
      notas.push(
        notaVazia(relativo, {
          erros: [err instanceof Error ? err.message : String(err)],
        })
      )
    }
  }

  const resumo = resumoDe(notas)
  let arquivoXlsx: string | undefined
  let mensagem: string | undefined
  try {
    const destino = path.join(pasta, 'validacao_ibs_cbs_oficial.xlsx')
    await gravarXlsx(destino, notas)
    arquivoXlsx = destino
  } catch (err) {
    mensagem = `Relatório em tela pronto, mas o XLSX não foi gravado: ${err instanceof Error ? err.message : String(err)}`
  }

  const incompletas = notas.filter((n) => !n.comparado).length
  if (notas.length === 0) {
    mensagem = mensagem ?? 'Nenhum XML de NF-e (55) ou NFC-e (65) encontrado na pasta.'
  } else if (incompletas > 0) {
    mensagem =
      mensagem ??
      `${incompletas} nota(s) não tiveram a conferência oficial completa. O detalhe está em cada nota.`
  }

  return {
    disponivel: true,
    comparado: notas.length > 0 && incompletas === 0,
    url: status.url,
    mensagem,
    arquivoXlsx,
    notas,
    resumo,
  }
}
