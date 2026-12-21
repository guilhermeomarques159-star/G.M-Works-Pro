'use client';

import React from 'react';
import Image from 'next/image';
import {
  LOGOTIPO_DATA_URI,
  LOGOTIPO_HEIGHT,
  LOGOTIPO_WIDTH,
} from '@/src/assets/logotipo-data';

export default function AppSplashScreen() {
  return (
    <div
      role="status"
      aria-label="Carregando G.M Works Pro"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#F4F4F6] dark:bg-[#111015] pt-safe-header pb-safe px-safe select-none"
    >
      <div className="flex flex-col items-center justify-center gap-4 px-6 structural-media-lock">
        <div className="flex items-center justify-center gap-3 sm:gap-3.5 min-w-0">
          <Image
            src={LOGOTIPO_DATA_URI}
            alt="G.M Works Pro"
            width={LOGOTIPO_WIDTH}
            height={LOGOTIPO_HEIGHT}
            unoptimized
            priority
            decoding="sync"
            draggable={false}
            className="h-14 min-[380px]:h-16 sm:h-20 w-auto shrink-0 object-contain structural-media-lock"
          />
          <span className="font-display text-[36px] min-[380px]:text-[42px] sm:text-[52px] font-bold tracking-tight leading-none whitespace-nowrap">
            <span className="text-black dark:text-white">Works</span>{' '}
            <span className="text-[#0E588C] dark:text-[#2B7EC1]">Pro</span>
          </span>
        </div>
        <div className="h-[3px] w-28 sm:w-36 rounded-full bg-gradient-to-r from-[#2756CA] via-[#765528] to-[#244437] opacity-90" />
      </div>
    </div>
  );
}
