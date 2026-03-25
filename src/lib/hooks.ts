'use client';

import { useState, useEffect, useCallback } from 'react';

export function useFetch<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fetch error');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { data, loading, error, refetch: fetchData, setData };
}

export function useActiveJob() {
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem('activeJobId');
    if (stored) setActiveJobId(stored);
  }, []);

  const setJob = (id: string) => {
    localStorage.setItem('activeJobId', id);
    setActiveJobId(id);
  };

  return { activeJobId, setJob };
}

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDate(d: string): string {
  const [y, m, day] = d.split('-');
  return `${m}/${day}/${y}`;
}

export function getWeekDates(dateStr: string): string[] {
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  return Array.from({ length: 7 }, (_, i) => {
    const dd = new Date(monday);
    dd.setDate(monday.getDate() + i);
    return dd.toISOString().split('T')[0];
  });
}

export function calcHoursClient(clock_in: string | null, clock_out: string | null, lunch_minutes: number): { regular: number; overtime: number; total: number } {
  if (!clock_in || !clock_out) return { regular: 0, overtime: 0, total: 0 };
  const [inH, inM] = clock_in.split(':').map(Number);
  const [outH, outM] = clock_out.split(':').map(Number);
  const totalMinutes = (outH * 60 + outM) - (inH * 60 + inM) - lunch_minutes;
  const totalHours = Math.max(0, totalMinutes / 60);
  // Daily hours — OT is calculated weekly (over 40), not daily
  return {
    regular: Math.round(totalHours * 100) / 100,
    overtime: 0, // OT determined at weekly level, not per-day
    total: Math.round(totalHours * 100) / 100,
  };
}

export function calcWeeklyOT(weeklyTotalHours: number): { regular: number; overtime: number } {
  const regular = Math.min(weeklyTotalHours, 40);
  const overtime = Math.max(0, weeklyTotalHours - 40);
  return {
    regular: Math.round(regular * 100) / 100,
    overtime: Math.round(overtime * 100) / 100,
  };
}
