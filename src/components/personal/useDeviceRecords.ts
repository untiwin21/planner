'use client'

import { useCallback, useEffect, useState } from 'react'

export function useDeviceRecords<T>(key: string, empty: T) {
  const [records, setRecords] = useState<T>(empty)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function load() {
      try {
        const raw = localStorage.getItem(key)
        setRecords(raw ? JSON.parse(raw) : empty)
        setError('')
        setReady(true)
      } catch {
        setError('이 기기의 저장소를 읽을 수 없습니다.')
      }
    }
    load()
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) load()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key, empty])

  const change = useCallback((update: (current: T) => T) => {
    if (!ready) return false
    try {
      const raw = localStorage.getItem(key)
      const next = update(raw ? JSON.parse(raw) : empty)
      localStorage.setItem(key, JSON.stringify(next))
      setRecords(next)
      window.dispatchEvent(new StorageEvent('storage', { key }))
      setError('')
      return true
    } catch {
      setError('이 기기에 저장하지 못했습니다. 저장 공간과 입력을 확인해 주세요.')
      return false
    }
  }, [key, empty, ready])
  return { records, ready, error, change }
}
