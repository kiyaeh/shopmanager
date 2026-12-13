'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

interface FilterBarProps {
  pagePath: string;
  initialSearch?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
  initialStatus?: string;
  showStatus?: boolean;
}

export function FilterBar({
  pagePath,
  initialSearch = '',
  initialDateFrom = '',
  initialDateTo = '',
  initialStatus = '',
  showStatus = false,
}: FilterBarProps) {
  const [search, setSearch] = useState(initialSearch);
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [status, setStatus] = useState(initialStatus);
  const router = useRouter();

  const handleApply = () => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (status) params.set('status', status);
    router.push(`${pagePath}?${params.toString()}`);
  };

  const handleReset = () => {
    router.push(pagePath);
  };

  return (
    <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 p-4 flex flex-col md:flex-row gap-4 items-end">
      <div className="flex gap-2 flex-wrap w-full">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          className="flex-1 min-w-[200px] rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        {showStatus && (
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Status</option>
            <option value="COMPLETED">Completed</option>
            <option value="VOIDED">Voided</option>
          </select>
        )}
        <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">From</label>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
        />
        <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">To</label>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="rounded border border-zinc-300 dark:border-zinc-600 px-3 py-2 text-sm bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
        />
        <button
          onClick={handleApply}
          className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-medium hover:bg-indigo-700"
        >
          Apply
        </button>
        <button
          onClick={handleReset}
          className="rounded-lg border border-zinc-300 dark:border-zinc-600 px-4 py-2 text-sm text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Reset
        </button>
      </div>
    </div>
  );
}