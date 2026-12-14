# ⬡ Escrituração Fiscal - eFis

> **Escrituração Fiscal - eFis** — cliente desktop para serviços da SEFAZ, incluindo **Serviços de Apoio à Escrituração da NFC-e** (Nota Técnica 2026, SAE-NFC-e v1.0.0), módulos de NF-e e outros serviços.  
> Construído com **Electron + Next.js + TypeScript**.

---

## ✨ Funcionalidades

- 🔑 **Leitura automática** de certificados instalados no Windows (repositório pessoal) — **sem senha**
- 📁 **Arquivo .pfx** — modo alternativo com senha obrigatória
- 🔒 **Autenticação mTLS** — o e-CNPJ nunca sai da máquina do usuário
- 📋 **Listagem de chaves** (NFCeListagemChaves) com paginação automática para listas > 2.000
- ⬇️ **Download de XML** completo + eventos (NFCeDownloadXML)
- 📦 **Download em lote** — selecione N chaves e baixe todos os XMLs de uma vez
- 📊 **Barra de progresso** durante busca e download — overlay global; na listagem de chaves é possível **cancelar** a busca pelo próprio overlay
- 📑 **Relatório XLSX** (NFC-e): arquivos nomeados com **razão social + CNPJ** (`… - comparativo_aprovado.xlsx` / `… - comparativo_cancelamento.xlsx`); valores monetários gravados como número no Excel (formatação local ao abrir)
- 🏭 Operação em **Produção** (NFC-e e NF-e)
- 🧮 **Validação IBS/CBS oficial** (modelos 55 e 65): compara o XML com a calculadora da Receita em um serviço separado (`EFIS_CALCULADORA_RTC_URL`). Se o serviço não responder, a tela avisa e não substitui o cálculo. A conferência embarcada 1.7.2 continua na aba Relatório.
- 🔄 **Início direto** no app: sessão começa no módulo **NFC-e**; troca para **NF-e** pela **sidebar** (sem tela inicial de escolha de módulo)

---

## 🏗️ Arquitetura

```
Renderer (Next.js)              Processo Principal (Node.js)
──────────────────              ─────────────────────────────────────
app/page.tsx                    electron/main.ts
  │                               ├─ IPC handlers (NFC-e, NF-e, relatório, fs)
  └─ window.electron.*  ──────►  electron/preload.ts  (contextBridge)
       (IPC seguro)              electron/sefaz.ts · electron/nfe*.ts
                                   ├─ PowerShell → lista certs Windows
                                   ├─ Export-PfxCertificate → /tmp/*.pfx
                                   ├─ axios.post mTLS → SEFAZ-SP
                                   └─ fs.unlink → apaga .pfx imediatamente
```

> O renderer **nunca** tem acesso direto ao certificado, sistema de arquivos ou rede.  
> A senha do certificado **nunca** é salva em disco.

---

## 📁 Estrutura de arquivos

```
nfce-escrituracao/
├── electron/
│   ├── main.ts                # Janela Electron + todos os IPC handlers
│   ├── preload.ts             # contextBridge — API segura para o renderer
│   ├── sefaz.ts               # Cliente SOAP: mTLS, XML, paginação
│   └── electron.d.ts          # Tipos TypeScript para window.electron
│
├── app/
│   ├── layout.tsx             # Layout raiz Next.js
│   ├── page.tsx               # UI: sidebar + Certificado / Listagem / Download
│   └── globals.css            # Design tokens (IBM Plex, CSS variables)
│
├── package.json
├── next.config.mjs            # output: export (estático para Electron)
├── tsconfig.json              # TypeScript → Next.js
├── tsconfig.electron.json     # TypeScript → Electron (CommonJS)
├── electron-builder.yml       # Config do instalador .exe
├── tailwind.config.js
└── postcss.config.js
```

---

## 🚀 Início rápido

### Pré-requisitos

| Requisito | Versão |
|-----------|--------|
| Node.js | 20+ |
| npm | 10+ |
| Windows | 10 / 11 |
| Certificado e-CNPJ A1 | Instalado como **exportável** |

### Instalar

```bash
npm install
```

### Desenvolver

```bash
npm run dev
```

Abre o Next.js em `localhost:3000` e o Electron apontando para ele. DevTools abre automaticamente.

Para ver logs detalhados das requisições SOAP à SEFAZ (envelope enviado e resposta):

