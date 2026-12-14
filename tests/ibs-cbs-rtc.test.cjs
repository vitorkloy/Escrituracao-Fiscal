/**
 * Validação IBS/CBS contra a calculadora oficial (serviço HTTP), com fetch simulado.
 * XMLs sintéticos em tests/fixtures/ibs-cbs/ — CNPJ fictício, sem certificado.
 */
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const dist = path.join(__dirname, '..', 'dist-electron')
const analise = require(path.join(dist, 'ibs-cbs-rtc-analise.js'))
const comparar = require(path.join(dist, 'ibs-cbs-rtc-comparar.js'))
const lote = require(path.join(dist, 'ibs-cbs-rtc-lote.js'))

const FIX = path.join(__dirname, 'fixtures', 'ibs-cbs')
const ler = (nome) => fs.readFileSync(path.join(FIX, nome), 'utf8')
const URL = 'http://127.0.0.1:8080/api/calculadora'

function envUrl() {
  return { EFIS_CALCULADORA_RTC_URL: URL }
}

function objeto(n, campos) {
  return {
    nObj: n,
    estadoItem: 'CALCULADO',
    tribCalc: {
      IBSCBS: {
        CST: campos.cst || '000',
        cClassTrib: campos.cClassTrib || '000001',
        gIBSCBS: {
          vBC: String(campos.vBc),
          gIBSUF: { pIBSUF: String(campos.pUf), vIBSUF: String(campos.vUf) },
          gIBSMun: { pIBSMun: String(campos.pMun), vIBSMun: String(campos.vMun) },
          vIBS: String(campos.vIbs),
          gCBS: { pCBS: String(campos.pCbs), vCBS: String(campos.vCbs) },
        },
      },
    },
  }
}

function resposta(objetos, totais) {
  return {
    objetos,
    total: {
      tribCalc: {
        IBSCBSTot: {
          vBCIBSCBS: String(totais.vBc),
          gIBS: {
            gIBSUF: { vIBSUF: String(totais.vUf) },
            gIBSMun: { vIBSMun: String(totais.vMun) },
            vIBS: String(totais.vIbs),
          },
          gCBS: { vCBS: String(totais.vCbs) },
        },
      },
    },
  }
}

function espelhoNotaOk() {
  return resposta(
    [objeto(1, { vBc: 100, pUf: 0.1, vUf: 0.1, pMun: 0, vMun: 0, vIbs: 0.1, pCbs: 0.9, vCbs: 0.9 })],
    { vBc: 100, vUf: 0.1, vMun: 0, vIbs: 0.1, vCbs: 0.9 }
  )
}

function fetchRoteado(rotas) {
  return async (url, init) => {
    const alvo = String(url)
    const metodo = (init && init.method) || 'GET'
    const chave = `${metodo} ${alvo}`
    const hit = rotas[chave] || rotas[alvo]
    if (!hit) {
      return { ok: false, status: 404, text: async () => `sem rota ${chave}` }
    }
    if (hit instanceof Error) throw hit
    const status = hit.status ?? 200
    const body = typeof hit.body === 'string' ? hit.body : JSON.stringify(hit.body ?? {})
    return { ok: status >= 200 && status < 300, status, text: async () => body }
  }
}

test('análise do XML 55: CST, cClassTrib, base, alíquotas, valores e IBSCBSTot', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  assert.equal(nota.modelo, '55')
  assert.equal(nota.ano, 2026)
  assert.equal(nota.uf, 'SP')
  assert.equal(nota.municipioOrigem, 'capital-uf')
  assert.equal(nota.municipio, 3550308)
  assert.equal(nota.itens.length, 1)
  const item = nota.itens[0]
  assert.equal(item.cst, '000')
  assert.equal(item.cClassTrib, '000001')
  assert.equal(item.vBc, 100)
  assert.equal(item.pIbsUf, 0.1)
  assert.equal(item.pIbsMun, 0)
  assert.equal(item.pCbs, 0.9)
  assert.equal(item.vIbsUf, 0.1)
  assert.equal(item.vIbs, 0.1)
  assert.equal(item.vCbs, 0.9)
  assert.equal(item.ncm, '21050010')
  assert.equal(nota.totais.vBc, 100)
  assert.equal(nota.totais.vCbs, 0.9)
  assert.equal(nota.totais.vIbsUf, 0.1)
})

