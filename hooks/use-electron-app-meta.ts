'use client'

import { useCallback, useEffect, useState } from 'react'
import type { AppModule } from '@/types/nfce-app'

export function useElectronAppMeta(isElectron: boolean) {
  const [appVersion, setAppVersion] = useState('')
  const [appModule, setAppModule] = useState<AppModule | null>(null)

  useEffect(() => {
    if (!isElectron) return
    window.electron.app.getVersion().then(setAppVersion).catch(() => setAppVersion(''))
  }, [isElectron])

  const persistModuleSelection = useCallback(async (modulo: AppModule): Promise<boolean> => {
    if (!isElectron) {
      setAppModule(modulo)
      return true
    }
    const ok = await window.electron.app.setModulo(modulo)
    if (ok) setAppModule(modulo)
    return ok
  }, [isElectron])

  const clearModuleSelection = useCallback(() => {
    setAppModule(null)
  }, [])

  return { appVersion, appModule, persistModuleSelection, clearModuleSelection }
}
