'use client';

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export default class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Erro inesperado na sincronização.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('FirebaseErrorBoundary caught:', error, info);
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#F4F4F6] dark:bg-[#111015] p-4">
        <div className="w-[90vw] max-w-[90vw] sm:max-w-[500px] max-h-[88dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/10 p-6 shadow-xl space-y-4 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-[#18171C] dark:text-[#F4F4F6]">
              Erro de Sincronização
            </h2>
            <p className="text-xs sm:text-sm text-[#18171C]/70 dark:text-[#F4F4F6]/70">
              Ocorreu uma falha ao sincronizar os dados com a conta Google. Seus
              dados locais permanecem preservados.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
            }}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Tentar novamente</span>
          </button>
        </div>
      </div>
    );
  }
}
