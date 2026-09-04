import { useEffect, useState } from 'react';

/**
 * Increments whenever the authenticated WebSocket receives an academic update.
 * Screens can include the revision in their data-loading effect so open tabs do
 * not keep working with a stale group, membership or timetable.
 */
export function useAcademicUpdateRevision(): number {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const refresh = () => setRevision((current) => current + 1);
    window.addEventListener('mw:academic-updated', refresh);
    return () => window.removeEventListener('mw:academic-updated', refresh);
  }, []);

  return revision;
}

export default useAcademicUpdateRevision;
