import fs from 'fs'
import path from 'path'
import { mensagemSemSegredo } from './carregar-env'

/** NT 2014.002: depois de cStat 137 ou 656, esperar 1 h antes de nova consulta do CNPJ. */
export const ESPERA_USO_INDEVIDO_MS = 60 * 60 * 1000
export const INTERVALO_PADRAO_MS = 2_000

export const MENSAGEM_NFCE_NAO_SUPORTADA =
  'NFC-e (modelo 65) não é baixada por esta fila. Só São Paulo tem caminho (SAE-NFC-e), e só com o e-CNPJ do titular, nos últimos 100 dias — use Listagem e Download XML no módulo NFC-e. Nos outros estados o XML tem de vir do sistema emissor do cliente.'

export type StatusChaveBaixa =
  | 'baixado'
  | 'ja_existia'
  | 'nao_encontrado'
  | 'bloqueado'
  | 'adiado'
  | 'nao_suportado'
  | 'invalida'
  | 'erro'

export interface ResultadoChaveBaixa {
  cnpj: string
  chave: string
  status: StatusChaveBaixa
  cStat?: string
  mensagem: string
  caminho?: string
}

export interface EstadoBaixaCnpj {
  bloqueadoAteMs: number | null
  motivo: '137' | '656' | null
  ultimaConsultaMs: number | null
}

export interface EmpresaChaves {
  cnpj: string
  chaves: string[]
}

export interface RespostaConsultaChave {
  cStat: string
  xMotivo: string
  xml?: string
}

export interface OpcoesFilaBaixa {
  pastaRaiz: string
  empresas: EmpresaChaves[]
  agora?: () => number
  sleep?: (ms: number) => Promise<void>
  consultar: (pedido: { cnpj: string; chave: string; cUFAutor: string }) => Promise<RespostaConsultaChave>
  cUFAutor: string
  intervaloMs?: number
  esperaBloqueioMs?: number
  env?: NodeJS.ProcessEnv
}

const ESTADO_VAZIO: EstadoBaixaCnpj = {
  bloqueadoAteMs: null,
  motivo: null,
  ultimaConsultaMs: null,
}

export function soDigitos(valor: string): string {
  return String(valor || '').replace(/\D/g, '')
}

/** Posições da chave: cUF(2) + AAMM(4) + CNPJ(14) + mod(2) + ... */
export function modeloDaChave(chave: string): '55' | '65' | 'outro' | 'invalida' {
  const d = soDigitos(chave)
  if (d.length !== 44) return 'invalida'
  const mod = d.slice(20, 22)
  if (mod === '55' || mod === '65') return mod
  return 'outro'
}

export function anoMesDaChave(chave: string): { ano: string; mes: string } {
  const d = soDigitos(chave)
  return { ano: `20${d.slice(2, 4)}`, mes: d.slice(4, 6) }
}

export function caminhoXmlBaixado(pastaRaiz: string, cnpj: string, chave: string): string {
  const { ano, mes } = anoMesDaChave(chave)
  return path.join(pastaRaiz, cnpj, ano, mes, `${soDigitos(chave)}_procNFe.xml`)
}

export function caminhoEstadoBaixa(pastaRaiz: string, cnpj: string): string {
  return path.join(pastaRaiz, cnpj, '.baixa-chaves-state.json')
}

export function lerEstadoBaixa(pastaRaiz: string, cnpj: string): EstadoBaixaCnpj {
  const arquivo = caminhoEstadoBaixa(pastaRaiz, cnpj)
  try {
    const bruto = JSON.parse(fs.readFileSync(arquivo, 'utf8')) as Partial<EstadoBaixaCnpj>
    return {
      bloqueadoAteMs: typeof bruto.bloqueadoAteMs === 'number' ? bruto.bloqueadoAteMs : null,
      motivo: bruto.motivo === '137' || bruto.motivo === '656' ? bruto.motivo : null,
      ultimaConsultaMs: typeof bruto.ultimaConsultaMs === 'number' ? bruto.ultimaConsultaMs : null,
    }
  } catch {
    return { ...ESTADO_VAZIO }
  }
}

