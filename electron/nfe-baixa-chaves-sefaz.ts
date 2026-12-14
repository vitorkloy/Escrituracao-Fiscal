import https from 'https'
import { mensagemSemSegredo } from './carregar-env'
import { nfeDistDFeInteresse, type ConfigCertNfe } from './nfe'
import { montarDistDfeIntConsultaChave } from './nfe-dist-dfe-build'
import { extrairXmlRetDistDfeInt, parsearRetDistDfeInt } from './nfe-dist-dfe-parser'
import { criarAgente } from './sefaz'
import type { RespostaConsultaChave } from './nfe-baixa-chaves-fila'

export type ModoSefazBaixa = 'simulacao' | 'homologacao' | 'producao'

export const URL_DIST_DFE_HOMOLOGACAO =
  'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'
export const URL_DIST_DFE_PRODUCAO =
  'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'

export function modoSefazBaixa(env: NodeJS.ProcessEnv = process.env): ModoSefazBaixa {
  const bruto = (env.EFIS_SEFAZ_MODO || 'simulacao').trim().toLowerCase()
  if (bruto === 'homologacao' || bruto === 'producao') return bruto
  return 'simulacao'
}

export function certificadoA1Informado(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean((env.EFIS_A1_PFX_PATH || '').trim() && (env.EFIS_A1_SENHA || '').trim())
}

export function validarProntoParaConsulta(env: NodeJS.ProcessEnv = process.env): {
  ok: boolean
  modo: ModoSefazBaixa
  mensagem?: string
} {
  const modo = modoSefazBaixa(env)
  if (modo === 'simulacao') return { ok: true, modo }
  if (!certificadoA1Informado(env)) {
    return {
      ok: false,
      modo,
      mensagem: mensagemSemSegredo(
        'Para homologação ou produção, defina EFIS_A1_PFX_PATH e EFIS_A1_SENHA no ambiente ou no arquivo .env. A senha não entra no código nem no log.',
        env
      ),
    }
  }
  return { ok: true, modo }
}

/** Resposta local, sem rede e sem certificado. Chave terminada em 137 ou 656 simula a SEFAZ. */
export function respostaSimulada(chave: string): RespostaConsultaChave {
  if (chave.endsWith('656')) {
    return { cStat: '656', xMotivo: 'Consumo indevido (simulação, sem SEFAZ)' }
  }
  if (chave.endsWith('137')) {
    return { cStat: '137', xMotivo: 'Nenhum documento localizado (simulação, sem SEFAZ)' }
  }
  const xml =
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">` +
    `<NFe><infNFe Id="NFe${chave}" versao="4.00">` +
    `<ide><mod>55</mod></ide>` +
    `<emit><CNPJ>00000000000000</CNPJ><xNome>SIMULACAO EFIS</xNome></emit>` +
    `</infNFe></NFe></nfeProc>`
  return { cStat: '138', xMotivo: 'Documento localizado (simulação, sem SEFAZ)', xml }
}

export function interpretarRetDistDfe(soapOuRet: string): RespostaConsultaChave {
  const ret = extrairXmlRetDistDfeInt(soapOuRet)
  const parsed = parsearRetDistDfeInt(ret)
  const doc =
    parsed.documentos.find((d) => /nfeProc|procNFe/i.test(d.xmlUtf8)) ?? parsed.documentos[0]
  return {
    cStat: parsed.cStat,
    xMotivo: parsed.xMotivo,
    xml: doc?.xmlUtf8,
  }
}

export function urlDistDfe(modo: ModoSefazBaixa): string {
  return modo === 'homologacao' ? URL_DIST_DFE_HOMOLOGACAO : URL_DIST_DFE_PRODUCAO
}

export async function consultarChaveNaSefaz(opts: {
  cnpj: string
  chave: string
  cUFAutor: string
  modo: Exclude<ModoSefazBaixa, 'simulacao'>
  agente: https.Agent
  env?: NodeJS.ProcessEnv
}): Promise<RespostaConsultaChave> {
  const tpAmb = opts.modo === 'homologacao' ? '2' : '1'
  const dist = montarDistDfeIntConsultaChave({
    cnpj14: opts.cnpj,
    cUFAutor: opts.cUFAutor,
    chave: opts.chave,
    tpAmb,
  })
  const config: ConfigCertNfe = {
    pfxPath: (opts.env ?? process.env).EFIS_A1_PFX_PATH || '',
    senha: '',
  }
  const soap = await nfeDistDFeInteresse(config, dist, opts.agente, urlDistDfe(opts.modo))
  return interpretarRetDistDfe(soap)
}

export function abrirAgenteA1(env: NodeJS.ProcessEnv = process.env): https.Agent {
  const caminho = (env.EFIS_A1_PFX_PATH || '').trim()
  const senha = env.EFIS_A1_SENHA || ''
  if (!caminho || !senha) {
    throw new Error(
      'Certificado A1 não configurado. Defina EFIS_A1_PFX_PATH e EFIS_A1_SENHA fora do código.'
    )
  }
  try {
    return criarAgente(caminho, senha)
  } catch (err) {
    const detalhe = err instanceof Error ? err.message : String(err)
    throw new Error(mensagemSemSegredo(detalhe, env))
  }
}