```bash
# Linux/macOS
DEBUG=sefaz npm run dev

# Windows (PowerShell)
$env:DEBUG="sefaz"; npm run dev
```

**Em caso de HTTP 500:** O app exibe a mensagem de erro retornada pela SEFAZ (quando disponível em XML). Rode com `DEBUG=sefaz` e verifique no console do Electron o envelope enviado e a resposta completa para diagnóstico.

### Versão do aplicativo

A versão exibida no app e no nome do `.exe` vem só do campo **`version`** em `package.json`. Fluxo completo: [docs/VERSIONAMENTO.md](docs/VERSIONAMENTO.md).

### Gerar instalador `.exe`

**Passo a passo completo:** [docs/GUIA-BUILD-EXE.md](docs/GUIA-BUILD-EXE.md)

**Ícones:** obrigatórios em `public/` — `icon.ico` e `icon.png`, ou arquivos com `nfc` no nome (ex.: `NFC·e.ico` / `NFC·e.png`) que o build copia para esses nomes. Ver `public/README.md`.

```bash
npm run build
# → release/Escrituração Fiscal Setup x.x.x.exe
```

**Requisitos:** Node 20+, Windows x64 para o instalador NSIS. Ícones: veja `public/README.md`.

---

## 🧮 Validação IBS/CBS com a calculadora oficial (Linux)

A aba **Relatório → IBS/CBS oficial** lê uma pasta de XMLs de NF-e (55) e NFC-e (65) e compara CST, cClassTrib, base, alíquotas, valores e os totais `IBSCBSTot` com a [calculadora oficial da Receita](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular), rodando à parte. Os XMLs de exemplo usam CNPJ fictício.

Os comandos do eFis rodam na raiz do repositório. Deixe a calculadora no terminal em que ela subiu e use outro terminal para o app.

### 1. Instalar o eFis

```bash
npm install
cp .env.example .env
```

O `.env` já aponta para `http://127.0.0.1:8080/api/calculadora`. O arquivo não entra no git.

### 2. Subir a calculadora

É preciso Docker e acesso à internet na primeira vez (a imagem clona o repositório da Receita, gera o SQLite e compila com Java 25).

```bash
docker compose -f docker-compose.calculadora.yml up --build -d
```

Confira:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8080/api/calculadora
```

Qualquer código HTTP (inclusive 404) indica que o processo subiu. Se a conexão for recusada, a validação no eFis mostra que a calculadora não respondeu e não gera relatório de divergência.

Sem Docker, com Java 25 na máquina:

```bash
git clone --depth 1 https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git /tmp/calculadora-rtc
cd /tmp/calculadora-rtc
mkdir -p ./calculadora/db
./mvnw flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf --batch-mode --errors
./mvnw spring-boot:run -Dspring-boot.run.profiles=offline
```

A API fica em `http://127.0.0.1:8080/api/calculadora`. Documentação interativa: `http://127.0.0.1:8080/api/swagger-ui.html`.

### 3. Rodar o eFis

Em outro terminal, na raiz do repositório:

```bash
npm run dev
```

O Next.js sobe em **http://localhost:3000** e a janela do Electron abre em seguida. Use a janela do Electron: **Trocar módulo → Relatório → IBS/CBS oficial**.

### 4. XMLs de exemplo

| Arquivo | O que exercita |
|---------|----------------|
| `exemplos/ibs-cbs/nfe-55-sem-divergencia.xml` | NF-e 55 com CST `000`, cClassTrib `000001`, base 100,00, IBS UF 0,10 e CBS 0,90 |
| `exemplos/ibs-cbs/nfce-65-sem-divergencia.xml` | NFC-e 65 com os mesmos parâmetros e CBS 0,22 (arredondamento HALF_EVEN) |
| `exemplos/ibs-cbs/nfce-65-com-divergencia-valor.xml` | CBS lançada a 9% / 9,00 em vez do cálculo oficial |
| `exemplos/ibs-cbs/nfce-65-com-divergencia-totais.xml` | Itens somam CBS 0,26 e o `IBSCBSTot` traz 0,25 |
| `exemplos/ibs-cbs/nfe-55-com-divergencia-cst.xml` | CST `000` com cClassTrib `200047` |

Na aba, informe o caminho absoluto dessa pasta (ou use **Selecionar**) e clique em **Validar lote**. O relatório aparece na tela e em `validacao_ibs_cbs_oficial.xlsx` dentro da pasta.

