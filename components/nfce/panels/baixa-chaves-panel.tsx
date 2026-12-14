'use client'

import { useEffect, useState } from 'react'
import type { ToastVariant } from '@/types/nfce-app'
import { useIsElectron } from '@/hooks/useIsElectron'

type ItemBaixa = {
  cnpj: string
  chave: string
  status: string
  cStat?: string
  mensagem: string
  caminho?: string
}

type ResultadoBaixa = {
  ok: boolean
  modo: string
  mensagem?: string
  errosLista: string[]
  itens: ItemBaixa[]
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

const EXEMPLO = `11222333000181
35260111222333000181550010000000011000000011
35260111222333000181550010000000011000000137
35260111222333000181550010000000011000000022
35260111222333000181650010000000021000000028`

const ROTULO: Record<string, string> = {
  baixado: 'baixado',
  ja_existia: 'já estava na pasta',
  nao_encontrado: 'não encontrado (137)',
  bloqueado: 'bloqueado (656)',
  adiado: 'adiado (espera de 1 h)',
  nao_suportado: 'NFC-e não suportada',
  invalida: 'chave inválida',
  erro: 'erro',
}

export function BaixaChavesPanel({
  showToast,
}: {
  showToast: (variant: ToastVariant, message: string) => void
}) {
  const { isElectron, isMounted } = useIsElectron()
  const [pasta, setPasta] = useState('')
  const [cUFAutor, setCUFAutor] = useState('35')
  const [texto, setTexto] = useState('')
  const [modo, setModo] = useState('simulacao')
  const [certificado, setCertificado] = useState(false)
  const [intervalo, setIntervalo] = useState(2000)
  const [ocupado, setOcupado] = useState(false)
  const [formAberto, setFormAberto] = useState(true)
  const [resultado, setResultado] = useState<ResultadoBaixa | null>(null)

  useEffect(() => {
    if (!isElectron) return
    let ativo = true
    window.electron.nfe
      .baixaChavesStatus()
      .then((s) => {
        if (!ativo) return
        setModo(s.modo)
        setCertificado(s.certificadoInformado)
        setIntervalo(s.intervaloMs)
      })
      .catch(() => {
        if (!ativo) return
        setModo('simulacao')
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
    if (escolhida) setPasta(escolhida)
  }

  async function baixar() {
    if (!isElectron) {
      showToast('info', 'A baixa roda na janela do Electron.')
      return
    }
    if (!pasta.trim()) {
      showToast('erro', 'Informe a pasta onde os XMLs serão gravados.')
      return
    }
    setOcupado(true)
    setResultado(null)
    try {
      const r = await window.electron.nfe.baixaChaves({
        pastaRaiz: pasta.trim(),
        texto,
        cUFAutor,
      })
      setResultado(r)
      setModo(r.modo)
      if (!r.ok) {
        showToast('erro', r.mensagem || 'Não foi possível baixar.')
        return
      }
      setFormAberto(false)
      showToast(
        'ok',
        `${r.resumo.baixados} XML(s) gravados, ${r.resumo.adiados} adiado(s), ${r.resumo.naoSuportados} NFC-e não suportada(s).`
      )
    } catch (err) {
      showToast('erro', err instanceof Error ? err.message : 'Erro na fila de baixa.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="fade-in flex flex-col h-full min-h-0">
      <div className={`shrink-0 border-b border-[var(--border)] ${formAberto ? 'p-6 pb-4' : 'px-6 py-3'}`}>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 className="text-xl font-semibold text-[var(--text-primary)]">Baixa de XML por lista de chaves</h2>
          {!formAberto && (
            <button
              type="button"
              onClick={() => setFormAberto(true)}
              className="px-4 py-2 rounded text-sm font-semibold no-drag bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)]"
            >
              Editar lista
            </button>
          )}
        </div>
        {!formAberto && (
          <p className="text-xs text-[var(--text-secondary)]">
            Modo <span className="font-mono text-[var(--text-primary)]">{modo}</span>
            {pasta ? (
              <>
                {' '}
                · pasta <span className="font-mono break-all">{pasta}</span>
              </>
            ) : null}
            . NFC-e (modelo 65) não entra nesta fila.
          </p>
        )}
        {formAberto && (
          <>
        <p className="text-sm text-[var(--text-secondary)] mb-3">
          Para cada empresa, consulta a NF-e (modelo 55) pela chave no NFeDistribuicaoDFe (
          <span className="font-mono">consChNFe</span>) e grava o XML em{' '}
          <span className="font-mono">pasta/CNPJ/ano/mês</span>. A fila espera no mínimo {intervalo} ms entre
          consultas e, depois de cStat 137 ou 656, não chama a SEFAZ de novo para aquele CNPJ por 1 hora.
        </p>

        <div
          role="note"
          className="rounded border border-[var(--border)] bg-[var(--bg-raised)] px-3 py-2 mb-4 text-sm text-[var(--text-secondary)]"
        >
          <p className="font-semibold text-[var(--text-primary)] mb-1">NFC-e (modelo 65) não é suportada aqui</p>
          <p>
            Não existe distribuição nacional de NFC-e por chave. Só São Paulo tem o SAE-NFC-e, e só com o e-CNPJ do
            titular, nos últimos 100 dias — isso continua nas abas Listagem e Download XML do módulo NFC-e. Nos
            outros estados o XML vem do sistema emissor. Uma chave 65 nesta lista fica marcada como não suportada e
            não é enviada à SEFAZ.
          </p>
        </div>

        {isMounted && !isElectron && (
          <p className="text-sm mb-3 rounded border border-[var(--border)] bg-[var(--bg-raised)] px-3 py-2 text-[var(--text-secondary)]">
            Esta tela abre no navegador só para leitura. A fila roda na janela do Electron aberta por{' '}
            <span className="font-mono">npm run dev</span>.
          </p>
        )}

        <p className="text-xs text-[var(--text-secondary)] mb-3">
          Modo: <span className="font-mono text-[var(--text-primary)]">{modo}</span>
          {modo === 'simulacao'
            ? ' — não usa certificado nem chama a SEFAZ. Chave terminada em 137 ou 656 simula esses retornos.'
            : certificado
              ? ' — o certificado A1 vem de EFIS_A1_PFX_PATH e EFIS_A1_SENHA. A senha não aparece nesta tela.'
              : ' — faltam EFIS_A1_PFX_PATH e EFIS_A1_SENHA. A senha fica só no ambiente.'}
        </p>

        <label className="block text-xs text-[var(--text-muted)] mb-1" htmlFor="pasta-baixa-chaves">
          Pasta raiz
        </label>
        <div className="flex gap-3 mb-3">
          <input
            id="pasta-baixa-chaves"
            value={pasta}
            onChange={(e) => setPasta(e.target.value)}
            placeholder="ex.: /caminho/xmls-nfe"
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

        <label className="block text-xs text-[var(--text-muted)] mb-1" htmlFor="cuf-baixa">
          cUF do autor (IBGE, 2 dígitos)
        </label>
        <input
          id="cuf-baixa"
          value={cUFAutor}
          onChange={(e) => setCUFAutor(e.target.value.replace(/\D/g, '').slice(0, 2))}
          className="w-24 px-3 py-2 mb-3 rounded text-sm font-mono bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)]"
          disabled={ocupado}
        />

        <label className="block text-xs text-[var(--text-muted)] mb-1" htmlFor="lista-chaves">
          Lista por empresa
        </label>
        <textarea
          id="lista-chaves"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          rows={8}
          placeholder={EXEMPLO}
          spellCheck={false}
          className="w-full px-3 py-2 rounded text-xs font-mono bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)]"
          disabled={ocupado}
        />
        <p className="text-[11px] text-[var(--text-muted)] mt-1 mb-3">
          Cada bloco começa com o CNPJ (14 dígitos). As linhas de baixo são as chaves. Há um exemplo em{' '}
          <span className="font-mono">exemplos/baixa-chaves/lista.txt</span>.
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => setTexto(EXEMPLO)}
            className="px-4 py-2.5 rounded text-sm font-semibold no-drag bg-[var(--bg-raised)] border border-[var(--border)] text-[var(--text-primary)]"
            disabled={ocupado}
          >
            Colar exemplo
          </button>
          <button
            type="button"
            onClick={() => void baixar()}
            disabled={ocupado || !pasta.trim() || !texto.trim()}
            className="px-5 py-2.5 rounded text-sm font-semibold no-drag bg-[var(--teal-glow)] border border-[var(--teal-dim)] text-[var(--teal)] disabled:opacity-60"
          >
            {ocupado ? 'Consultando…' : 'Baixar lista'}
          </button>
        </div>
          </>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-6 space-y-3">
        {resultado && !resultado.ok && resultado.mensagem && (
          <div role="alert" className="rounded border border-[var(--border)] bg-[var(--bg-raised)] p-3 text-sm">
            {resultado.mensagem}
          </div>
        )}
        {resultado?.ok && (
          <div className="rounded border border-[var(--border)] bg-[var(--bg-raised)] p-3 text-xs text-[var(--text-secondary)]">
            {resultado.resumo.baixados} baixado(s), {resultado.resumo.jaExistiam} já na pasta,{' '}
            {resultado.resumo.naoEncontrados} com cStat 137, {resultado.resumo.bloqueados} com cStat 656,{' '}
            {resultado.resumo.adiados} adiado(s), {resultado.resumo.naoSuportados} NFC-e não suportada(s),{' '}
            {resultado.resumo.erros} erro(s).
          </div>
        )}
        {resultado?.errosLista.map((erro) => (
          <p key={erro} className="text-xs text-[var(--text-secondary)]">
            {erro}
          </p>
        ))}
        {resultado?.itens.map((item, i) => (
          <div key={`${item.chave}-${i}`} className="rounded border border-[var(--border)] bg-[var(--bg-surface)] p-3">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              {ROTULO[item.status] || item.status}
              {item.cStat ? ` · cStat ${item.cStat}` : ''}
            </p>
            <p className="text-[11px] font-mono text-[var(--text-muted)] break-all">
              {item.cnpj} · {item.chave || '—'}
            </p>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{item.mensagem}</p>
            {item.caminho && <p className="text-[11px] font-mono mt-1 break-all">{item.caminho}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}
