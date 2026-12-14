import { contextBridge, ipcRenderer } from 'electron'
import type { ConfigCert } from './sefaz'

contextBridge.exposeInMainWorld('electron', {

  cert: {
    // Lê todos os certificados com chave privada do repositório do sistema (Windows/macOS)
    listarSistema: () =>
      ipcRenderer.invoke('cert:listar-sistema'),

    // Testa se o certificado do store pode ser exportado com a senha fornecida
    testarStore: (thumbprint: string, senha: string) =>
      ipcRenderer.invoke('cert:testar-store', thumbprint, senha),

    // Seleção manual de arquivo .pfx
    selecionarArquivo: () =>
      ipcRenderer.invoke('cert:selecionar-arquivo'),

    salvarConfig: (config: {
      pfxPath: string
      thumbprint?: string
      origemStore: boolean
      ambiente: 'producao'
    }) => ipcRenderer.invoke('cert:salvar-config', config),

    carregarConfig: () =>
      ipcRenderer.invoke('cert:carregar-config'),

    testar: (pfxPath: string, senha: string) =>
      ipcRenderer.invoke('cert:testar', pfxPath, senha),
  },

  sefaz: {
    listarChaves: (
      config: ConfigCert & { thumbprint?: string },
      dataInicial: string,
      dataFinal: string | undefined,
      paginacaoAuto: boolean
    ) => ipcRenderer.invoke('sefaz:listar-chaves', config, dataInicial, dataFinal, paginacaoAuto),
    cancelarListagem: () => ipcRenderer.invoke('sefaz:cancelar-listagem') as Promise<boolean>,

    downloadXml: (config: ConfigCert & { thumbprint?: string }, chave: string) =>
      ipcRenderer.invoke('sefaz:download-xml', config, chave),

    downloadLote: (config: ConfigCert & { thumbprint?: string }, chaves: string[], pastaSaida: string) =>
      ipcRenderer.invoke('sefaz:download-lote', config, chaves, pastaSaida),

    downloadLoteRelatorio: (
      config: ConfigCert & { thumbprint?: string },
      chaves: string[],
      pastaSaida: string,
      relatorioModo: 'agora' | 'depois' | 'nenhum'
    ) =>
      ipcRenderer.invoke('sefaz:download-lote', config, chaves, pastaSaida, relatorioModo),

    onProgressoListagem: (cb: (total: number) => void) => {
      ipcRenderer.on('sefaz:progresso-listagem', (_e, total) => cb(total))
      return () => ipcRenderer.removeAllListeners('sefaz:progresso-listagem')
    },

    onProgressoLote: (cb: (info: { atual: number; total: number; chave: string }) => void) => {
      ipcRenderer.on('sefaz:progresso-lote', (_e, info) => cb(info))
      return () => ipcRenderer.removeAllListeners('sefaz:progresso-lote')
    },
  },

  nfe: {
    distribuicaoDfe: (config: ConfigCert & { thumbprint?: string }, nfeDadosMsgXml: string) =>
      ipcRenderer.invoke('nfe:distribuicao-dfe', config, nfeDadosMsgXml),
    recepcaoEvento: (config: ConfigCert & { thumbprint?: string }, nfeDadosMsgXml: string) =>
      ipcRenderer.invoke('nfe:recepcao-evento', config, nfeDadosMsgXml),
    distDfeEstado: (pastaRaiz: string, cnpj14: string) =>
      ipcRenderer.invoke('nfe:dist-dfe-estado', pastaRaiz, cnpj14),
    syncDistDfe: (
      config: ConfigCert & { thumbprint?: string },
      opts: {
        pastaRaiz: string
        cnpj14: string
        cUFAutor: string
        reiniciarNsu: boolean
        filtroPapel?: 'todos' | 'emitente' | 'destinatario'
      }
    ) => ipcRenderer.invoke('nfe:sync-dist-dfe', config, opts),
    listarXmlsSalvos: (
      pastaRaiz: string,
      cnpj14: string,
      filtro?: { ano?: string; mes?: string }
    ) => ipcRenderer.invoke('nfe:listar-xmls-salvos', pastaRaiz, cnpj14, filtro),
    listarChavesSemProc: (pastaRaiz: string, cnpj14: string) =>
      ipcRenderer.invoke('nfe:listar-chaves-sem-proc', pastaRaiz, cnpj14),
    buscarProcFaltantes: (
      config: ConfigCert & { thumbprint?: string },
      opts: {
        pastaRaiz: string
        cnpj14: string
        tpAmb?: '1' | '2'
        ambienteEndpoint?: 'producao' | 'homologacao'
        maxConsultas?: number
      }
    ) => ipcRenderer.invoke('nfe:buscar-proc-faltantes', config, opts),
    onBuscarProcProgress: (cb: (p: {
      tipo: 'inicio' | 'chave' | 'concluido' | 'erro'
      chave?: string
      indice?: number
      total?: number
      mensagem?: string
      salvos?: number
      falhas?: number
      semProc?: number
    }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('nfe:buscar-proc-progress', fn)
      return () => ipcRenderer.removeListener('nfe:buscar-proc-progress', fn)
    },
    portalBaixar: (opts: { pastaRaiz: string; cnpj14: string; chaves?: string[] }) =>
      ipcRenderer.invoke('nfe:portal-baixar', opts),
    portalCancelar: () => ipcRenderer.invoke('nfe:portal-cancelar'),
    baixaChavesStatus: () => ipcRenderer.invoke('nfe:baixa-chaves-status'),
    baixaChaves: (opts: { pastaRaiz: string; texto: string; cUFAutor: string }) =>
      ipcRenderer.invoke('nfe:baixa-chaves', opts),
    onPortalProgress: (cb: (p: {
      tipo: 'inicio' | 'chave' | 'status' | 'concluido' | 'erro'
      chave?: string
      indice?: number
      total?: number
      mensagem?: string
      salvos?: number
      falhas?: number
    }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('nfe:portal-progress', fn)
      return () => ipcRenderer.removeListener('nfe:portal-progress', fn)
    },
    onSyncDistProgress: (cb: (p: {
      tipo: 'lote' | 'concluido' | 'erro'
      ultNSU?: string
      maxNSU?: string
      cStat?: string
      loteSalvos?: number
      loteIgnorados?: number
      loteFiltrados?: number
      totalSalvos?: number
      totalIgnorados?: number
      totalFiltrados?: number
      mensagem?: string
    }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('nfe:sync-dist-progress', fn)
      return () => ipcRenderer.removeListener('nfe:sync-dist-progress', fn)
    },
  },

  cte: {
    consultaSituacao: (
      config: ConfigCert & { thumbprint?: string },
      opts: { chCTe: string; tpAmb: '1' | '2'; ambienteEndpoint: 'producao' | 'homologacao' }
    ) => ipcRenderer.invoke('cte:consulta-situacao', config, opts),
    distribuicaoDfe: (config: ConfigCert & { thumbprint?: string }, cteDadosMsgXml: string) =>
      ipcRenderer.invoke('cte:distribuicao-dfe', config, cteDadosMsgXml),
    distDfeEstado: (pastaRaiz: string, cnpj14: string) =>
      ipcRenderer.invoke('cte:dist-dfe-estado', pastaRaiz, cnpj14),
    syncDistDfe: (
      config: ConfigCert & { thumbprint?: string },
      opts: {
        pastaRaiz: string
        cnpj14: string
        cUFAutor: string
        reiniciarNsu: boolean
        filtroPapel?: 'todos' | 'emitente' | 'destinatario'
      }
    ) => ipcRenderer.invoke('cte:sync-dist-dfe', config, opts),
    listarXmlsSalvos: (
      pastaRaiz: string,
      cnpj14: string,
      filtro?: { ano?: string; mes?: string }
    ) => ipcRenderer.invoke('cte:listar-xmls-salvos', pastaRaiz, cnpj14, filtro),
    listarChavesSemProc: (pastaRaiz: string, cnpj14: string) =>
      ipcRenderer.invoke('cte:listar-chaves-sem-proc', pastaRaiz, cnpj14),
    buscarProcFaltantes: (
      config: ConfigCert & { thumbprint?: string },
      opts: {
        pastaRaiz: string
        cnpj14: string
        tpAmb?: '1' | '2'
        ambienteEndpoint?: 'producao' | 'homologacao'
        maxConsultas?: number
      }
    ) => ipcRenderer.invoke('cte:buscar-proc-faltantes', config, opts),
    onBuscarProcProgress: (cb: (p: {
      tipo: 'inicio' | 'chave' | 'concluido' | 'erro'
      chave?: string
      indice?: number
      total?: number
      mensagem?: string
      salvos?: number
      falhas?: number
      semProc?: number
      pulados?: number
    }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('cte:buscar-proc-progress', fn)
      return () => ipcRenderer.removeListener('cte:buscar-proc-progress', fn)
    },
    onSyncDistProgress: (cb: (p: {
      tipo: 'lote' | 'concluido' | 'erro'
      numeroLote?: number
      ultNSU?: string
      maxNSU?: string
      cStat?: string
      loteSalvos?: number
      loteIgnorados?: number
      loteFiltrados?: number
      totalSalvos?: number
      totalIgnorados?: number
      totalFiltrados?: number
      mensagem?: string
      documentosLote?: Array<{
        nsu: string
        schema: string
        tipo: 'procCTe' | 'resCTe' | 'evento' | 'outro'
        chave?: string
        situacao: 'salvo' | 'ignorado' | 'filtrado'
      }>
    }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('cte:sync-dist-progress', fn)
      return () => ipcRenderer.removeListener('cte:sync-dist-progress', fn)
    },
  },

  sat: {
    listarXmlsSalvos: (
      pastaRaiz: string,
      cnpj14: string,
      filtro?: { ano?: string; mes?: string }
    ) => ipcRenderer.invoke('sat:listar-xmls-salvos', pastaRaiz, cnpj14, filtro),
  },

  fs: {
    selecionarPasta:  ()                                => ipcRenderer.invoke('fs:selecionar-pasta'),
    salvarXml:        (c: string, n: string)            => ipcRenderer.invoke('fs:salvar-xml', c, n),
    abrirPasta:       (caminho: string)                 => ipcRenderer.invoke('fs:abrir-pasta', caminho),
    lerArquivoUtf8:   (caminho: string)                 => ipcRenderer.invoke('fs:ler-arquivo-utf8', caminho),
    importarXmlsSaida: (opts: {
      pastaOrigem: string
      pastaDestino: string
      cnpj14: string
      tipo: 'nfe' | 'cte'
    }) => ipcRenderer.invoke('fs:importar-xmls-saida', opts),
    importarXmlsSat: (opts: {
      pastaOrigem: string
      pastaDestino: string
      cnpj14: string
    }) => ipcRenderer.invoke('fs:importar-xmls-sat', opts),
  },

  relatorio: {
    gerarComparativoXlsx: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:comparativo-xlsx', pastaSaida),
    listarXmls: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:listar-xmls', pastaSaida),
    listarXmlsNotas: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:listar-xmls-notas', pastaSaida),
    gerarNotasXlsx: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:notas-xlsx', pastaSaida),
    selecionarEfd: () => ipcRenderer.invoke('relatorio:selecionar-efd') as Promise<string | null>,
    previewEfd: (caminhoEfd: string) => ipcRenderer.invoke('relatorio:preview-efd', caminhoEfd),
    gerarXlsxEfd: (caminhoEfd: string) => ipcRenderer.invoke('relatorio:gerar-xlsx-efd', caminhoEfd),
    listarXmlsIbsCbs: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:listar-xmls-ibs-cbs', pastaSaida),
    validarIbsCbs: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:validar-ibs-cbs', pastaSaida),
    statusCalculadoraRtc: () => ipcRenderer.invoke('relatorio:status-calculadora-rtc'),
    validarIbsCbsOficial: (pastaSaida: string) =>
      ipcRenderer.invoke('relatorio:validar-ibs-cbs-oficial', pastaSaida),
  },

  xmlRetencao: {
    selecionarXmls: () =>
      ipcRenderer.invoke('xml-retencao:selecionar-xmls') as Promise<string[]>,
    selecionarPastaComXmls: () =>
      ipcRenderer.invoke('xml-retencao:selecionar-pasta-com-xmls') as Promise<string[]>,
    analisar: (caminhos: string[]) =>
      ipcRenderer.invoke('xml-retencao:analisar', caminhos),
    exportar: (pastaRaiz: string, caminhos: string[]) =>
      ipcRenderer.invoke('xml-retencao:exportar', pastaRaiz, caminhos),
    gerarRelatorioXlsx: (pastaSaida: string, caminhos: string[]) =>
      ipcRenderer.invoke('xml-retencao:gerar-relatorio-xlsx', pastaSaida, caminhos),
  },

  app: {
    setBusy: (busy: boolean) => ipcRenderer.send('app:set-busy', busy),
    getVersion: () => ipcRenderer.invoke('app:get-version') as Promise<string>,
    setModulo: (modulo: 'nfce' | 'nfe' | 'relatorio' | 'xml-retencao' | 'cte' | 'sat') =>
      ipcRenderer.invoke('app:set-modulo', modulo) as Promise<boolean>,
    setNfeBlockTimer: (payload: {
      certId: string
      cnpj14?: string
      blockedAtMs: number
      retryAtMs: number
      cStat: '656'
    }) => ipcRenderer.invoke('app:set-nfe-block-timer', payload) as Promise<boolean>,
    getNfeBlockTimer: (certId: string) =>
      ipcRenderer.invoke('app:get-nfe-block-timer', certId) as Promise<{
        certId: string
        cnpj14?: string
        blockedAtMs: number
        retryAtMs: number
        cStat: '656'
      } | null>,
    clearNfeBlockTimer: (certId: string) =>
      ipcRenderer.invoke('app:clear-nfe-block-timer', certId) as Promise<boolean>,
  },

  ui: {
    getTheme: () =>
      ipcRenderer.invoke('ui:get-theme') as Promise<'light' | 'dark' | 'system'>,
    setTheme: (t: 'light' | 'dark' | 'system') =>
      ipcRenderer.invoke('ui:set-theme', t) as Promise<boolean>,
  },

  updater: {
    check: () =>
      ipcRenderer.invoke('updater:check') as Promise<
        | { ok: true; skipped?: true; updateInfo?: { version: string } }
        | { ok: false; message: string }
      >,
    download: () =>
      ipcRenderer.invoke('updater:download') as Promise<{ ok: true } | { ok: false; message: string }>,
    install: () => ipcRenderer.invoke('updater:install') as Promise<boolean>,
    onUpdateAvailable: (cb: (info: { version: string }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, info: { version: string }) => cb(info)
      ipcRenderer.on('updater:update-available', fn)
      return () => ipcRenderer.removeListener('updater:update-available', fn)
    },
    onDownloadProgress: (cb: (p: { percent: number; transferred: number; total: number }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, p: { percent: number; transferred: number; total: number }) =>
        cb(p)
      ipcRenderer.on('updater:download-progress', fn)
      return () => ipcRenderer.removeListener('updater:download-progress', fn)
    },
    onUpdateDownloaded: (cb: (info: { version: string }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, info: { version: string }) => cb(info)
      ipcRenderer.on('updater:update-downloaded', fn)
      return () => ipcRenderer.removeListener('updater:update-downloaded', fn)
    },
    onUpdaterError: (cb: (info: { message: string }) => void) => {
      const fn = (_e: Electron.IpcRendererEvent, info: { message: string }) => cb(info)
      ipcRenderer.on('updater:error', fn)
      return () => ipcRenderer.removeListener('updater:error', fn)
    },
  },
})
