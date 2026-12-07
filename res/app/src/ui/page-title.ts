import {useEffect} from 'react'

export const appTitle = '安卓设备调试平台'

export function usePageTitle(title?: string | null): void {
  useEffect(() => {
    document.title = title ? `${title} - ${appTitle}` : appTitle
    return () => {
      document.title = appTitle
    }
  }, [title])
}
