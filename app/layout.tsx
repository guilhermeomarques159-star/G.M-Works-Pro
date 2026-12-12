import type { Metadata, Viewport } from 'next';
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-next-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-next-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-next-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'G.M Works Pro — Cronômetro de Reuniões Congregacionais',
  description:
    'Cronômetro profissional adaptável ao tema do sistema para o presidente das reuniões de Meio de Semana e Fim de Semana, com importação do Hourglass e relatórios em PDF.',
  openGraph: {
    title: 'G.M Works Pro — Cronômetro de Reuniões Congregacionais',
    description:
      'Cronômetro profissional para o presidente das reuniões de Meio de Semana e Fim de Semana.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'G.M Works Pro',
    description:
      'Cronômetro profissional para o presidente de reuniões congregacionais.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f4f6' },
    { media: '(prefers-color-scheme: dark)', color: '#121212' },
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
      className={`${outfit.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#F4F4F6] dark:bg-[#121212] text-zinc-900 dark:text-[#F3F4F6] font-sans antialiased selection:bg-emerald-500/25 selection:text-emerald-900 dark:selection:text-emerald-200 overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
