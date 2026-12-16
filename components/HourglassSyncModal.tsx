'use client';

import React, { useState } from 'react';
import {
  X,
  RefreshCw,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  LogOut,
  Code2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Lock,
} from 'lucide-react';
import {
  connectHourglassAccount,
  disconnectHourglassAccount,
  HourglassSessionStatus,
  HourglassSyncSuccess,
  syncHourglassWeek,
} from '@/lib/hourglass-sync-client';
import {
  HourglassSyncWeekTarget,
  WEBVIEW_EXTRACTION_BRIDGE_JS,
} from '@/lib/hourglass-sync-parser';

interface HourglassSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  weekTarget: HourglassSyncWeekTarget;
  onChangeWeekTarget: (target: HourglassSyncWeekTarget) => void;
  sessionStatus: HourglassSessionStatus;
  onSessionChanged: (status: HourglassSessionStatus) => void;
  onSyncApplied: (result: HourglassSyncSuccess) => void;
  initialTab?: 'login' | 'capture';
}

export default function HourglassSyncModal({
  isOpen,
  onClose,
  weekTarget,
  onChangeWeekTarget,
  sessionStatus,
  onSessionChanged,
  onSyncApplied,
  initialTab = 'login',
}: HourglassSyncModalProps) {
  const [activeTab, setActiveTab] = useState<'login' | 'capture'>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [webviewToken, setWebviewToken] = useState('');
  const [showWebviewTokenField, setShowWebviewTokenField] = useState(false);

  const [capturedPayload, setCapturedPayload] = useState('');
  const [showArchitectureGuide, setShowArchitectureGuide] = useState(false);
  const [copiedBridge, setCopiedBridge] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [suggestCaptureTab, setSuggestCaptureTab] = useState(false);

  if (!isOpen) return null;

  const handleLoginAndSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSuggestCaptureTab(false);
    setIsBusy(true);

    try {
      const authRes = await connectHourglassAccount(
        showWebviewTokenField && webviewToken.trim()
          ? { email, webviewToken: webviewToken.trim() }
          : { email, password }
      );

      if (!authRes.ok) {
        setErrorMsg(authRes.error);
        if (authRes.code === 'INTERACTIVE_LOGIN_REQUIRED') {
          setSuggestCaptureTab(true);
        }
        return;
      }

      onSessionChanged(authRes.status);
      setPassword('');
      setWebviewToken('');

      const syncRes = await syncHourglassWeek({ weekTarget });
      if (!syncRes.ok) {
        setErrorMsg(syncRes.error);
        if (
          syncRes.code === 'E2E_ENCRYPTED' ||
          syncRes.code === 'SCHEDULE_NOT_FOUND'
        ) {
          setSuggestCaptureTab(true);
        }
        return;
      }

      setSuccessMsg('Programação atualizada');
      onSyncApplied(syncRes);
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleDirectSyncWithSession = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSuggestCaptureTab(false);
    setIsBusy(true);

    try {
      const syncRes = await syncHourglassWeek({ weekTarget });
      if (!syncRes.ok) {
        if (syncRes.code === 'SESSION_EXPIRED') {
          onSessionChanged({ connected: false });
        }
        if (
          syncRes.code === 'E2E_ENCRYPTED' ||
          syncRes.code === 'SCHEDULE_NOT_FOUND'
        ) {
          setSuggestCaptureTab(true);
        }
        setErrorMsg(syncRes.error);
        return;
      }

      setSuccessMsg('Programação atualizada');
      onSyncApplied(syncRes);
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleCapturedSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!capturedPayload.trim()) {
      setErrorMsg(
        'Cole o JSON da requisição do Hourglass, HTML do DOM ou texto da programação semanal.'
      );
      return;
    }

    setIsBusy(true);
    try {
      const syncRes = await syncHourglassWeek({
        weekTarget,
        capturedPayload: capturedPayload.trim(),
      });

      if (!syncRes.ok) {
        setErrorMsg(syncRes.error);
        return;
      }

      setSuccessMsg('Programação atualizada');
      setCapturedPayload('');
      onSyncApplied(syncRes);
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setIsBusy(true);
    try {
      await disconnectHourglassAccount();
      onSessionChanged({ connected: false });
      setSuccessMsg(null);
      setErrorMsg(null);
    } finally {
      setIsBusy(false);
    }
  };

  const handleCopyBridgeScript = async () => {
    try {
      await navigator.clipboard.writeText(WEBVIEW_EXTRACTION_BRIDGE_JS);
      setCopiedBridge(true);
      setTimeout(() => setCopiedBridge(false), 2000);
    } catch {
      // Clipboard indisponível
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hourglass-sync-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs"
    >
      <div className="w-[90vw] max-w-[90vw] sm:max-w-[500px] max-h-[88dvh] overflow-y-auto rounded-2xl bg-white dark:bg-[#18171C] border border-[#18171C]/15 dark:border-white/[0.12] shadow-2xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#18171C]/10 dark:border-white/[0.08] flex items-center justify-between gap-3 sticky top-0 bg-white/95 dark:bg-[#18171C]/95 backdrop-blur-md z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2756CA]/12 dark:bg-[#2756CA]/25 flex items-center justify-center shrink-0">
              <RefreshCw className="w-4 h-4 text-[#2756CA] dark:text-[#7AA2FF]" />
            </div>
            <div className="min-w-0">
              <h2
                id="hourglass-sync-modal-title"
                className="font-display text-base sm:text-lg font-bold text-[#18171C] dark:text-[#F4F4F6] truncate"
              >
                Sincronização Direta — Hourglass
              </h2>
              <p className="text-[11px] sm:text-xs text-[#18171C]/60 dark:text-[#F4F4F6]/60 truncate">
                app.hourglass-app.com · Extração determinística sem IA
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de conexão Hourglass"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#18171C]/60 dark:text-[#F4F4F6]/60 hover:text-[#18171C] dark:hover:text-white hover:bg-[#F4F4F6] dark:hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Status da Sessão Criptografada */}
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${
              sessionStatus.connected
                ? 'bg-[#244437]/10 dark:bg-[#244437]/30 border-[#244437]/30 dark:border-[#5EC498]/35'
                : 'bg-[#F4F4F6] dark:bg-[#111015] border-[#18171C]/10 dark:border-white/[0.08]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  sessionStatus.connected
                    ? 'text-[#244437] dark:text-[#5EC498]'
                    : 'text-[#18171C]/50 dark:text-[#F4F4F6]/50'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-[#18171C] dark:text-[#F4F4F6] truncate">
                  {sessionStatus.connected
                    ? `Conectado (${sessionStatus.emailHint || 'Sessão ativa'})`
                    : 'Nenhuma sessão ativa'}
                </p>
                <p className="text-[11px] text-[#18171C]/60 dark:text-[#F4F4F6]/60">
                  {sessionStatus.connected
                    ? 'Token protegido em cookie criptografado (AES-256-GCM HttpOnly).'
                    : 'As credenciais nunca são gravadas em texto puro no navegador.'}
                </p>
              </div>
            </div>

            {sessionStatus.connected && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleDirectSyncWithSession}
                  className="min-h-[44px] px-3 rounded-lg bg-[#244437] hover:bg-[#1D372C] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`}
                  />
                  <span>Sincronizar</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleDisconnect}
                  className="min-h-[44px] px-3 rounded-lg bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sair</span>
                </button>
              </div>
            )}
          </div>

          {/* Seletor de Semana */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
            <span className="text-xs font-semibold text-[#18171C]/75 dark:text-[#F4F4F6]/75">
              Semana alvo:
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-white dark:bg-[#18171C] border border-[#18171C]/10 dark:border-white/[0.08] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => onChangeWeekTarget('current')}
                className={`min-h-[44px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  weekTarget === 'current'
                    ? 'bg-[#2756CA] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                }`}
              >
                Semana Atual
              </button>
              <button
                type="button"
                onClick={() => onChangeWeekTarget('next')}
                className={`min-h-[44px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  weekTarget === 'next'
                    ? 'bg-[#2756CA] text-white'
                    : 'text-[#18171C]/70 dark:text-[#F4F4F6]/70 hover:bg-[#F4F4F6] dark:hover:bg-white/[0.06]'
                }`}
              >
                Próxima Semana
              </button>
            </div>
          </div>

          {/* Abas: Login Direto vs Captura JSON/DOM (E2E) */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/10 dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                setActiveTab('login');
                setErrorMsg(null);
              }}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'login'
                  ? 'bg-white dark:bg-[#23222A] text-[#2756CA] dark:text-[#7AA2FF] shadow-xs'
                  : 'text-[#18171C]/65 dark:text-[#F4F4F6]/65 hover:text-[#18171C] dark:hover:text-white'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Login Hourglass</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('capture');
                setErrorMsg(null);
              }}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                activeTab === 'capture'
                  ? 'bg-white dark:bg-[#23222A] text-[#2756CA] dark:text-[#7AA2FF] shadow-xs'
                  : 'text-[#18171C]/65 dark:text-[#F4F4F6]/65 hover:text-[#18171C] dark:hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Captura / JSON (E2E)</span>
            </button>
          </div>

          {/* Feedback de Erro / Sucesso */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{errorMsg}</span>
              </div>
              {suggestCaptureTab && activeTab !== 'capture' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('capture')}
                  className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[#2756CA] text-white text-xs font-semibold hover:bg-[#1E46AD] transition-colors"
                >
                  Abrir Captura / JSON (E2E)
                </button>
              )}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-[#244437]/15 border border-[#244437]/30 text-[#244437] dark:text-[#5EC498] text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeTab === 'login' ? (
            <form onSubmit={handleLoginAndSync} className="space-y-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="hourglass-email"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  E-mail ou Usuário do Hourglass
                </label>
                <input
                  id="hourglass-email"
                  type="email"
                  autoComplete="username"
                  required={!showWebviewTokenField}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu.email@exemplo.com"
                  className="w-full h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              {!showWebviewTokenField ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="hourglass-password"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Senha
                  </label>
                  <div className="relative">
                    <input
                      id="hourglass-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full h-[44px] pl-3 pr-12 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base text-[#18171C] dark:text-[#F4F4F6]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#18171C]/50 dark:text-[#F4F4F6]/50 hover:text-[#18171C] dark:hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label
                    htmlFor="hourglass-webview-token"
                    className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                  >
                    Token JWT / Sessão capturada via WebView (Google/Apple SSO)
                  </label>
                  <input
                    id="hourglass-webview-token"
                    type="password"
                    required
                    value={webviewToken}
                    onChange={(e) => setWebviewToken(e.target.value)}
                    placeholder="Bearer eyJ..."
                    className="w-full h-[44px] px-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base font-mono text-[#18171C] dark:text-[#F4F4F6]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setShowWebviewTokenField((prev) => !prev)
                  }
                  className="min-h-[44px] inline-flex items-center text-xs font-medium text-[#2756CA] dark:text-[#7AA2FF] hover:underline"
                >
                  {showWebviewTokenField
                    ? 'Usar e-mail e senha'
                    : 'Entrar com Token de WebView (SSO)'}
                </button>

                <span className="inline-flex items-center gap-1 text-[11px] text-[#18171C]/55 dark:text-[#F4F4F6]/55">
                  <Lock className="w-3 h-3" />
                  Sessão criptografada
                </span>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#2756CA] hover:bg-[#1E46AD] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
                />
                <span>
                  {isBusy
                    ? 'Conectando e sincronizando...'
                    : 'Conectar e Sincronizar Semana'}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleCapturedSync} className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="hourglass-captured-payload"
                  className="block text-xs font-medium text-[#18171C]/80 dark:text-[#F4F4F6]/80"
                >
                  JSON da API / Exportação ou HTML/Texto da Página do Hourglass
                </label>
                <textarea
                  id="hourglass-captured-payload"
                  rows={6}
                  value={capturedPayload}
                  onChange={(e) => setCapturedPayload(e.target.value)}
                  placeholder='Cole aqui o JSON exportado/interceptado do Hourglass ou o conteúdo copiado da página da semana (suporta dados descriptografados por WebView E2E).'
                  className="w-full p-3 rounded-xl bg-[#F4F4F6] dark:bg-[#111015] border border-[#18171C]/15 dark:border-white/10 text-base font-mono text-[#18171C] dark:text-[#F4F4F6]"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#244437] hover:bg-[#1D372C] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
                />
                <span>
                  {isBusy
                    ? 'Processando deterministicamente...'
                    : 'Processar e Atualizar Cronômetro'}
                </span>
              </button>
            </form>
          )}

          {/* Arquitetura Recomendada & Script WebView */}
          <div className="border-t border-[#18171C]/10 dark:border-white/[0.08] pt-3">
            <button
              type="button"
              onClick={() => setShowArchitectureGuide((prev) => !prev)}
              className="w-full min-h-[44px] flex items-center justify-between text-xs font-semibold text-[#18171C]/75 dark:text-[#F4F4F6]/75 hover:text-[#2756CA] dark:hover:text-[#7AA2FF] py-1"
            >
              <span>Arquitetura E2E & Bridge JS para Headless WebView</span>
              <span>{showArchitectureGuide ? 'Ocultar' : 'Mostrar'}</span>
            </button>

            {showArchitectureGuide && (
              <div className="mt-2.5 space-y-2.5 text-xs text-[#18171C]/75 dark:text-[#F4F4F6]/75 leading-relaxed">
                <p>
                  <strong>Headless WebView + Interceptação JS vs HTTP Direto:</strong>{' '}
                  Quando a congregação usa login Google/Apple ou Criptografia de Ponta a Ponta (E2E) no Hourglass, as chaves de descriptografia ficam apenas no navegador do cliente. Por isso, a abordagem híbrida utiliza HTTP direto com cookies criptografados quando disponível e injeção determinística em WebView quando há E2E.
                </p>
                <div className="relative">
                  <button
                    type="button"
                    onClick={handleCopyBridgeScript}
                    className="min-h-[44px] absolute top-2 right-2 px-3 py-1 rounded-lg bg-[#2756CA] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {copiedBridge ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copiar JS</span>
                      </>
                    )}
                  </button>
                  <pre className="p-3 pr-24 rounded-xl bg-[#111015] text-[#F4F4F6]/90 text-[11px] font-mono overflow-x-auto max-h-40">
                    {WEBVIEW_EXTRACTION_BRIDGE_JS}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
