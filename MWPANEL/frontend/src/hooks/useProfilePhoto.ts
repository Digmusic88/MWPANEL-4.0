import { useMemo } from 'react';
import { API_BASE_URL, backendAssetUrl } from '../config/api';

/**
 * Hook personalizado para gestionar URLs de fotos de perfil de manera consistente
 * Maneja la construcción correcta de URLs y fallbacks
 */
export const useProfilePhoto = (avatarUrl?: string | null) => {
  const photoUrl = useMemo(() => {
    if (!avatarUrl) {
      return null;
    }

    // Si la URL ya es completa (empieza con http), la devolvemos tal como está
    if (avatarUrl.startsWith('http://') || avatarUrl.startsWith('https://')) {
      return avatarUrl;
    }

    // Corregir URLs que tengan /api/uploads/ prefix (error histórico)
    let correctedUrl = avatarUrl;
    if (avatarUrl.startsWith('/api/uploads/')) {
      correctedUrl = avatarUrl.replace('/api/uploads/', '/uploads/');
    }

    // Los uploads históricos pueden servirse desde el origen o bajo /api.
    if (correctedUrl.startsWith('/uploads/profiles/')) {
      return backendAssetUrl(correctedUrl);
    }

    if (correctedUrl.startsWith('/uploads/')) {
      return `${API_BASE_URL}${correctedUrl}`;
    }

    // Si es una ruta relativa que no empieza con /, agregarla
    if (!correctedUrl.startsWith('/')) {
      const fullPath = `/uploads/${correctedUrl}`;
      return `${API_BASE_URL}${fullPath}`;
    }

    // Para cualquier otra ruta relativa
    return `${API_BASE_URL}${correctedUrl}`;
  }, [avatarUrl]);

  return {
    photoUrl,
    hasPhoto: !!photoUrl,
    isLoading: false // Podemos expandir esto en el futuro para estados de carga
  };
};

/**
 * Hook alternativo que también maneja estados de error y carga
 */
export const useProfilePhotoWithState = (avatarUrl?: string | null) => {
  const { photoUrl, hasPhoto } = useProfilePhoto(avatarUrl);
  
  return {
    photoUrl,
    hasPhoto,
    isLoading: false,
    hasError: false, // Podemos implementar detección de errores en el futuro
  };
};

export default useProfilePhoto;
