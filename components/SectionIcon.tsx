'use client';

import React from 'react';
import Image from 'next/image';
import { MeetingSection } from '@/lib/types';
import tesourosImg from '@/src/assets/tesouros.jpg';
import ministerioImg from '@/src/assets/ministerio.jpg';
import vidaCristaImg from '@/src/assets/vida-crista.jpg';

interface SectionIconProps {
  section: MeetingSection;
  className?: string;
}

export default function SectionIcon({
  section,
  className = 'w-9 h-9 sm:w-10 sm:h-10 rounded-xl',
}: SectionIconProps) {
  if (section === 'tesouros') {
    return (
      <div
        className={`${className} overflow-hidden shrink-0 shadow-xs bg-[#007670] structural-media-lock`}
      >
        <Image
          src={tesourosImg}
          alt="Tesouros da Palavra de Deus"
          width={80}
          height={80}
          unoptimized
          draggable={false}
          className="w-full h-full object-cover structural-media-lock"
        />
      </div>
    );
  }

  if (section === 'ministerio') {
    return (
      <div
        className={`${className} overflow-hidden shrink-0 shadow-xs bg-[#B67C00] structural-media-lock`}
      >
        <Image
          src={ministerioImg}
          alt="Faça Seu Melhor no Ministério"
          width={80}
          height={80}
          unoptimized
          draggable={false}
          className="w-full h-full object-cover structural-media-lock"
        />
      </div>
    );
  }

  if (section === 'vida_crista') {
    return (
      <div
        className={`${className} overflow-hidden shrink-0 shadow-xs bg-[#961526] structural-media-lock`}
      >
        <Image
          src={vidaCristaImg}
          alt="Nossa Vida Cristã"
          width={80}
          height={80}
          unoptimized
          draggable={false}
          className="w-full h-full object-cover structural-media-lock"
        />
      </div>
    );
  }

  if (section === 'discurso_publico') {
    return (
      <div
        className={`${className} overflow-hidden shrink-0 shadow-xs bg-[#2756CA] structural-media-lock`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full structural-media-lock"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M22 36H78L73 48H27L22 36Z"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M62 36C64 23 58 17 50 18"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="46" cy="19" r="4.5" fill="#FFFFFF" />
          <path
            d="M40 48L38 78"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M60 48L62 78"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M26 78H74L77 86H23L26 78Z"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (section === 'sentinela') {
    return (
      <div
        className={`${className} overflow-hidden shrink-0 shadow-xs bg-[#244437] structural-media-lock`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 100 100"
          className="w-full h-full structural-media-lock"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M27 29V17H37V23H45V17H55V23H63V17H73V29"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24 29H76L72 38H28L24 29Z"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 38L27 85H73L68 38"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M43 66V54A7 7 0 0 1 57 54V66H43Z"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <line
            x1="20"
            y1="85"
            x2="80"
            y2="85"
            stroke="#FFFFFF"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  return null;
}
