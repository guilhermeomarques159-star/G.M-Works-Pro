import type {NextConfig} from 'next';
import {PHASE_DEVELOPMENT_SERVER} from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    reactStrictMode: true,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      // Strict type-checking runs via `tsc --noEmit --incremental false` in the `build` script
      // before `next build` to avoid Next.js 15's internal worker hanging in low-memory containers.
      ignoreBuildErrors: true,
    },
    outputFileTracingExcludes: {
      '*': [
        'node_modules/@swc/**/*',
        'node_modules/eslint/**/*',
        'node_modules/eslint-config-next/**/*',
        'node_modules/@firebase/eslint-plugin-security-rules/**/*',
        'node_modules/typescript/**/*',
        '.next-dev/**/*',
        'public/assets/aistudio/**/*',
      ],
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    output: 'standalone',
    transpilePackages: ['motion'],
    experimental: {
      devtoolSegmentExplorer: false,
    },
    webpack: (config, {dev}) => {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === 'true') {
        config.watchOptions = {
          ignored: /.*/,
        };
      }
      return config;
    },
  };
}
