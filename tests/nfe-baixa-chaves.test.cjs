/**
 * Baixa de XML por lista de chaves (issue #12).
 * A SEFAZ é um mock injetado: nenhum teste abre certificado nem rede.
 */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const zlib = require('node:zlib')

const dist = path.join(__dirname, '..', 'dist-electron')
const fila = require(path.join(dist, 'nfe-baixa-chaves-fila.js'))
const sefaz = require(path.join(dist, 'nfe-baixa-chaves-sefaz.js'))
const baixa = require(path.join(dist, 'nfe-baixa-chaves.js'))
const build = require(path.join(dist, 'nfe-dist-dfe-build.js'))

const CNPJ_A = '11222333000181'
const CNPJ_B = '99888777000166'
const CHAVE_55 = '35260111222333000181550010000000011000000011'
const CHAVE_137 = '35260111222333000181550010000000011000000137'
const CHAVE_656 = '35260111222333000181550010000000011000000656'
const CHAVE_65 = '35260111222333000181650010000000021000000028'
const SENHA = 'senha-super-secreta-xyz'

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'efis-baixa-'))
}

function relogio(inicio) {
  let now = inicio
  const sleeps = []
  return {
    sleeps,
    agora: () => now,
    sleep: async (ms) => {
      sleeps.push(ms)
      now += ms
    },
  }
}

test('chaves de exemplo têm 44 dígitos e o modelo certo', () => {
  assert.equal(CHAVE_55.length, 44)
  assert.equal(CHAVE_137.length, 44)
  assert.equal(CHAVE_656.length, 44)
  assert.equal(CHAVE_65.length, 44)
  assert.equal(fila.modeloDaChave(CHAVE_55), '55')
  assert.equal(fila.modeloDaChave(CHAVE_137), '55')
  assert.equal(fila.modeloDaChave(CHAVE_65), '65')
  assert.equal(fila.anoMesDaChave(CHAVE_55).ano, '2026')
  assert.equal(fila.anoMesDaChave(CHAVE_55).mes, '01')
})

test('lista: CNPJ abre a empresa, chave antes do CNPJ é erro, NFC-e fica na lista', () => {
  const lido = fila.interpretarListaChaves(
    `# comentário\n${CHAVE_55}\n${CNPJ_A}\n${CHAVE_55}\n${CHAVE_65}\nlinha solta\n`
  )
  assert.equal(lido.empresas.length, 1)
  assert.deepEqual(lido.empresas[0].chaves, [CHAVE_55, CHAVE_65])
  assert.equal(lido.erros.length, 2)
})

test('chave inválida e NFC-e não consultam a SEFAZ', async () => {
  let chamadas = 0
  const itens = await fila.processarFilaBaixaChaves({
    pastaRaiz: tmpDir(),
    cUFAutor: '35',
    empresas: [{ cnpj: CNPJ_A, chaves: ['123', CHAVE_65] }],
    consultar: async () => {
      chamadas += 1
      return { cStat: '138', xMotivo: 'não deve', xml: '<nfeProc/>' }
    },
  })
  assert.equal(chamadas, 0)
  assert.equal(itens[0].status, 'invalida')
  assert.equal(itens[1].status, 'nao_suportado')
  assert.match(itens[1].mensagem, /SAE-NFC-e/)
  assert.match(itens[1].mensagem, /e-CNPJ do titular/)
})

test('cStat 138 grava o XML em CNPJ/ano/mês e não chama de novo se o arquivo existe', async () => {
  const pasta = tmpDir()
  let chamadas = 0
  const consultar = async () => {
    chamadas += 1
    return { cStat: '138', xMotivo: 'Documento localizado', xml: '<nfeProc><NFe/></nfeProc>' }
  }
  const primeira = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_55] }],
    consultar,
  })
  const destino = path.join(pasta, CNPJ_A, '2026', '01', `${CHAVE_55}_procNFe.xml`)
  assert.equal(primeira[0].status, 'baixado')
  assert.equal(primeira[0].caminho, destino)
  assert.match(fs.readFileSync(destino, 'utf8'), /nfeProc/)

  const segunda = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_55] }],
    consultar,
  })
  assert.equal(chamadas, 1)
  assert.equal(segunda[0].status, 'ja_existia')
})

test('cStat 137 bloqueia o CNPJ por 1 h e adia a chave seguinte sem nova consulta', async () => {
  const pasta = tmpDir()
  let chamadas = 0
  const itens = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    agora: () => 1_700_000_000_000,
    sleep: async () => {},
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_137, CHAVE_55] }],
    consultar: async () => {
      chamadas += 1
      return { cStat: '137', xMotivo: 'Nenhum documento localizado' }
    },
  })
  assert.equal(chamadas, 1)
  assert.equal(itens[0].status, 'nao_encontrado')
  assert.equal(itens[0].cStat, '137')
  assert.equal(itens[1].status, 'adiado')
  const estado = fila.lerEstadoBaixa(pasta, CNPJ_A)
  assert.equal(estado.motivo, '137')
  assert.equal(estado.bloqueadoAteMs, 1_700_000_000_000 + fila.ESPERA_USO_INDEVIDO_MS)
  const gravado = fs.readFileSync(fila.caminhoEstadoBaixa(pasta, CNPJ_A), 'utf8')
  assert.equal(gravado.includes(SENHA), false)
})