export function gravarEstadoBaixa(pastaRaiz: string, cnpj: string, estado: EstadoBaixaCnpj): void {
  const arquivo = caminhoEstadoBaixa(pastaRaiz, cnpj)
  fs.mkdirSync(path.dirname(arquivo), { recursive: true })
  const seguro: EstadoBaixaCnpj = {
    bloqueadoAteMs: estado.bloqueadoAteMs,
    motivo: estado.motivo,
    ultimaConsultaMs: estado.ultimaConsultaMs,
  }
  fs.writeFileSync(arquivo, JSON.stringify(seguro))
}

/**
 * Lista em texto: uma linha com o CNPJ (14 dígitos) abre a empresa;
 * as linhas seguintes com 44 dígitos são as chaves dessa empresa.
 */
export function interpretarListaChaves(texto: string): { empresas: EmpresaChaves[]; erros: string[] } {
  const empresas: EmpresaChaves[] = []
  const erros: string[] = []
  let atual: EmpresaChaves | null = null
  for (const bruta of String(texto || '').split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha || linha.startsWith('#')) continue
    const dig = soDigitos(linha)
    if (dig.length === 14) {
      atual = { cnpj: dig, chaves: [] }
      empresas.push(atual)
      continue
    }
    if (dig.length === 44) {
      if (!atual) {
        erros.push('Há chave antes do CNPJ da empresa. Comece o bloco com os 14 dígitos.')
        continue
      }
      atual.chaves.push(dig)
      continue
    }
    erros.push(`Linha ignorada (use CNPJ ou chave): ${linha.slice(0, 48)}`)
  }
  return { empresas, erros }
}

function intervaloDe(valor: number | undefined): number {
  if (valor == null || !Number.isFinite(valor) || valor < 0) return INTERVALO_PADRAO_MS
  return Math.min(valor, 120_000)
}

function quando(ms: number): string {
  try {
    const partes = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(ms))
    const pegar = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? ''
    return `${pegar('day')}/${pegar('month')}/${pegar('year')} ${pegar('hour')}:${pegar('minute')}`
  } catch {
    return String(ms)
  }
}

function mensagemDeBloqueio(cStat: '137' | '656', motivo: string): string {
  const espera =
    cStat === '137'
      ? 'Nova consulta deste CNPJ só depois de 1 hora. As chaves seguintes foram adiadas.'
      : 'Este CNPJ fica em espera por 1 hora. As chaves seguintes foram adiadas.'
  const texto = motivo.trim()
  if (!texto) {
    const base =
      cStat === '137' ? 'Nenhum documento localizado (cStat 137).' : 'Consumo indevido (cStat 656).'
    return `${base} ${espera}`
  }
  const pontuado = /[.!?]$/.test(texto) ? texto : `${texto}.`
  const comCstat = texto.includes(`cStat ${cStat}`) ? pontuado : `cStat ${cStat}. ${pontuado}`
  return `${comCstat} ${espera}`
}

