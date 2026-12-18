'use client';

import React from 'react';
import dynamic from 'next/dynamic';

const CHUNK_RELOAD_KEY = 'gm_works_pro_chunk_reload_at';

function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const msg =
    'message' in err ? String((err as { message?: unknown }).message) : '';
  return (
    name === 'ChunkLoadError' ||
    /Loading chunk .* failed/i.test(msg) ||
    /ChunkLoadError/i.test(msg)
  );
}

async function loadMainWorkspaceWithRetry(
  retries = 2
): Promise<typeof import('./MainWorkspace')> {
  try {
    return await import('./MainWorkspace');
  } catch (err) {
    if (retries > 0) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      return loadMainWorkspaceWithRetry(retries - 1);
    }
    throw err;
  }
}

const MainWorkspace = dynamic(() => loadMainWorkspaceWithRetry(), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 bg-[#F4F4F6] dark:bg-[#111015]" />
  ),
});

class ChunkErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; isChunkError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, isChunkError: false };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: unknown) {
    if (isChunkLoadError(error) && typeof window !== 'undefined') {
      try {
        const lastReload = Number(
          window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0'
        );
        const now = Date.now();
        if (!lastReload || now - lastReload > 10_000) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
        }
      } catch {
        // ignore sessionStorage access errors
      }
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-[100dvh] w-full bg-[#F4F4F6] dark:bg-[#111015] flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-6 text-center space-y-4 shadow-sm">
            <p className="font-display text-base font-bold text-[#18171C] dark:text-[#F4F4F6]">
              {this.state.isChunkError
                ? 'Atualização disponível'
                : 'Erro ao carregar o aplicativo'}
            </p>
            <p className="text-xs sm:text-sm text-[#18171C]/65 dark:text-[#F4F4F6]/65">
              Recarregue a página para concluir o carregamento dos módulos mais recentes.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] w-full px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-sm font-semibold transition-colors"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function ClientWorkspace() {
  return (
    <ChunkErrorBoundary>
      <MainWorkspace />
    </ChunkErrorBoundary>
  );
}