Os testes automatizados simulam a calculadora e não dependem do Java:

```bash
npm test
```

## Baixa de XML por lista de chaves (Linux)

A aba **Baixar por chaves** (módulo NF-e) e a aba **Baixa por chaves** (módulo NFC-e) consultam a NF-e modelo 55 no **NFeDistribuicaoDFe** (`consChNFe`) e gravam `{pasta}/{CNPJ}/{ano}/{mês}/{chave}_procNFe.xml`.

NFC-e (modelo 65) **não é baixada nesta fila**. Só São Paulo tem caminho (SAE-NFC-e), e só com o e-CNPJ do titular, nos últimos 100 dias — isso continua em Listagem e Download XML do módulo NFC-e. Nos outros estados o XML vem do sistema emissor. Uma chave 65 na lista fica como não suportada e não vai para a SEFAZ.

O modo padrão é **simulação**: não usa certificado e não chama a SEFAZ. Chave terminada em `137` ou `656` simula esses retornos. Depois de 137 ou 656, o CNPJ espera 1 hora (NT 2014.002) e as chaves seguintes desse CNPJ são adiadas. Outro CNPJ segue na fila. O intervalo mínimo entre consultas do mesmo CNPJ é `EFIS_NFE_INTERVALO_MS` (padrão 2000).

A senha do A1 fica só no ambiente ou no `.env`. Ela não entra no código, na tela nem no arquivo `{CNPJ}/.baixa-chaves-state.json`.

### Rodar no Linux, sem certificado

Na raiz do repositório:

```bash
node -v
npm ci
cp .env.example .env
npm test
npm run dev
```

O app abre em `http://localhost:3000` (Next.js) e na janela do Electron. No Electron: módulo **NF-e** → aba **Baixar por chaves**. A pasta pode ser, por exemplo, `/tmp/efis-xmls`. A lista de exemplo está em `exemplos/baixa-chaves/lista.txt` (CNPJ fictício `11222333000181`). O botão **Colar exemplo** usa as mesmas chaves. Com `EFIS_SEFAZ_MODO=simulacao` no `.env`:

- a chave `…00000011` grava um XML de simulação (`SIMULACAO EFIS`);
- a chave `…00000137` responde cStat 137 e bloqueia o CNPJ por 1 hora;
- a chave `…00000022` é adiada e a SEFAZ não é consultada;
- a chave `…00000028` é NFC-e e aparece como não suportada.

### Homologação ou produção

Troque no `.env` (não commite esse arquivo):

```bash
EFIS_SEFAZ_MODO=homologacao
EFIS_A1_PFX_PATH=/caminho/do/certificado-de-teste.pfx
EFIS_A1_SENHA=senha-do-pfx
```

`homologacao` usa `https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx` e `tpAmb=2`. `producao` usa `https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx` e `tpAmb=1`. Sem o caminho e a senha, a tela recusa a consulta e não chama a SEFAZ. Não use certificado de cliente neste repositório.

---

## 🔐 Certificado Digital

### Modo A — Repositório do Sistema *(recomendado)*

O app lista os certificados com chave privada do repositório do Windows. **Senha não necessária** — o certificado é acessado diretamente pelo sistema.

> ⚠️ O certificado precisa ter sido instalado como **exportável**.  
> Verifique em: `certmgr.msc → Pessoal → Certificados`

### Modo B — Arquivo `.pfx`

Selecione o arquivo manualmente. **Senha obrigatória** — use o botão Verificar para validar antes de buscar ou baixar.

---

## 📡 Serviços SEFAZ-SP

| Serviço | Produção |
|---------|----------|
| NFCeListagemChaves | `nfce.fazenda.sp.gov.br/ws/...` |
| NFCeDownloadXML | `nfce.fazenda.sp.gov.br/ws/...` |

### NFeDistribuicaoDFe (Ambiente Nacional — NF-e)

Este app chama **NFeDistribuicaoDFe** na AN para distribuição por **NSU** (documentos da fila do CNPJ informado).

