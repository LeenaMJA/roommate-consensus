// A public build-time setting, shared by the client and the connect-src policy.
export function placeSearchOrigin(value = 'https://photon.komoot.io') {
  if (value.trim() === 'off') return ''
  const url = new URL(value.trim())
  if (
    url.protocol !== 'https:' ||
    !/^[a-z0-9.-]+$/i.test(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('NEXT_PUBLIC_PHOTON_ORIGIN must be an HTTPS origin or off.')
  }
  return url.origin
}

export const photonOrigin = placeSearchOrigin(process.env.NEXT_PUBLIC_PHOTON_ORIGIN)