test('análise da NFC-e 65 com dois itens e total de CBS', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfce-65-totais-divergentes.xml'))
  assert.equal(nota.modelo, '65')
  assert.equal(nota.itens.length, 2)
  assert.equal(nota.itens[0].vCbs, 0.13)
  assert.equal(nota.itens[1].vCbs, 0.13)
  assert.equal(nota.itens[0].vBc, 14)
  assert.equal(nota.totais.vCbs, 0.25)
  assert.equal(nota.totais.vBc, 28)
})

test('pedido à calculadora em 2026 não envia alíquota nominal; em 2027 envia', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  const op2026 = analise.montarOperacaoRtc(nota)
  assert.equal(op2026.tpDoc, 55)
  assert.equal(op2026.itens[0].cClassTrib, '000001')
  assert.equal(op2026.itens[0].baseCalculo, 100)
  assert.equal('aliquotasNominais' in op2026.itens[0], false)
  const op2027 = analise.montarOperacaoRtc({ ...nota, ano: 2027 })
  assert.equal(op2027.itens[0].aliquotasNominais.cbs, 0.9)
  assert.equal(op2027.itens[0].aliquotasNominais.ibsEstadual, 0.1)
})

test('XML alinhado ao cálculo oficial não gera divergência', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  const cmp = comparar.compararNotaComOficial(nota, espelhoNotaOk(), new Map([[1, { baseRG: 100, avisos: [] }]]))
  assert.deepEqual(cmp.itens[0].divergencias, [])
  assert.deepEqual(cmp.totais, [])
})

test('alíquota e valor de CBS divergentes do cálculo oficial', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfce-65-valor-errado.xml'))
  const oficial = resposta(
    [objeto(1, { vBc: 100, pUf: 0.1, vUf: 0.1, pMun: 0, vMun: 0, vIbs: 0.1, pCbs: 0.9, vCbs: 0.9 })],
    { vBc: 100, vUf: 0.1, vMun: 0, vIbs: 0.1, vCbs: 0.9 }
  )
  const cmp = comparar.compararNotaComOficial(nota, oficial, new Map([[1, { baseRG: 100, avisos: [] }]]))
  const codigos = cmp.itens[0].divergencias.map((d) => d.codigo)
  assert.ok(codigos.includes('aliquota'))
  assert.ok(codigos.includes('valor'))
  const cbs = cmp.itens[0].divergencias.find((d) => d.campo === 'vCBS')
  assert.equal(cbs.xml, '9')
  assert.equal(cbs.oficial, '0.9')
  assert.ok(cmp.totais.some((d) => d.campo === 'vCBS'))
})

test('IBSCBSTot diverge do total oficial mesmo com itens iguais', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfce-65-totais-divergentes.xml'))
  const item = { vBc: 14, pUf: 0.1, vUf: 0.01, pMun: 0, vMun: 0, vIbs: 0.01, pCbs: 0.9, vCbs: 0.13 }
  const oficial = resposta(
    [objeto(1, item), objeto(2, item)],
    { vBc: 28, vUf: 0.02, vMun: 0, vIbs: 0.02, vCbs: 0.26 }
  )
  const cmp = comparar.compararNotaComOficial(
    nota,
    oficial,
    new Map([
      [1, { baseRG: 14, avisos: [] }],
      [2, { baseRG: 14, avisos: [] }],
    ])
  )
  assert.deepEqual(
    cmp.itens[0].divergencias.filter((d) => d.codigo !== 'base'),
    []
  )
  const tot = cmp.totais.find((d) => d.campo === 'vCBS')
  assert.ok(tot)
  assert.equal(tot.xml, '0.25')
  assert.equal(tot.oficial, '0.26')
})

test('CST incompatível com cClassTrib e base oficial diferente', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-cst-invalido.xml'))
  const oficial = resposta(
    [
      objeto(1, {
        cst: '200',
        cClassTrib: '000001',
        vBc: 100,
        pUf: 0.1,
        vUf: 0.1,
        pMun: 0,
        vMun: 0,
        vIbs: 0.1,
        pCbs: 0.9,
        vCbs: 0.9,
      }),
    ],
    { vBc: 100, vUf: 0.1, vMun: 0, vIbs: 0.1, vCbs: 0.9 }
  )
  const cmp = comparar.compararNotaComOficial(nota, oficial, new Map([[1, { baseRG: 90, avisos: [] }]]))
  assert.ok(cmp.itens[0].divergencias.some((d) => d.codigo === 'cst' && d.campo === 'CST'))
  assert.ok(cmp.itens[0].divergencias.some((d) => d.codigo === 'cclasstrib'))
  assert.ok(cmp.itens[0].divergencias.some((d) => d.codigo === 'base' && d.campo === 'vBC'))
})

