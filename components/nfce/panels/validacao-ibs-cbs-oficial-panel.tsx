'use client'

import { useEffect, useState } from 'react'
import type { ToastVariant } from '@/types/nfce-app'
import { useIsElectron } from '@/hooks/useIsElectron'

type Divergencia = {
  codigo: string
  campo: string
  xml: string
  oficial: string
  detalhe: string
}

type NotaOficial = {
  arquivo: string
  comparado: boolean
  chave: string
  modelo: string
  itens: Array<{
    numero: number
    cstXml: string
    cClassTribXml: string
    divergencias: Divergencia[]
    avisos: string[]
  }>
  totais: Divergencia[]
  erros: string[]
  avisos: string[]
}

type ResultadoOficial = {
  disponivel: boolean
  comparado: boolean
  url: string
  mensagem?: string
  arquivoXlsx?: string
  notas: NotaOficial[]
  resumo: {
    notas: number
    itens: number
    divergencias: number
    notasComDivergencia: number
  }
}

export function ValidacaoIbsCbsOficialPanel({
  showToast,
}: {
  showToast: (variant: ToastVariant, message: string) => void
}) {
  const { isElectron, isMounted } = useIsElectron()
  const [pasta, setPasta] = useState('')
  const [statusUrl, setStatusUrl] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [statusOk, setStatusOk] = useState<boolean | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [resultado, setResultado] = useState<ResultadoOficial | null>(null)

  useEffect(() => {
    if (!isElectron) return
    let ativo = true
    window.electron.relatorio
      .statusCalculadoraRtc()
      .then((s) => {
        if (!ativo) return
        setStatusUrl(s.url)
        setStatusMsg(s.mensagem)
        setStatusOk(s.disponivel)
      })
      .catch(() => {
        if (!ativo) return
        setStatusOk(false)
        setStatusMsg('Não foi possível consultar o endereço da calculadora.')
      })
    return () => {
      ativo = false
    }
  }, [isElectron])

  async function selecionarPasta() {
    if (!isElectron) {
      showToast('info', 'A escolha de pasta abre na janela do Electron (npm run dev).')
      return
    }
    const escolhida = await window.electron.fs.selecionarPasta()
    if (escolhida) {
      setPasta(escolhida)
      setResultado(null)
    }
  }

  async function verificar() {
    if (!isElectron) {
      showToast('info', 'A consulta à calculadora roda na janela do Electron.')
      return
    }
    setOcupado(true)
    try {
      const s = await window.electron.relatorio.statusCalculadoraRtc()
      setStatusUrl(s.url)
      setStatusMsg(s.mensagem)
      setStatusOk(s.disponivel)
      showToast(s.disponivel ? 'ok' : 'erro', s.mensagem)
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Falha ao consultar a calculadora.'
      setStatusOk(false)
      setStatusMsg(mensagem)
      showToast('erro', mensagem)
    } finally {
      setOcupado(false)
    }
  }

  async function validar() {
    if (!isElectron) {
      showToast('info', 'A validação grava o relatório na janela do Electron.')
      return
    }
    if (!pasta.trim()) {
      showToast('erro', 'Informe a pasta com os XMLs de NF-e e NFC-e.')
      return
    }
    setOcupado(true)
    setResultado(null)
    try {
      const r = await window.electron.relatorio.validarIbsCbsOficial(pasta.trim())
      setResultado(r)
      setStatusUrl(r.url)
      setStatusOk(r.disponivel)
      setStatusMsg(
        r.mensagem ||
          (r.disponivel
            ? 'Conferência concluída com a calculadora oficial.'
            : 'Calculadora oficial indisponível.')
      )
      if (!r.disponivel) {
        showToast('erro', r.mensagem || 'Calculadora oficial indisponível.')
        return
      }
      if (!r.comparado) {
        showToast('erro', r.mensagem || 'A conferência oficial não foi concluída.')
        return
      }
      showToast(
        'ok',
        `${r.resumo.notas} nota(s), ${r.resumo.divergencias} divergência(s) em relação ao cálculo oficial.`
      )
    } catch (err) {
      showToast('erro', err instanceof Error ? err.message : 'Erro ao validar o lote.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="fade-in flex flex-col h-full">
      <div className="p-6 pb-4 border-b border-[var(--border)]">
        <h2 className="text-xl font-semibold mb-2 text-[var(--text-primary)]">
          Validação IBS/CBS com a calculadora oficial
        </h2>
        <p className="text-sm text-[var(--text-secondary)] mb-4">
          Importe uma pasta de XMLs de NF-e (modelo 55) e NFC-e (modelo 65). O eFis envia cada item à
          calculadora da Receita e mostra, por nota e por item, o que diverge em CST, cClassTrib, base,
          alíquotas, valores e nos totais <span className="font-mono">IBSCBSTot</span>. A conferência
          embarcada (aba Relatório) continua disponível e não substitui este serviço.
        </p>

        {isMounted && !isElectron && (
          <p className="text-sm mb-3 rounded border border-[var(--border)] bg-[var(--bg-raised)] px-3 py-2 text-[var(--text-secondary)]">
            Esta tela abre no navegador só para leitura. Para validar o lote, use a janela do Electron
            aberta por <span className="font-mono">npm run dev</span>.
          </p>
        )}

        <div
          className="rounded border border-[var(--border)] bg-[var(--bg-raised)] px-3 py-2 mb-4 text-xs text-[var(--text-secondary)]"
          role="status"
        >
          <p>
            Serviço:{' '}
            <span className="font-mono text-[var(--text-primary)]">
              {statusUrl || 'http://127.0.0.1:8080/api/calculadora'}
            </span>
            {statusOk === true && <span className="ml-2 text-[var(--teal)]">acessível</span>}
            {statusOk === false && <span className="ml-2">indisponível</span>}
          </p>
          {statusMsg && <p className="mt-1">{statusMsg}</p>}
          <p className="mt-1 text-[var(--text-muted)]">
            Endereço em <span className="font-mono">EFIS_CALCULADORA_RTC_URL</span> (arquivo{' '}
            <span className="font-mono">.env</span> na raiz, ou o ambiente). Sem a calculadora, a
            conferência oficial para e explica o motivo — não usa um cálculo substituto.
          </p>
        </div>

        <label className="block text-xs text-[var(--text-muted)] mb-1" htmlFor="pasta-ibs-oficial">
          Pasta dos XMLs
        </label>
        <div className="flex gap-3">
          <input
            id="pasta-ibs-oficial"
            value={pasta}
            onChange={(e) => {
              setPasta(e.target.value)
              setResultado(null)
            }}
            placeholder="ex.: /caminho/Escrituracao-Fiscal/exemplos/ibs-cbs"
            className="flex-1 px-3 py-2 rounded text-sm font-mono bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)]"
            disabled={ocupado}
          />
          <button
            type="button"
            onClick={() => void selecionarPasta()}
            className="px-4 py-2 rounded text-sm font-semibold no-drag bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)]"
            disabled={ocupado}
          >
            Selecionar
          </button>
        </div>
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            onClick={() => void verificar()}
            disabled={ocupado}
            className="px-4 py-2.5 rounded text-sm font-semibold no-drag bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)] disabled:opacity-60"
          >
            Verificar calculadora
          </button>
          <button
            type="button"
            onClick={() => void validar()}
            disabled={ocupado || !pasta.trim()}
            className="px-5 py-2.5 rounded text-sm font-semibold no-drag bg-[var(--teal-glow)] border border-[var(--teal-dim)] text-[var(--teal)] disabled:opacity-60"
          >
            {ocupado ? 'Validando…' : 'Validar lote'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6 space-y-4">
        <p className="text-xs text-[var(--text-muted)]">
          Itens com redução ou regime específico podem gerar alerta quando o XML não traz o benefício.
          O Simples Nacional não entra nesta conferência. Os XMLs de exemplo estão em{' '}
          <span className="font-mono">exemplos/ibs-cbs</span> (CNPJ fictício).
        </p>

        {resultado && !resultado.disponivel && (
          <div
            role="alert"
            className="rounded border border-[var(--border)] bg-[var(--bg-raised)] p-3 text-sm text-[var(--text-primary)]"
          >
            {resultado.mensagem}
          </div>
        )}

        {resultado && resultado.disponivel && (
          <div className="rounded border border-[var(--border)] bg-[var(--bg-raised)] p-3 text-xs text-[var(--text-secondary)] space-y-1">
            <p>
              {resultado.resumo.notas} nota(s), {resultado.resumo.itens} item(ns),{' '}
              <span className="font-semibold text-[var(--text-primary)]">
                {resultado.resumo.divergencias}
              </span>{' '}
              divergência(s) em {resultado.resumo.notasComDivergencia} nota(s).
            </p>
            {resultado.arquivoXlsx && (
              <p>
                Planilha:{' '}
                <span className="font-mono text-[var(--text-primary)]">{resultado.arquivoXlsx}</span>
              </p>
            )}
            {resultado.mensagem && <p>{resultado.mensagem}</p>}
          </div>
        )}

        {resultado?.notas.map((nota) => (
          <section
            key={`${nota.arquivo}-${nota.chave}`}
            className="rounded border border-[var(--border)] bg-[var(--bg-surface)] p-3"
          >
            <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
              Modelo {nota.modelo || '—'} · {nota.arquivo}
            </h3>
            <p className="text-xs font-mono text-[var(--text-muted)] mb-2 break-all">
              {nota.chave || 'sem chave'}
            </p>
            {nota.erros.map((erro) => (
              <p key={erro} className="text-xs text-[var(--text-secondary)] mb-2">
                {erro}
              </p>
            ))}
            {nota.avisos.map((aviso) => (
              <p key={aviso} className="text-xs text-[var(--text-muted)] mb-2">
                {aviso}
              </p>
            ))}
            {nota.itens.map((item) => {
              const semDivergencia =
                nota.comparado && item.divergencias.length === 0 && item.avisos.length === 0
              return (
              <div key={item.numero} className="mb-3">
                <p className="text-xs text-[var(--text-secondary)] mb-1">
                  Item {item.numero} · CST {item.cstXml || '—'} · cClassTrib {item.cClassTribXml || '—'}
                  {semDivergencia ? ' · sem divergência' : ''}
                  {!semDivergencia && item.divergencias.length === 0 ? ' · conferência incompleta' : ''}
                </p>
                {item.avisos.map((aviso) => (
                  <p key={aviso} className="text-xs text-[var(--text-muted)] mb-1">
                    {aviso}
                  </p>
                ))}
                {item.divergencias.length > 0 && (
                  <div className="overflow-auto rounded border border-[var(--border)]">
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--bg-raised)] text-[var(--text-muted)]">
                        <tr>
                          <th className="text-left px-2 py-1 font-medium">Campo</th>
                          <th className="text-left px-2 py-1 font-medium">No XML</th>
                          <th className="text-left px-2 py-1 font-medium">Cálculo oficial</th>
                          <th className="text-left px-2 py-1 font-medium">Detalhe</th>
                        </tr>
                      </thead>
                      <tbody>
                        {item.divergencias.map((d, i) => (
                          <tr key={`${d.campo}-${i}`} className="border-t border-[var(--border)]">
                            <td className="px-2 py-1 font-mono text-[var(--text-primary)]">{d.campo}</td>
                            <td className="px-2 py-1 font-mono">{d.xml}</td>
                            <td className="px-2 py-1 font-mono">{d.oficial}</td>
                            <td className="px-2 py-1 text-[var(--text-secondary)]">{d.detalhe}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              )
            })}
            {nota.totais.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[var(--text-primary)] mb-1">Totais IBSCBSTot</p>
                <div className="overflow-auto rounded border border-[var(--border)]">
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--bg-raised)] text-[var(--text-muted)]">
                      <tr>
                        <th className="text-left px-2 py-1 font-medium">Campo</th>
                        <th className="text-left px-2 py-1 font-medium">No XML</th>
                        <th className="text-left px-2 py-1 font-medium">Cálculo oficial</th>
                        <th className="text-left px-2 py-1 font-medium">Detalhe</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nota.totais.map((d, i) => (
                        <tr key={`${d.campo}-${i}`} className="border-t border-[var(--border)]">
                          <td className="px-2 py-1 font-mono text-[var(--text-primary)]">{d.campo}</td>
                          <td className="px-2 py-1 font-mono">{d.xml}</td>
                          <td className="px-2 py-1 font-mono">{d.oficial}</td>
                          <td className="px-2 py-1 text-[var(--text-secondary)]">{d.detalhe}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
