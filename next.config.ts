import type { NextConfig } from 'next'
import { photonOrigin } from './lib/photon-origin'
const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Content-Security-Policy',
            value:
              "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data: https://tile.openstreetmap.org; font-src 'self'; connect-src 'self'" +
              (photonOrigin ? ' ' + photonOrigin : '') +
              (process.env.NODE_ENV === 'development' ? ' ws:' : ''),
          },
        ],
      },
    ]
  },
  devIndicators: false,
}
export default nextConfig
