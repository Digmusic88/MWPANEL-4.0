import { useState, useEffect } from 'react';
import apiClient from '@services/apiClient';
import { useAuthStore } from '@store/authStore';
import { UserRole } from '@/types/user';

interface UsePendingAttendanceRequestsResult {
  pendingCount: number;
  loading: boolean;
  error: string | null;
  refreshCount: () => void;
}

export const usePendingAttendanceRequests =
  (): UsePendingAttendanceRequestsResult => {
    const [pendingCount, setPendingCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { user } = useAuthStore();

    const fetchPendingCount = async () => {
      // Only fetch for teachers
      if (!user || user.role !== UserRole.TEACHER) {
        setPendingCount(0);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        const response = await apiClient.get(
          '/attendance/requests/pending/mine'
        );
        const pending = Array.isArray(response.data) ? response.data : [];
        setPendingCount(pending.length);
      } catch (error: any) {
        console.error(
          'Error fetching pending attendance requests count:',
          error
        );
        setError('Error al cargar solicitudes pendientes');
        setPendingCount(0);
      } finally {
        setLoading(false);
      }
    };

    const refreshCount = () => {
      fetchPendingCount();
    };

    useEffect(() => {
      fetchPendingCount();

      const handleAcademicUpdate = (event: Event) => {
        const detail = (event as CustomEvent<{ entityType?: string }>).detail;
        if (detail?.entityType === 'attendance_request') {
          void fetchPendingCount();
        }
      };
      window.addEventListener('mw:academic-updated', handleAcademicUpdate);

      // Refresh count every 5 minutes to reduce API load
      const interval = setInterval(fetchPendingCount, 300000);

      return () => {
        clearInterval(interval);
        window.removeEventListener('mw:academic-updated', handleAcademicUpdate);
      };
    }, [user]);

    return {
      pendingCount,
      loading,
      error,
      refreshCount,
    };
  };
