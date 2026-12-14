import fs from 'fs'
import path from 'path'

/**
 * Lê um `.env` local (KEY=valor) sem sobrescrever variáveis já definidas
 * e sem escrever os valores em log. Senha de certificado fica só no ambiente.
 */
export function carregarEnvLocal(candidatos?: string[]): void {
  const arquivos = candidatos ?? [
    path.join(process.cwd(), '.env'),
    path.join(__dirname, '..', '.env'),
  ]
  for (const arquivo of arquivos) {
    aplicarArquivo(arquivo)
  }
}

function aplicarArquivo(arquivo: string): void {
  let texto = ''
  try {
    if (!fs.existsSync(arquivo)) return
    texto = fs.readFileSync(arquivo, 'utf8')
  } catch {
    return
  }
  for (const linhaBruta of texto.split(/\r?\n/)) {
    const linha = linhaBruta.trim()
    if (!linha || linha.startsWith('#')) continue
    const eq = linha.indexOf('=')
    if (eq <= 0) continue
    const chave = linha.slice(0, eq).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(chave)) continue
    if (process.env[chave] != null && process.env[chave] !== '') continue
    let valor = linha.slice(eq + 1).trim()
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1)
    }
    process.env[chave] = valor
  }
}

/** Remove a senha do A1 se ela aparecer numa mensagem de erro. */
export function mensagemSemSegredo(mensagem: string, env: NodeJS.ProcessEnv = process.env): string {
  const senha = env.EFIS_A1_SENHA
  if (!senha) return mensagem
  return mensagem.split(senha).join('***')
}