- **Sempre produção** neste projeto: endpoint `www1.nfe.fazenda.gov.br` e `tpAmb=1` no XML `distDFeInt`.
- **cStat usuais:** **`138`** = documento(s) localizado(s) — resposta traz até 50 `docZip` por lote. **`137`** = nenhum documento localizado (fim de sincronização quando não há mais itens novos nesse fluxo). **`656`** = consumo indevido (NSU / frequência; costuma exigir espera ~1 h). A interface pode mostrar um **timer** por certificado após 656 (sem botão manual para limpar o registro).
- **Armazenamento local (sincronização automática):** `{pasta}/{CNPJ}/.nfe-dist-state.json`, **`sync-debug.log`** (inclui contagem por tipo `procNFe` / `resNFe` / `evento` por lote) e XMLs em **`{pasta}/{CNPJ}/{ano}/{mes}/`** com nomes **`{chave}_procNFe.xml`**, **`{chave}_resNFe.xml`**, **`{chave}_evento.xml`** etc., para **não sobrescrever** nota com evento na mesma chave.
- O **CNPJ** da sincronização deve coincidir com o **CNPJ do certificado** usado na consulta.
- Não substitui listagem por período da NFC-e (`NFCeListagemChaves`); o conjunto de documentos segue as regras da AN para NF-e/DF-e.
- **NFeRecepcaoEvento4:** o conteúdo de `nfeDadosMsg` é envolvido em **CDATA** no SOAP (XML colado pode ter `&`, `<`, etc.). **NFeDistribuicaoDFe:** o `distDFeInt` vai **sem CDATA**, como filho XML literal, para evitar rejeição **243** (XML mal formado) na validação da AN.

### NFeRecepcaoEvento4 (Ambiente Nacional — NF-e)

- Produção: `www.nfe.fazenda.gov.br/NFeRecepcaoEvento4`. Operação `nfeRecepcaoEventoNF`, **SOAP 1.2**, igual ao WSDL oficial.
- O painel interpreta `retEnvEvento` quando possível (`cStat`, `xMotivo`, `idLote`) e ainda exibe o SOAP bruto.

**Limites:**
- Máximo **2.000 chaves** por consulta (app pagina automaticamente com `cStat 101`)
- Máximo **100 dias** de histórico
- Rate limit por IP → `cStat 656`

---

## 📊 Códigos de retorno

### NFCeListagemChaves

| cStat | Descrição |
|-------|-----------|
| `100` | ✅ Sucesso |
| `101` | ⚠️ Lista incompleta — paginação automática ativada |
| `107` | ℹ️ Sem registros no período |
| `104` | ❌ dataHoraInicial anterior a 100 dias |
| `110` | ❌ dataHoraFinal anterior a dataHoraInicial |
| `656` | ❌ Rate limit (consumo indevido) |

### NFCeDownloadXML

| cStat | Descrição |
|-------|-----------|
| `200` | ✅ Sucesso |
| `203` | ❌ CNPJ da chave ≠ CNPJ do certificado |
| `204` | ❌ Chave inválida |
| `205` | ❌ Chave não encontrada |
| `207` | ❌ NFC-e anterior a 100 dias |

---

## 🔧 Scripts disponíveis

| Comando | Descrição |
|---------|-----------|
| `npm run dev` | Desenvolvimento (Next.js + Electron juntos) |
| `npm run icons` | Gera `public/icon.ico` e `public/icon.png` |
| `npm run build` | Ícones + Next + Electron + instalador .exe |
| `npm run build:next` | Build apenas do Next.js |
| `npm run build:electron` | Compila apenas os arquivos Electron |
| `npm run wsdl` | Busca WSDL com certificado (diagnóstico): `npm run wsdl -- "caminho.pfx" "senha" producao` |

---

## 🛡️ Segurança

- O arquivo `.pfx` temporário é **criado e apagado na mesma operação** (pasta `%TEMP%`)
- A **senha nunca é gravada** em nenhum arquivo ou banco de dados
- **Repositório:** senha não é necessária (certificado acessado pelo Windows)
- **Arquivo .pfx:** senha obrigatória e validada antes do uso
- O renderer (Next.js) opera em **sandbox** — sem acesso a Node.js, rede ou disco
- Toda comunicação com a SEFAZ usa **mTLS** com o certificado do próprio usuário

---

## 📎 Referências

- [Nota Técnica 2026 — SAE-NFC-e v1.0.0](https://www.nfe.fazenda.gov.br)
- [Manual de Orientação do Contribuinte v7.00](https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=BOg6sgVDdeQ=)
- [Portal NFC-e SEFAZ-SP](https://nfce.fazenda.sp.gov.br)
