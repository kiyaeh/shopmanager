'use client';
import { useDateFormat } from '@/components/providers/EthiopianDateProvider';
import { formatEthiopian } from '@/lib/ethiopian-date';
import { useState, useEffect } from 'react';

export function DisplayDate({ date }: { date: Date | string }) {
  const { format } = useDateFormat();
  const [mounted, setMounted] = useState(false);
  const d = typeof date === 'string' ? new Date(date) : date;

  useEffect(() => {
    setMounted(true);
  }, []);

  // Render Ethiopian date consistently on server and before hydration
  // After hydration, reflect the user's localStorage preference
  if (!mounted || format === 'ethiopian') {
    return <span suppressHydrationWarning>{formatEthiopian(d)}</span>;
  }
  return <span>{d.toLocaleDateString('en-GB')}</span>;
}
