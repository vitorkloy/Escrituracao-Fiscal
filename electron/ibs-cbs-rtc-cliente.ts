/** Cliente da calculadora oficial da Receita (serviço separado). */

export const URL_PADRAO_CALCULADORA_RTC = 'http://127.0.0.1:8080/api/calculadora'

export class CalculadoraIndisponivel extends Error {
  readonly url: string
  constructor(url: string, detalhe: string) {
    super(mensagemCalculadoraIndisponivel(url, detalhe))
    this.name = 'CalculadoraIndisponivel'
    this.url = url
  }
}

export class CalculadoraRespostaHttp extends Error {
  readonly status: number
  readonly corpo: string
  constructor(status: number, corpo: string) {
    super(`A calculadora oficial respondeu HTTP ${status}. ${encurtar(corpo)}`)
    this.name = 'CalculadoraRespostaHttp'
    this.status = status
    this.corpo = corpo
  }
}

export function mensagemCalculadoraIndisponivel(url: string, detalhe?: string): string {
  const extra = detalhe ? ` Detalhe: ${detalhe}` : ''
  return (
    `A calculadora oficial da Receita não respondeu em ${url}. ` +
    'A conferência de IBS/CBS com o cálculo oficial não foi feita. ' +
    'Suba o serviço com `docker compose -f docker-compose.calculadora.yml up --build -d` ' +
    'ou ajuste EFIS_CALCULADORA_RTC_URL.' +
    extra
  )
}

export function urlCalculadoraRtc(env: NodeJS.ProcessEnv = process.env): string {
  const bruto = (env.EFIS_CALCULADORA_RTC_URL || URL_PADRAO_CALCULADORA_RTC).trim()
  if (!bruto) return URL_PADRAO_CALCULADORA_RTC
  let parsed: URL
  try {
    parsed = new URL(bruto)
  } catch {
    throw new Error(`EFIS_CALCULADORA_RTC_URL inválida: "${bruto}". Use http:// ou https://.`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('EFIS_CALCULADORA_RTC_URL precisa ser http ou https.')
  }
  return parsed.toString().replace(/\/+$/, '')
}

export type FetchRtc = (url: string, init?: RequestInit) => Promise<Response>

function encurtar(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  if (limpo.length <= 400) return limpo
  return `${limpo.slice(0, 400)}…`
}

function falhaDeTransporte(err: unknown, base: string, timeoutMs: number): CalculadoraIndisponivel {
  const abortado = err instanceof Error && err.name === 'AbortError'
  const detalhe = abortado
    ? `tempo esgotado (${timeoutMs} ms)`
    : err instanceof Error
      ? err.message
      : String(err)
  return new CalculadoraIndisponivel(base, detalhe)
}

async function pedir(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchImpl: FetchRtc,
  base: string
): Promise<Response> {
  const controle = new AbortController()
  const timer = setTimeout(() => controle.abort(), timeoutMs)
  try {
    return await fetchImpl(url, { ...init, signal: controle.signal })
  } catch (err) {
    throw falhaDeTransporte(err, base, timeoutMs)
  } finally {
    clearTimeout(timer)
  }
}

export async function verificarCalculadoraRtc(
  fetchImpl: FetchRtc = fetch,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ disponivel: boolean; url: string; mensagem: string }> {
  let url = URL_PADRAO_CALCULADORA_RTC
  try {
    url = urlCalculadoraRtc(env)
  } catch (err) {
    const detalhe = err instanceof Error ? err.message : String(err)
    return { disponivel: false, url, mensagem: mensagemCalculadoraIndisponivel(url, detalhe) }
  }
  try {
    const res = await pedir(url, { method: 'GET', headers: { Accept: 'application/json' } }, 8000, fetchImpl, url)
    if (res.status >= 500) {
      return {
        disponivel: false,
        url,
        mensagem: mensagemCalculadoraIndisponivel(url, `HTTP ${res.status}`),
      }
    }
    return {
      disponivel: true,
      url,
      mensagem: `Calculadora oficial acessível em ${url} (HTTP ${res.status}).`,
    }
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : String(err)
    return { disponivel: false, url, mensagem }
  }
}

async function postJson(
  caminho: string,
  corpo: unknown,
  fetchImpl: FetchRtc,
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<unknown> {
  const base = urlCalculadoraRtc(env)
  const url = `${base}${caminho}`
  const controle = new AbortController()
  const timer = setTimeout(() => controle.abort(), timeoutMs)
  try {
    let res: Response
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(corpo),
        signal: controle.signal,
      })
    } catch (err) {
      throw falhaDeTransporte(err, base, timeoutMs)
    }
    let texto: string
    try {
      texto = await res.text()
    } catch (err) {
      throw falhaDeTransporte(err, base, timeoutMs)
    }
    if (!res.ok) throw new CalculadoraRespostaHttp(res.status, texto)
    if (!texto.trim()) throw new CalculadoraRespostaHttp(res.status, 'corpo vazio')
    try {
      return JSON.parse(texto) as unknown
    } catch {
      throw new CalculadoraRespostaHttp(res.status, `corpo não é JSON: ${texto}`)
    }
  } finally {
    clearTimeout(timer)
  }
}

export function postObservabilidadeRegimeGeral(
  operacao: unknown,
  fetchImpl: FetchRtc = fetch,
  env: NodeJS.ProcessEnv = process.env
): Promise<unknown> {
  return postJson('/observabilidade/regime-geral', operacao, fetchImpl, env, 60000)
}

export function postBaseCalculoUnificada(
  entrada: unknown,
  fetchImpl: FetchRtc = fetch,
  env: NodeJS.ProcessEnv = process.env
): Promise<unknown> {
  return postJson('/base-calculo/base-calculo-unificada', entrada, fetchImpl, env, 30000)
}
