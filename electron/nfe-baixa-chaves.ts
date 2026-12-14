import type https from 'https'
import {
  processarFilaBaixaChaves,
  interpretarListaChaves,
  type ResultadoChaveBaixa,
} from './nfe-baixa-chaves-fila'
import {
  abrirAgenteA1,
  consultarChaveNaSefaz,
  modoSefazBaixa,
  respostaSimulada,
  validarProntoParaConsulta,
  type ModoSefazBaixa,
} from './nfe-baixa-chaves-sefaz'

export interface PedidoBaixaChaves {
  pastaRaiz: string
  texto: string
  cUFAutor: string
}

export interface ResultadoBaixaChaves {
  ok: boolean
  modo: ModoSefazBaixa
  mensagem?: string
  errosLista: string[]
  itens: ResultadoChaveBaixa[]
  resumo: {
    baixados: number
    jaExistiam: number
    adiados: number
    naoEncontrados: number
    bloqueados: number
    naoSuportados: number
    erros: number
  }
}

function resumoDe(itens: ResultadoChaveBaixa[]): ResultadoBaixaChaves['resumo'] {
  const contar = (status: ResultadoChaveBaixa['status']) => itens.filter((i) => i.status === status).length
  return {
    baixados: contar('baixado'),
    jaExistiam: contar('ja_existia'),
    adiados: contar('adiado'),
    naoEncontrados: contar('nao_encontrado'),
    bloqueados: contar('bloqueado'),
    naoSuportados: contar('nao_suportado'),
    erros: contar('erro') + contar('invalida'),
  }
}

export function statusModoBaixa(env: NodeJS.ProcessEnv = process.env): {
  modo: ModoSefazBaixa
  certificadoInformado: boolean
  intervaloMs: number
} {
  const pronto = validarProntoParaConsulta(env)
  const intervalo = Number(env.EFIS_NFE_INTERVALO_MS)
  return {
    modo: pronto.modo,
    certificadoInformado: Boolean((env.EFIS_A1_PFX_PATH || '').trim() && (env.EFIS_A1_SENHA || '').trim()),
    intervaloMs: Number.isFinite(intervalo) && intervalo >= 0 ? intervalo : 2000,
  }
}

export async function executarBaixaChaves(
  pedido: PedidoBaixaChaves,
  env: NodeJS.ProcessEnv = process.env
): Promise<ResultadoBaixaChaves> {
  const pronto = validarProntoParaConsulta(env)
  const vazio = {
    ok: false,
    modo: pronto.modo,
    errosLista: [] as string[],
    itens: [] as ResultadoChaveBaixa[],
    resumo: resumoDe([]),
  }
  if (!pronto.ok) return { ...vazio, mensagem: pronto.mensagem }
  const uf = String(pedido.cUFAutor || '').replace(/\D/g, '')
  if (!/^\d{2}$/.test(uf)) {
    return { ...vazio, ok: false, mensagem: 'Informe o cUF do autor com 2 dígitos do IBGE (ex.: 35 para SP).' }
  }
  if (!pedido.pastaRaiz) return { ...vazio, mensagem: 'Informe a pasta onde os XMLs serão gravados.' }

  const lista = interpretarListaChaves(pedido.texto)
  if (lista.empresas.length === 0) {
    return {
      ...vazio,
      errosLista: lista.erros,
      mensagem: 'Nenhuma empresa na lista. Comece cada bloco com o CNPJ (14 dígitos) e, abaixo, as chaves.',
    }
  }

  const modo = pronto.modo
  let agente: https.Agent | null = null
  try {
    if (modo !== 'simulacao') agente = abrirAgenteA1(env)
    const itens = await processarFilaBaixaChaves({
      pastaRaiz: pedido.pastaRaiz,
      empresas: lista.empresas,
      cUFAutor: uf,
      env,
      intervaloMs: statusModoBaixa(env).intervaloMs,
      consultar: (p) => {
        if (modo === 'simulacao' || !agente) return Promise.resolve(respostaSimulada(p.chave))
        return consultarChaveNaSefaz({ ...p, modo, agente, env })
      },
    })
    return {
      ok: true,
      modo,
      errosLista: lista.erros,
      itens,
      resumo: resumoDe(itens),
    }
  } catch (err) {
    const mensagem = err instanceof Error ? err.message : String(err)
    return { ...vazio, mensagem }
  } finally {
    agente?.destroy()
  }
}
