'use client'

import { ConfigPanel } from '@/components/nfce/panels/config-panel'
import { BaixaChavesPanel } from '@/components/nfce/panels/baixa-chaves-panel'
import { DownloadXmlPanel } from '@/components/nfce/panels/download-xml-panel'
import { KeyListPanel } from '@/components/nfce/panels/key-list-panel'
import { ManualPanel } from '@/components/nfce/panels/manual-panel'
import { NfeDistribuicaoDfePanel } from '@/components/nfce/panels/nfe-distribuicao-dfe-panel'
import { NfeRecepcaoEventoPanel } from '@/components/nfce/panels/nfe-recepcao-evento-panel'
import { ImportarXmlsSaidaPanel } from '@/components/nfce/panels/importar-xmls-saida-panel'
import { CteConsultaPanel } from '@/components/nfce/panels/cte-consulta-panel'
import { CteDistribuicaoDfePanel } from '@/components/nfce/panels/cte-distribuicao-dfe-panel'
import { RelatorioPanel } from '@/components/nfce/panels/relatorio-panel'
import { ValidacaoIbsCbsOficialPanel } from '@/components/nfce/panels/validacao-ibs-cbs-oficial-panel'
import { XmlRetencaoPanel } from '@/components/nfce/panels/xml-retencao-panel'
import { SatImportarPanel } from '@/components/nfce/panels/sat-importar-panel'
import { SatArquivosPanel } from '@/components/nfce/panels/sat-arquivos-panel'
import type {
  AppModule,
  AppTab,
  CertificateUiState,
  LoadingUiState,
  ToastVariant,
} from '@/types/nfce-app'

type MainPanelAreaProps = {
  activeTab: AppTab
  appModule: AppModule
  certificateState: CertificateUiState
  onCertificateChange: (next: CertificateUiState) => void
  showToast: (variant: ToastVariant, message: string) => void
  onLoadingStateChange: (state: LoadingUiState) => void
}

export function MainPanelArea({
  activeTab,
  appModule,
  certificateState,
  onCertificateChange,
  showToast,
  onLoadingStateChange,
}: MainPanelAreaProps) {
  return (
    <main className="flex-1 min-h-0 overflow-hidden flex flex-col bg-[var(--bg-base)]">
      <div className="drag-region h-8 shrink-0 bg-[var(--bg-base)] hidden md:block" />
      <div className="flex-1 overflow-hidden">
        {activeTab === 'config' && appModule !== 'relatorio' && (
          <div className="h-full overflow-auto">
            <ConfigPanel
              certificateState={certificateState}
              onCertificateChange={onCertificateChange}
              showToast={showToast}
            />
          </div>
        )}
        {activeTab === 'listagem' && appModule === 'nfce' && (
          <div className="h-full flex flex-col overflow-hidden">
            <KeyListPanel
              appModule={appModule}
              certificateState={certificateState}
              showToast={showToast}
              onLoadingStateChange={onLoadingStateChange}
            />
          </div>
        )}
        {activeTab === 'nfe-baixa-chaves' && (appModule === 'nfe' || appModule === 'nfce') && (
          <div className="h-full flex flex-col overflow-hidden">
            <BaixaChavesPanel showToast={showToast} />
          </div>
        )}
        {activeTab === 'download' && appModule === 'nfce' && (
          <div className="h-full flex flex-col overflow-hidden">
            <DownloadXmlPanel
              appModule={appModule}
              certificateState={certificateState}
              showToast={showToast}
              onLoadingStateChange={onLoadingStateChange}
            />
          </div>
        )}
        {activeTab === 'relatorio' && (
          <div className="h-full flex flex-col overflow-hidden">
            <RelatorioPanel showToast={showToast} />
          </div>
        )}
        {activeTab === 'ibs-cbs-oficial' && appModule === 'relatorio' && (
          <div className="h-full flex flex-col overflow-hidden">
            <ValidacaoIbsCbsOficialPanel showToast={showToast} />
          </div>
        )}
        {activeTab === 'xml-retencao' && (
          <div className="h-full flex flex-col overflow-hidden">
            <XmlRetencaoPanel showToast={showToast} />
          </div>
        )}
        {activeTab === 'manual' && (
          <div className="h-full flex flex-col overflow-hidden">
            <ManualPanel />
          </div>
        )}
        {activeTab === 'nfe-dist-dfe' && appModule === 'nfe' && (
          <div className="h-full flex flex-col overflow-hidden">
            <NfeDistribuicaoDfePanel
              certificateState={certificateState}
              showToast={showToast}
              onLoadingStateChange={onLoadingStateChange}
            />
          </div>
        )}
        {activeTab === 'nfe-importar-saida' && appModule === 'nfe' && (
          <div className="h-full flex flex-col overflow-hidden">
            <ImportarXmlsSaidaPanel
              appModule="nfe"
              certificateState={certificateState}
              showToast={showToast}
            />
          </div>
        )}
        {activeTab === 'nfe-recepcao-evento' && appModule === 'nfe' && (
          <div className="h-full flex flex-col overflow-hidden">
            <NfeRecepcaoEventoPanel
              certificateState={certificateState}
              showToast={showToast}
              onLoadingStateChange={onLoadingStateChange}
            />
          </div>
        )}
        {activeTab === 'cte-dist-dfe' && appModule === 'cte' && (
          <div className="h-full flex flex-col overflow-hidden">
            <CteDistribuicaoDfePanel
              certificateState={certificateState}
              showToast={showToast}
              onLoadingStateChange={onLoadingStateChange}
            />
          </div>
        )}
        {activeTab === 'cte-importar-saida' && appModule === 'cte' && (
          <div className="h-full flex flex-col overflow-hidden">
            <ImportarXmlsSaidaPanel
              appModule="cte"
              certificateState={certificateState}
              showToast={showToast}
            />
          </div>
        )}
        {activeTab === 'cte-consulta' && appModule === 'cte' && (
          <div className="h-full flex flex-col overflow-hidden">
            <CteConsultaPanel
              certificateState={certificateState}
              showToast={showToast}
              onLoadingStateChange={onLoadingStateChange}
            />
          </div>
        )}
        {activeTab === 'sat-importar' && appModule === 'sat' && (
          <div className="h-full flex flex-col overflow-hidden">
            <SatImportarPanel certificateState={certificateState} showToast={showToast} />
          </div>
        )}
        {activeTab === 'sat-arquivos' && appModule === 'sat' && (
          <div className="h-full flex flex-col overflow-hidden">
            <SatArquivosPanel certificateState={certificateState} showToast={showToast} />
          </div>
        )}
      </div>
    </main>
  )
}
