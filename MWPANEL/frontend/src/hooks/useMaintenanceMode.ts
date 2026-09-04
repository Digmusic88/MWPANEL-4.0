import { useState, useEffect } from 'react';
import apiClient from '@services/apiClient';

interface MaintenanceStatus {
  enabled: boolean;
}

interface MaintenanceInfo {
  estimatedDuration?: number;
  retryAfter?: number;
}

export const useMaintenanceMode = () => {
  const [isMaintenanceMode, setIsMaintenanceMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [maintenanceInfo, setMaintenanceInfo] = useState<MaintenanceInfo>({});

  const checkMaintenanceStatus = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      // TEMP FIX: Skip maintenance check to allow user access
      // TODO: Fix maintenance endpoint authentication issue
      setIsMaintenanceMode(false);
      setMaintenanceInfo({});
      
      // Original code commented out until backend auth is fixed
      // const response = await apiClient.get<MaintenanceStatus>('/settings/maintenance/status');
      // setIsMaintenanceMode(response.data.enabled);
    } catch (err: any) {
      // If we get a 503 error, it means maintenance mode is active
      if (err.response?.status === 503) {
        setIsMaintenanceMode(true);
        
        // Extract maintenance information from error response
        const errorData = err.response?.data;
        if (errorData) {
          setMaintenanceInfo({
            estimatedDuration: errorData.estimatedDuration,
            retryAfter: errorData.retryAfter
          });
        }
      } else {
        console.warn('Could not check maintenance status:', err.message);
        setError(err.message);
        // Assume not in maintenance mode if we can't check
        setIsMaintenanceMode(false);
        setMaintenanceInfo({});
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkMaintenanceStatus();
  }, []);

  const retry = () => {
    checkMaintenanceStatus();
  };

  return {
    isMaintenanceMode,
    isLoading,
    error,
    retry,
    maintenanceInfo
  };
};
