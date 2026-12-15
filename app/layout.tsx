import type { Metadata, Viewport } from 'next';
import '@fontsource/outfit/400.css';
import '@fontsource/outfit/500.css';
import '@fontsource/outfit/600.css';
import '@fontsource/outfit/700.css';
import '@fontsource/outfit/800.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'G.M Works Pro',
  applicationName: 'G.M Works Pro',
  description:
    'Cronômetro profissional adaptável ao tema do sistema para o presidente da reunião do Meio de Semana, com importação do Hourglass e relatórios em PDF.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'G.M Works Pro',
  },
  icons: {
    icon: [
      { url: '/favicon.png', sizes: '64x64', type: 'image/png' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.png',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'G.M Works Pro',
    siteName: 'G.M Works Pro',
    description:
      'Cronômetro profissional para o presidente da reunião do Meio de Semana.',
    type: 'website',
    images: [
      {
        url: '/pwa-512x512.png',
        width: 512,
        height: 512,
        alt: 'G.M Works Pro',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'G.M Works Pro',
    description:
      'Cronômetro profissional para o presidente de reuniões congregacionais.',
    images: ['/pwa-512x512.png'],
  },
  other: {
    google: 'notranslate',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#2756CA' },
    { media: '(prefers-color-scheme: dark)', color: '#18171C' },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="pt-BR"
      translate="no"
      className="notranslate"
      suppressHydrationWarning
    >
      <head>
        <link
          rel="preload"
          as="image"
          href="/logotipo.webp"
          type="image/webp"
          fetchPriority="high"
        />
      </head>
      <body
        suppressHydrationWarning
        className="notranslate bg-[#F4F4F6] dark:bg-[#111015] text-[#18171C] dark:text-[#F4F4F6] font-sans antialiased selection:bg-[#2756CA]/20 selection:text-[#2756CA] dark:selection:text-blue-200 overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
