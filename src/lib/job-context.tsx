'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Job } from './types';

interface JobContextType {
  jobs: Job[];
  activeJob: Job | null;
  setActiveJobId: (id: string) => void;
  refreshJobs: () => Promise<void>;
}

const JobContext = createContext<JobContextType>({
  jobs: [],
  activeJob: null,
  setActiveJobId: () => {},
  refreshJobs: async () => {},
});

export function JobProvider({ children }: { children: React.ReactNode }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [activeJobId, setActiveJobIdState] = useState<string | null>(null);

  const refreshJobs = useCallback(async () => {
    const res = await fetch('/api/jobs');
    const data = await res.json();
    setJobs(data);
  }, []);

  useEffect(() => {
    refreshJobs();
    const stored = localStorage.getItem('activeJobId');
    if (stored) setActiveJobIdState(stored);
  }, [refreshJobs]);

  const setActiveJobId = (id: string) => {
    localStorage.setItem('activeJobId', id);
    setActiveJobIdState(id);
  };

  const activeJob = jobs.find(j => j.id === activeJobId) || jobs[0] || null;

  // Auto-select first job
  useEffect(() => {
    if (jobs.length > 0 && !activeJobId) {
      setActiveJobId(jobs[0].id);
    }
  }, [jobs, activeJobId]);

  return (
    <JobContext.Provider value={{ jobs, activeJob, setActiveJobId, refreshJobs }}>
      {children}
    </JobContext.Provider>
  );
}

export const useJobs = () => useContext(JobContext);
