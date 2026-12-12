'use client';

import dynamic from 'next/dynamic';

const MainWorkspace = dynamic(() => import('./MainWorkspace'), {
  ssr: false,
  loading: () => (
    <div className="h-[100dvh] w-full bg-[#F4F4F6] dark:bg-[#111015]" />
  ),
});

export default function ClientWorkspace() {
  return <MainWorkspace />;
}
