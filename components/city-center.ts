import { useEffect, useState } from 'react'
import type { Point } from '../lib/types'

// The local gazetteer is only needed while adding or mapping a listing.
export function useCityCenter(location: string) {
  const [result, setResult] = useState<{ location: string; center?: Point }>()
  useEffect(() => {
    let active = true
    import('../lib/cities')
      .then(({ cityCenter }) => {
        if (active) setResult({ location, center: cityCenter(location) })
      })
      .catch(() => {
        // Pin and neighborhood controls still work when the city data is unavailable.
      })
    return () => {
      active = false
    }
  }, [location])
  return result?.location === location ? result.center : undefined
}