test('item recusado pela calculadora vira divergência de entrada', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  const oficial = {
    objetos: [
      {
        nObj: 1,
        estadoItem: 'INCONSISTENCIA_ENTRADA',
        erros: [{ code: 'REG-011', title: 'NCM não vinculada', detail: 'exemplo sintético' }],
      },
    ],
    total: { tribCalc: { IBSCBSTot: {} } },
  }
  const cmp = comparar.compararNotaComOficial(nota, oficial, new Map())
  assert.ok(cmp.itens[0].divergencias.some((d) => d.codigo === 'entrada' && d.oficial === 'INCONSISTENCIA_ENTRADA'))
})

test('lote com e sem divergência chama a calculadora e grava o xlsx', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'efis-rtc-'))
  fs.copyFileSync(path.join(FIX, 'nfe-55-ok.xml'), path.join(dir, 'ok.xml'))
  fs.copyFileSync(path.join(FIX, 'nfce-65-valor-errado.xml'), path.join(dir, 'ruim.xml'))
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { body: { baseRG: 100, avisos: [] } },
    [`POST ${URL}/observabilidade/regime-geral`]: { body: espelhoNotaOk() },
  })
  const r = await lote.validarPastaIbsCbsOficial(dir, { fetchImpl, env: envUrl() })
  assert.equal(r.disponivel, true)
  assert.equal(r.comparado, true)
  assert.equal(r.resumo.notas, 2)
  const ok = r.notas.find((n) => n.arquivo === 'ok.xml')
  const ruim = r.notas.find((n) => n.arquivo === 'ruim.xml')
  assert.equal(ok.itens[0].divergencias.length, 0)
  assert.ok(ruim.itens[0].divergencias.some((d) => d.codigo === 'valor'))
  assert.ok(r.arquivoXlsx && fs.existsSync(r.arquivoXlsx))
})

test('calculadora fora do ar degrada com mensagem clara e não finge conferência', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'efis-rtc-off-'))
  fs.copyFileSync(path.join(FIX, 'nfe-55-ok.xml'), path.join(dir, 'ok.xml'))
  const fetchImpl = async () => {
    throw new Error('connect ECONNREFUSED 127.0.0.1:8080')
  }
  const r = await lote.validarPastaIbsCbsOficial(dir, { fetchImpl, env: envUrl() })
  assert.equal(r.disponivel, false)
  assert.equal(r.comparado, false)
  assert.equal(r.notas.length, 0)
  assert.match(r.mensagem, /não respondeu/)
  assert.match(r.mensagem, /8080/)
  assert.equal(fs.existsSync(path.join(dir, 'validacao_ibs_cbs_oficial.xlsx')), false)
})

test('vII do XML entra na base enviada à calculadora', () => {
  const xml = ler('nfe-55-ok.xml').replace(
    '</imposto>',
    '<II><vBC>100.00</vBC><vII>20.00</vII></II></imposto>'
  )
  const nota = analise.analisarXmlIbsCbs(xml)
  assert.equal(nota.itens[0].componentes.vII, 20)
  assert.equal(nota.itens[0].componentes.vProd, 100)
  const corpo = analise.montarBaseUnificada(nota, nota.itens[0])
  assert.equal(corpo.vII, 20)
  assert.equal(corpo.vProd, 100)
})

test('objeto oficial só casa pelo número do item', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  const item = nota.itens[0]
  const sintetica = { ...nota, itens: [item, { ...item, numero: 2 }] }
  const oficial = resposta(
    [objeto(2, { vBc: 100, pUf: 0.1, vUf: 0.1, pMun: 0, vMun: 0, vIbs: 0.1, pCbs: 0.9, vCbs: 0.9 })],
    { vBc: 100, vUf: 0.1, vMun: 0, vIbs: 0.1, vCbs: 0.9 }
  )
  const cmp = comparar.compararNotaComOficial(sintetica, oficial, new Map())
  assert.match(cmp.itens[0].avisos.join(' '), /não devolveu/)
  assert.equal(cmp.itens[0].divergencias.some((d) => d.campo === 'vCBS'), false)
  assert.equal(cmp.itens[1].avisos.length, 0)
})

