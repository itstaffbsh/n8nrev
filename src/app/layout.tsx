import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'
import { ToastProvider } from '@/components/ui/Toast'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Villa Performance', template: '%s · Villa Performance' },
  description: 'Villa performance monitoring and monthly revenue forecasting',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#000000',
  colorScheme: 'dark',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render every page per request, so each one gets the CSP nonce from src/proxy.ts.
  await connection()
  return (
    <html lang="en">
      <body className="min-h-screen">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  )
}