test('cStat 656 bloqueia o CNPJ e outro CNPJ continua', async () => {
  const pasta = tmpDir()
  const consultados = []
  const itens = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    agora: () => 10_000,
    sleep: async () => {},
    empresas: [
      { cnpj: CNPJ_A, chaves: [CHAVE_656, CHAVE_55] },
      { cnpj: CNPJ_B, chaves: [CHAVE_55] },
    ],
    consultar: async (pedido) => {
      consultados.push(pedido.cnpj)
      if (pedido.cnpj === CNPJ_A) return { cStat: '656', xMotivo: 'Consumo indevido' }
      return { cStat: '138', xMotivo: 'ok', xml: '<nfeProc/>' }
    },
  })
  assert.deepEqual(consultados, [CNPJ_A, CNPJ_B])
  assert.equal(itens.find((i) => i.cnpj === CNPJ_A && i.chave === CHAVE_656).status, 'bloqueado')
  assert.equal(itens.find((i) => i.cnpj === CNPJ_A && i.chave === CHAVE_55).status, 'adiado')
  assert.equal(itens.find((i) => i.cnpj === CNPJ_B).status, 'baixado')
  assert.equal(fila.lerEstadoBaixa(pasta, CNPJ_A).motivo, '656')
  assert.equal(fila.lerEstadoBaixa(pasta, CNPJ_B).motivo, null)
})

test('estado já bloqueado não chama a SEFAZ', async () => {
  const pasta = tmpDir()
  const agora = 5_000_000
  fila.gravarEstadoBaixa(pasta, CNPJ_A, {
    bloqueadoAteMs: agora + fila.ESPERA_USO_INDEVIDO_MS,
    motivo: '656',
    ultimaConsultaMs: agora,
  })
  let chamadas = 0
  const itens = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    agora: () => agora,
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_55] }],
    consultar: async () => {
      chamadas += 1
      return { cStat: '138', xMotivo: 'não deve', xml: '<nfeProc/>' }
    },
  })
  assert.equal(chamadas, 0)
  assert.equal(itens[0].status, 'adiado')
  assert.match(itens[0].mensagem, /1 hora/)
})

test('intervalo mínimo entre consChNFe é respeitado pelo relógio injetado', async () => {
  const pasta = tmpDir()
  const clock = relogio(1_000_000)
  let chamadas = 0
  await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    agora: clock.agora,
    sleep: clock.sleep,
    intervaloMs: 2000,
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_55, CHAVE_137] }],
    consultar: async (pedido) => {
      chamadas += 1
      if (pedido.chave === CHAVE_137) return { cStat: '137', xMotivo: 'nada' }
      return { cStat: '138', xMotivo: 'ok', xml: `<nfeProc id="${pedido.chave}"/>` }
    },
  })
  assert.equal(chamadas, 2)
  assert.deepEqual(clock.sleeps, [2000])
})

test('NFC-e depois do bloqueio continua não suportada e não consulta', async () => {
  const pasta = tmpDir()
  let chamadas = 0
  const itens = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    agora: () => 0,
    sleep: async () => {},
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_137, CHAVE_65] }],
    consultar: async () => {
      chamadas += 1
      return { cStat: '137', xMotivo: 'nada' }
    },
  })
  assert.equal(chamadas, 1)
  assert.equal(itens[1].status, 'nao_suportado')
})

test('senha do A1 some da mensagem de erro e do xMotivo', async () => {
  const pasta = tmpDir()
  const env = { EFIS_A1_SENHA: SENHA, EFIS_A1_PFX_PATH: '/tmp/nao-existe.pfx' }
  const comMotivo = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    env,
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_55] }],
    consultar: async () => ({ cStat: '138', xMotivo: `falhou ${SENHA}`, xml: '<nfeProc/>' }),
  })
  assert.equal(comMotivo[0].mensagem.includes(SENHA), false)
  assert.match(comMotivo[0].mensagem, /\*\*\*/)

  const pasta2 = tmpDir()
  const comErro = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta2,
    cUFAutor: '35',
    env,
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_55] }],
    consultar: async () => {
      throw new Error(`certificado recusou ${SENHA}`)
    },
  })
  assert.equal(comErro[0].status, 'erro')
  assert.equal(comErro[0].mensagem.includes(SENHA), false)
  assert.match(comErro[0].mensagem, /\*\*\*/)
  const estado = fs.readFileSync(fila.caminhoEstadoBaixa(pasta2, CNPJ_A), 'utf8')
  assert.equal(estado.includes(SENHA), false)
})