test('item sem cClassTrib não é marcado como conferido', async () => {
  const xml = ler('nfe-55-ok.xml').replace(/<cClassTrib>000001<\/cClassTrib>/, '')
  let chamadas = 0
  const fetchImpl = async () => {
    chamadas += 1
    return { ok: true, status: 200, text: async () => '{}' }
  }
  const r = await lote.validarXmlIbsCbsOficial(xml, 'sem-class.xml', { fetchImpl, env: envUrl() })
  assert.equal(chamadas, 0)
  assert.equal(r.comparado, false)
  assert.match(r.erros.join(' '), /cClassTrib/)
})

test('corpo vazio da calculadora não vira conferência limpa', async () => {
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { body: { baseRG: 100, avisos: [] } },
    [`POST ${URL}/observabilidade/regime-geral`]: { status: 200, body: '' },
  })
  const r = await lote.validarXmlIbsCbsOficial(ler('nfe-55-ok.xml'), 'ok.xml', { fetchImpl, env: envUrl() })
  assert.equal(r.comparado, false)
  assert.match(r.erros.join(' '), /corpo vazio|HTTP/)
})

test('HTTP 400 na base fica visível e a nota não fica limpa', async () => {
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { status: 400, body: 'entrada invalida' },
    [`POST ${URL}/observabilidade/regime-geral`]: { body: espelhoNotaOk() },
  })
  const r = await lote.validarXmlIbsCbsOficial(ler('nfe-55-ok.xml'), 'ok.xml', { fetchImpl, env: envUrl() })
  assert.equal(r.comparado, false)
  assert.match(r.erros.join(' '), /HTTP 400/)
  assert.equal(r.itens[0].divergencias.length, 0)
})

test('falha ao ler um XML do lote não vira queda da calculadora', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'efis-rtc-leitura-'))
  fs.copyFileSync(path.join(FIX, 'nfe-55-ok.xml'), path.join(dir, 'a.xml'))
  fs.copyFileSync(path.join(FIX, 'nfe-55-ok.xml'), path.join(dir, 'b.xml'))
  const segundo = fs.readdirSync(dir).filter((n) => n.endsWith('.xml'))[1]
  let apagou = false
  const fetchImpl = async (url, init) => {
    const metodo = (init && init.method) || 'GET'
    if (metodo === 'GET') return { ok: true, status: 404, text: async () => '' }
    if (String(url).includes('observabilidade') && !apagou) {
      apagou = true
      fs.unlinkSync(path.join(dir, segundo))
    }
    const body = String(url).includes('base-calculo')
      ? { baseRG: 100, avisos: [] }
      : espelhoNotaOk()
    return { ok: true, status: 200, text: async () => JSON.stringify(body) }
  }
  const r = await lote.validarPastaIbsCbsOficial(dir, { fetchImpl, env: envUrl() })
  assert.equal(r.disponivel, true)
  assert.equal(r.comparado, false)
  assert.equal(r.notas.length, 2)
  assert.match(r.notas.map((n) => n.erros.join(' ')).join(' '), /Não foi possível ler/)
  assert.equal(r.mensagem.includes('não respondeu'), false)
  assert.ok(r.arquivoXlsx && fs.existsSync(r.arquivoXlsx))
})

test('queda no meio do corpo da resposta é indisponibilidade da calculadora', async () => {
  const fetchImpl = async (url, init) => {
    const metodo = (init && init.method) || 'GET'
    if (metodo === 'GET') return { ok: true, status: 200, text: async () => '' }
    if (String(url).includes('base-calculo')) {
      return { ok: true, status: 200, text: async () => JSON.stringify({ baseRG: 100, avisos: [] }) }
    }
    return {
      ok: true,
      status: 200,
      text: async () => {
        throw new Error('socket hang up')
      },
    }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'efis-rtc-corpo-'))
  fs.copyFileSync(path.join(FIX, 'nfe-55-ok.xml'), path.join(dir, 'ok.xml'))
  const r = await lote.validarPastaIbsCbsOficial(dir, { fetchImpl, env: envUrl() })
  assert.equal(r.disponivel, false)
  assert.match(r.mensagem, /não respondeu/)
  assert.match(r.mensagem, /socket hang up/)
})

