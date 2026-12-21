'use client';

import dynamic from 'next/dynamic';
import AppSplashScreen from './AppSplashScreen';

const MainWorkspace = dynamic(() => import('./MainWorkspace'), {
  ssr: false,
  loading: () => <AppSplashScreen />,
});

export default function ClientWorkspace() {
  return <MainWorkspace />;
}