test('produção sem certificado explica o que falta e não revela a senha', () => {
  const r = sefaz.validarProntoParaConsulta({
    EFIS_SEFAZ_MODO: 'producao',
    EFIS_A1_SENHA: SENHA,
  })
  assert.equal(r.ok, false)
  assert.equal(r.modo, 'producao')
  assert.match(r.mensagem, /EFIS_A1_PFX_PATH/)
  assert.equal(r.mensagem.includes(SENHA), false)
  assert.equal(sefaz.modoSefazBaixa({}), 'simulacao')
  assert.equal(sefaz.urlDistDfe('homologacao'), sefaz.URL_DIST_DFE_HOMOLOGACAO)
  assert.equal(sefaz.urlDistDfe('producao'), sefaz.URL_DIST_DFE_PRODUCAO)
})

test('homologação monta consChNFe com tpAmb 2', () => {
  const xml = build.montarDistDfeIntConsultaChave({
    cnpj14: CNPJ_A,
    cUFAutor: '35',
    chave: CHAVE_55,
    tpAmb: '2',
  })
  assert.match(xml, /<tpAmb>2<\/tpAmb>/)
  assert.match(xml, /<consChNFe><chNFe>35260111222333000181550010000000011000000011<\/chNFe><\/consChNFe>/)
  const producao = build.montarDistDfeIntConsultaChave({
    cnpj14: CNPJ_A,
    cUFAutor: '35',
    chave: CHAVE_55,
  })
  assert.match(producao, /<tpAmb>1<\/tpAmb>/)
})

test('docZip gzip da resposta 138 vira o XML da nota', () => {
  const xml = '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe/></nfeProc>'
  const b64 = zlib.gzipSync(Buffer.from(xml)).toString('base64')
  const ret =
    `<retDistDFeInt versao="1.01"><tpAmb>2</tpAmb><cStat>138</cStat>` +
    `<xMotivo>Documento localizado</xMotivo>` +
    `<docZip NSU="000000000000001" schema="procNFe_v4.00.xsd">${b64}</docZip>` +
    `</retDistDFeInt>`
  const lido = sefaz.interpretarRetDistDfe(ret)
  assert.equal(lido.cStat, '138')
  assert.match(lido.xml, /<nfeProc/)
})

test('simulação baixa, marca 137 e deixa a NFC-e como não suportada', async () => {
  const pasta = tmpDir()
  const texto = [CNPJ_A, CHAVE_55, CHAVE_137, CHAVE_65].join('\n')
  const r = await baixa.executarBaixaChaves(
    { pastaRaiz: pasta, texto, cUFAutor: '35' },
    { EFIS_SEFAZ_MODO: 'simulacao', EFIS_NFE_INTERVALO_MS: '0' }
  )
  assert.equal(r.ok, true)
  assert.equal(r.modo, 'simulacao')
  assert.equal(r.resumo.baixados, 1)
  assert.equal(r.resumo.naoEncontrados, 1)
  assert.equal(r.resumo.naoSuportados, 1)
  assert.equal(r.resumo.adiados, 0)
  const xml = fs.readFileSync(path.join(pasta, CNPJ_A, '2026', '01', `${CHAVE_55}_procNFe.xml`), 'utf8')
  assert.match(xml, /SIMULACAO EFIS/)
  assert.equal(xml.includes(SENHA), false)
})

test('espera de 1 h aparece em horário de Brasília e o cStat 137 não repete o motivo', async () => {
  const pasta = tmpDir()
  const ate = Date.parse('2026-12-14T16:11:58.599Z')
  const itens = await fila.processarFilaBaixaChaves({
    pastaRaiz: pasta,
    cUFAutor: '35',
    agora: () => ate - fila.ESPERA_USO_INDEVIDO_MS,
    sleep: async () => {},
    empresas: [{ cnpj: CNPJ_A, chaves: [CHAVE_137, CHAVE_55] }],
    consultar: async () => ({
      cStat: '137',
      xMotivo: 'Nenhum documento localizado (simulação, sem SEFAZ)',
    }),
  })
  assert.equal(itens[0].status, 'nao_encontrado')
  assert.equal((itens[0].mensagem.match(/Nenhum documento localizado/g) || []).length, 1)
  assert.match(itens[0].mensagem, /cStat 137/)
  assert.match(itens[0].mensagem, /simulação, sem SEFAZ/)
  assert.equal(itens[1].status, 'adiado')
  assert.match(itens[1].mensagem, /14\/12\/2026 13:11/)
  assert.equal(/T\d{2}:\d{2}/.test(itens[1].mensagem), false)
})

test('o exemplo versionado usa CNPJ fictício e as mesmas chaves', () => {
  const texto = fs.readFileSync(path.join(__dirname, '..', 'exemplos', 'baixa-chaves', 'lista.txt'), 'utf8')
  assert.match(texto, new RegExp(CNPJ_A))
  assert.match(texto, new RegExp(CHAVE_55))
  assert.match(texto, new RegExp(CHAVE_137))
  assert.match(texto, new RegExp(CHAVE_65))
  assert.match(texto, /35260111222333000181550010000000011000000022/)
  assert.equal(texto.includes(SENHA), false)
})