test('item recusado não ganha erro separado de totais ausentes', async () => {
  const xml = fs.readFileSync(
    path.join(__dirname, '..', 'exemplos', 'ibs-cbs', 'nfe-55-com-divergencia-cst.xml'),
    'utf8'
  )
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { body: { baseRG: 100, avisos: [] } },
    [`POST ${URL}/observabilidade/regime-geral`]: {
      body: {
        objetos: [
          {
            nObj: 1,
            estadoItem: 'INCONSISTENCIA_ENTRADA',
            erros: [{ code: 'REG-006', title: 'CST incompatível com cClassTrib', detail: 'exemplo' }],
          },
        ],
      },
    },
  })
  const r = await lote.validarXmlIbsCbsOficial(xml, 'nfe-55-com-divergencia-cst.xml', {
    fetchImpl,
    env: envUrl(),
  })
  assert.equal(r.comparado, false)
  assert.equal(r.erros.some((e) => /IBSCBSTot/.test(e)), false)
  const entrada = r.itens[0].divergencias.find((d) => d.codigo === 'entrada')
  assert.ok(entrada)
  assert.match(entrada.detalhe, /REG-006/)
})

test('totais ausentes continuam erro quando o item foi calculado', async () => {
  const oficial = espelhoNotaOk()
  delete oficial.total
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { body: { baseRG: 100, avisos: [] } },
    [`POST ${URL}/observabilidade/regime-geral`]: { body: oficial },
  })
  const r = await lote.validarXmlIbsCbsOficial(ler('nfe-55-ok.xml'), 'ok.xml', { fetchImpl, env: envUrl() })
  assert.equal(r.comparado, false)
  assert.match(r.erros.join(' '), /IBSCBSTot/)
})

test('cálculo simulado não fica conferido mesmo com valores iguais', async () => {
  const oficial = espelhoNotaOk()
  oficial.objetos[0].estadoItem = 'CALCULO_SIMULADO'
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { body: { baseRG: 100, avisos: [] } },
    [`POST ${URL}/observabilidade/regime-geral`]: { body: oficial },
  })
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  const op2027 = analise.montarOperacaoRtc({ ...nota, ano: 2027 })
  assert.equal(op2027.itens[0].aliquotasNominais.cbs, 0.9)
  const r = await lote.validarXmlIbsCbsOficial(ler('nfe-55-ok.xml'), 'ok.xml', { fetchImpl, env: envUrl() })
  assert.equal(r.comparado, false)
  assert.match(r.itens[0].avisos.join(' '), /cálculo simulado/)
  assert.match(r.itens[0].avisos.join(' '), /XML/)
  assert.equal(
    r.itens[0].divergencias.some((d) => d.codigo === 'aliquota'),
    false
  )
})

test('item com ISSQN pede natureza SERVICO e mercadoria continua BEM', () => {
  const nota = analise.analisarXmlIbsCbs(ler('nfe-55-ok.xml'))
  assert.equal(analise.montarBaseUnificada(nota, nota.itens[0]).natureza, 'BEM')
  const servico = {
    ...nota.itens[0],
    componentes: { ...nota.itens[0].componentes, vISSQN: 5 },
  }
  const base = analise.montarBaseUnificada(nota, servico)
  assert.equal(base.natureza, 'SERVICO')
  assert.equal(base.vISSQN, 5)
})

test('item recusado não gera divergência de totais quando a calculadora devolve IBSCBSTot', async () => {
  const fetchImpl = fetchRoteado({
    [`GET ${URL}`]: { status: 404, body: '' },
    [`POST ${URL}/base-calculo/base-calculo-unificada`]: { body: { baseRG: 100, avisos: [] } },
    [`POST ${URL}/observabilidade/regime-geral`]: {
      body: {
        objetos: [
          {
            nObj: 1,
            estadoItem: 'INCONSISTENCIA_ENTRADA',
            erros: [{ code: 'REG-006', title: 'recusa', detail: 'exemplo' }],
          },
        ],
        total: {
          tribCalc: {
            IBSCBSTot: {
              vBCIBSCBS: '0',
              gIBS: { gIBSUF: { vIBSUF: '0' }, gIBSMun: { vIBSMun: '0' }, vIBS: '0' },
              gCBS: { vCBS: '0' },
            },
          },
        },
      },
    },
  })
  const r = await lote.validarXmlIbsCbsOficial(ler('nfe-55-ok.xml'), 'ok.xml', { fetchImpl, env: envUrl() })
  assert.equal(r.comparado, false)
  assert.equal(r.totais.length, 0)
  assert.ok(r.itens[0].divergencias.some((d) => d.codigo === 'entrada'))
})
