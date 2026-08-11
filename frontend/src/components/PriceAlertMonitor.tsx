import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

import { useAuth } from '@/context/AuthContext'
import { useRealtimePrice } from '@/context/RealtimePriceContext'
import { priceAlertHooks } from '@/hooks/priceAlerts'
import type { PriceAlertResponse } from '@/types/stock'

export function PriceAlertMonitor() {
  const { session } = useAuth()
  const isAuthed = !!session?.access_token
  const { latestPrices } = useRealtimePrice()

  const firingRef = useRef<Set<number>>(new Set())

  const { data: alerts = [] } = useQuery<PriceAlertResponse[]>({
    queryKey: ['priceAlerts'],
    queryFn: priceAlertHooks.fetchAlerts,
    enabled: isAuthed,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })

  useEffect(() => {
    if (!isAuthed || alerts.length === 0) return

    for (const alert of alerts) {
      if (!alert.is_active || firingRef.current.has(alert.id)) continue

      const live = latestPrices[alert.stock_ticker.toUpperCase()]
      if (!live) continue

      const changePercent =
        live.open != null && live.open !== 0
          ? ((live.price - live.open) / live.open) * 100
          : null

      if (!priceAlertHooks.isAlertTriggered(alert, live.price, changePercent)) continue

      firingRef.current.add(alert.id)

      toast.success(`Price Alert: ${alert.stock_ticker}`, {
        description: `${alert.stock_ticker} is now at $${live.price.toFixed(2)} — ${priceAlertHooks.describeAlert(alert).toLowerCase()}.`,
        duration: 8000,
      })
    }
  }, [alerts, latestPrices, isAuthed])

  return null
}
