import type { Metadata } from 'next'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/manrope'
import './globals.css'
export const metadata: Metadata = {
  title: 'Roommate Consensus',
  description: 'A private place to shortlist and compare apartments with your roommates.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