export async function processarFilaBaixaChaves(opts: OpcoesFilaBaixa): Promise<ResultadoChaveBaixa[]> {
  const agora = opts.agora ?? (() => Date.now())
  const sleep = opts.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  const intervalo = intervaloDe(opts.intervaloMs)
  const espera = opts.esperaBloqueioMs ?? ESPERA_USO_INDEVIDO_MS
  const env = opts.env ?? process.env
  const itens: ResultadoChaveBaixa[] = []

  for (const empresa of opts.empresas) {
    const cnpj = soDigitos(empresa.cnpj)
    if (cnpj.length !== 14) {
      itens.push({
        cnpj,
        chave: '',
        status: 'erro',
        mensagem: mensagemSemSegredo('CNPJ da empresa precisa ter 14 dígitos.', env),
      })
      continue
    }
    const estado = lerEstadoBaixa(opts.pastaRaiz, cnpj)

    for (const chaveBruta of empresa.chaves) {
      const chave = soDigitos(chaveBruta)
      const modelo = modeloDaChave(chave)
      if (modelo === 'invalida' || modelo === 'outro') {
        itens.push({
          cnpj,
          chave,
          status: 'invalida',
          mensagem: mensagemSemSegredo('Chave de acesso inválida: são 44 dígitos e o modelo precisa ser 55 (NF-e).', env),
        })
        continue
      }
      if (modelo === '65') {
        itens.push({
          cnpj,
          chave,
          status: 'nao_suportado',
          mensagem: mensagemSemSegredo(MENSAGEM_NFCE_NAO_SUPORTADA, env),
        })
        continue
      }

      const destino = caminhoXmlBaixado(opts.pastaRaiz, cnpj, chave)
      if (fs.existsSync(destino)) {
        itens.push({
          cnpj,
          chave,
          status: 'ja_existia',
          mensagem: 'XML já está na pasta. A SEFAZ não foi consultada.',
          caminho: destino,
        })
        continue
      }

      const agoraMs = agora()
      if (estado.bloqueadoAteMs != null && agoraMs < estado.bloqueadoAteMs) {
        itens.push({
          cnpj,
          chave,
          status: 'adiado',
          cStat: estado.motivo ?? undefined,
          mensagem: mensagemSemSegredo(
            `Consulta adiada até ${quando(estado.bloqueadoAteMs)}. Depois do cStat ${estado.motivo ?? '137/656'} a NT 2014.002 pede 1 hora de espera para este CNPJ.`,
            env
          ),
        })
        continue
      }

      if (estado.ultimaConsultaMs != null) {
        const falta = intervalo - (agoraMs - estado.ultimaConsultaMs)
        if (falta > 0) await sleep(falta)
      }

      let resposta: RespostaConsultaChave
      try {
        resposta = await opts.consultar({ cnpj, chave, cUFAutor: opts.cUFAutor })
      } catch (err) {
        estado.ultimaConsultaMs = agora()
        gravarEstadoBaixa(opts.pastaRaiz, cnpj, estado)
        const detalhe = err instanceof Error ? err.message : String(err)
        itens.push({
          cnpj,
          chave,
          status: 'erro',
          mensagem: mensagemSemSegredo(`Falha ao consultar a chave: ${detalhe}`, env),
        })
        continue
      }

      estado.ultimaConsultaMs = agora()
      const cStat = String(resposta.cStat || '').trim()
      const motivo = mensagemSemSegredo(resposta.xMotivo || '', env)

      if (cStat === '137' || cStat === '656') {
        estado.bloqueadoAteMs = agora() + espera
        estado.motivo = cStat
        gravarEstadoBaixa(opts.pastaRaiz, cnpj, estado)
        itens.push({
          cnpj,
          chave,
          status: cStat === '137' ? 'nao_encontrado' : 'bloqueado',
          cStat,
          mensagem: mensagemSemSegredo(mensagemDeBloqueio(cStat, motivo), env),
        })
        continue
      }

      gravarEstadoBaixa(opts.pastaRaiz, cnpj, estado)
      if (cStat === '138' && resposta.xml && resposta.xml.includes('<')) {
        fs.mkdirSync(path.dirname(destino), { recursive: true })
        fs.writeFileSync(destino, resposta.xml, 'utf8')
        itens.push({
          cnpj,
          chave,
          status: 'baixado',
          cStat,
          mensagem: mensagemSemSegredo(motivo || 'XML gravado.', env),
          caminho: destino,
        })
        continue
      }

      itens.push({
        cnpj,
        chave,
        status: 'erro',
        cStat,
        mensagem: mensagemSemSegredo(
          motivo || `A SEFAZ respondeu cStat ${cStat || '—'} sem o XML completo.`,
          env
        ),
      })
    }
  }

  return itens
}
