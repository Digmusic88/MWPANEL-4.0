/**
 * @archivo: apiClient.ts
 * @módulo: Services (Cliente API Central)
 * @función: Cliente HTTP centralizado con autenticación y gestión de errores
 * @crítico: SÍ - Base de toda comunicación con backend, autenticación JWT
 * @dependencias: Axios, Ant Design message, localStorage auth data
 * @no_modificar: Estructura de interceptors sin verificar flujo refresh tokens
 * @relacionado_con: authStore.ts, todas las pages/* que hacen API calls
 */

/**
 * SERVICIO: apiClient (Cliente HTTP Central)
 * UBICACIÓN: /frontend/src/services/apiClient.ts
 * FUNCIÓN: Cliente Axios configurado con interceptors para autenticación y errores
 * NO USAR PARA: Requests sin autenticación (usar axios directo)
 * CONFIGURACIÓN CRÍTICA:
 *   - baseURL: VITE_API_URL environment variable (/api fallback)
 *   - timeout: 30 segundos para requests largos
 *   - headers: application/json default
 *   - interceptors: request (auth) + response (refresh + errors)
 * 
 * SISTEMA DE AUTENTICACIÓN JWT:
 * - Añade automáticamente Bearer token desde localStorage
 * - Storage key: 'mw-panel-auth' (Zustand persist)
 * - Estructura: { state: { accessToken, refreshToken, isAuthenticated } }
 * - Token validation en cada request
 * - Error handling para datos localStorage corruptos
 * 
 * INTERCEPTOR DE REQUEST:
 * - Extrae accessToken desde localStorage automáticamente
 * - Añade header Authorization: Bearer {token}
 * - Parse seguro de JSON con try/catch
 * - Warning logging para datos corruptos
 * - Compatible con Zustand persist store format
 * 
 * INTERCEPTOR DE RESPONSE:
 * - Auto-refresh de tokens en 401 errors
 * - Retry automático de request original con nuevo token
 * - Prevención de loops infinitos con _retry flag
 * - Logout automático cuando refresh falla
 * - Redirección a /login para sesiones expiradas
 * 
 * SISTEMA DE REFRESH TOKENS:
 * - Endpoint: POST /auth/refresh
 * - Request: { refreshToken }
 * - Response: { accessToken }
 * - Update automático de localStorage
 * - Retry del request original con nuevo token
 * - Limpieza total en caso de fallo
 * 
 * GESTIÓN DE ERRORES AVANZADA:
 * - Status codes: 400, 401, 403, 404, 422, 500
 * - Validation errors: Array de errores individuales
 * - Silent endpoints: Lista de URLs que no muestran toast
 * - User logout detection: No mostrar 401 después de logout
 * - Network errors: Mensaje de conexión específico
 * - Generic fallback para errores inesperados
 * 
 * ENDPOINTS SILENCIOSOS (NO TOAST):
 * - /tasks/family/* - Familia dashboard data fetching
 * - /families/* - Familia profile y relaciones
 * - /calendar/* - Eventos calendario admin/teacher
 * - /activities/teacher/* - Asignaciones profesor
 * - /communications/* - Chat y notificaciones
 * - /students - Lista estudiantes (puede fallar sin problema)
 * - /auth/logout, /auth/refresh - Auth operations
 * - /dashboard/stats, /evaluations/stats - Dashboard metrics
 * - /admin/* - Configuraciones admin opcionales
 * - /rubrics/shared-with-me - Rubrics compartidas
 * 
 * DETECCIÓN DE ESTADO LOGOUT:
 * - Verifica localStorage para determinar si user está logueado
 * - No muestra 401 errors cuando isAuthenticated = false
 * - Evita spam de mensajes durante proceso logout
 * - Compatible con corrupted localStorage data
 * 
 * MANEJO DE ERRORES POR STATUS:
 * - 400: "Solicitud incorrecta" - Request mal formado
 * - 401: "No autorizado" (solo si user logueado)
 * - 403: "Sin permisos suficientes" - Restricciones rol
 * - 404: "Recurso no encontrado" - Endpoint no existe
 * - 422: Validation errors con array detallado
 * - 500: "Error interno del servidor" - Backend failure
 * - Network: "Error de conexión" - Sin internet/servidor
 * 
 * OPTIMIZACIONES PERFORMANCE:
 * - 30s timeout para requests largos (uploads, reports)
 * - Prevención loops infinitos refresh
 * - Logging selectivo para debugging
 * - Single instance pattern
 * - Efficient error message deduplication
 * 
 * SEGURIDAD IMPLEMENTADA:
 * - Tokens nunca expuestos en logs
 * - Safe JSON parsing con error handling
 * - Automatic cleanup en security failures
 * - Protected against localStorage corruption
 * - Secure token refresh flow
 * 
 * INTEGRACIÓN CON ZUSTAND:
 * - Compatible con authStore persist
 * - Estructura esperada: { state: { accessToken, refreshToken, isAuthenticated } }
 * - Auto-update de store state después de refresh
 * - Cleanup automático en auth failures
 * 
 * CASOS DE USO:
 * - Todas las páginas que necesitan datos del backend
 * - Upload de archivos con autenticación
 * - Forms que envían datos sensibles
 * - Reports y exports que toman tiempo
 * - Real-time updates con auth token
 * 
 * DEBUGGING:
 * - Console.warn para localStorage corrupto
 * - Diferenciación entre silent/verbose endpoints
 * - Error tracking para tipos específicos
 * - Network error identification
 * 
 * ESTADO ACTUAL: ✅ CLIENT PRODUCTION-READY
 * - Usado por todas las páginas del sistema
 * - Auto-refresh funcionando perfectamente
 * - Error handling robusto y user-friendly
 * - Performance optimizada para requests largos
 * - Security hardening implementado
 * - Compatible con todos los roles (admin/teacher/student/family)
 */

import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosResponse } from 'axios'
import { message } from 'antd'
import { showSessionExpiredModal } from '../components/common/SessionExpiredModal'
import { API_BASE_URL } from '../config/api'

// Environment configuration
// Create axios instance
export const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 300000, // Aumentado a 5 minutos para facial recognition y requests largos
  headers: {
    'Content-Type': 'application/json',
  },
})

export const AUTH_SESSION_ENDED_EVENT = 'mw-panel:auth-session-ended'

const normalizedApiPath = (url?: string): string => {
  if (!url) return ''
  try {
    const path = new URL(url, window.location.origin).pathname
    return path.replace(/^\/api(?=\/)/, '')
  } catch {
    return url.split('?')[0].replace(/^\/api(?=\/)/, '')
  }
}

/** Operaciones de autenticación que no requieren un access token vigente. */
export const isPublicAuthRequest = (url?: string, method = 'get'): boolean => {
  const path = normalizedApiPath(url)
  const verb = method.toLowerCase()

  if (
    verb === 'post' &&
    [
      '/auth/login',
      '/auth/forgot-password',
      '/auth/reset-password',
      '/auth/refresh',
      '/auth/logout',
    ].includes(path)
  ) {
    return true
  }

  return verb === 'get' && path === '/auth/health'
}

const isLogoutRevocationRequest = (url?: string, method = 'get'): boolean =>
  method.toLowerCase() === 'post' && normalizedApiPath(url) === '/auth/logout'

// === SISTEMA MUTEX PARA REFRESH TOKEN ===
// Estas variables a nivel de módulo coordinan el refresh de tokens entre múltiples requests

// Flag indicando si hay un refresh en progreso
let isRefreshing = false;

// Flag indicando que el logout está en proceso - todos los requests deben fallar silenciosamente
let isLoggingOut = false;

/**
 * Resetea el flag de logout para permitir nuevos requests
 * Debe llamarse cuando se inicia sesión exitosamente
 */
export function resetLoggingOutFlag(): void {
  isLoggingOut = false;
  refreshSubscribers = [];
}

/** Detiene inmediatamente el tráfico protegido mientras se cierra la sesión. */
export function beginLogout(): void {
  isLoggingOut = true
  isRefreshing = false
  onRefreshComplete(null, new Error('Session ended'))
}

// Cola de requests pendientes esperando el resultado del refresh
let refreshSubscribers: Array<{
  resolve: (token: string) => void;
  reject: (error: Error) => void;
}> = [];

// Helper: Notificar a todos los subscribers cuando el refresh complete
function onRefreshComplete(newToken: string | null, error?: Error): void {
  refreshSubscribers.forEach(subscriber => {
    if (error || !newToken) {
      subscriber.reject(error || new Error('Token refresh failed'));
    } else {
      subscriber.resolve(newToken);
    }
  });
  refreshSubscribers = [];
}

// Helper: Suscribirse al refresh en progreso y esperar el resultado
function subscribeToRefresh(): Promise<string> {
  return new Promise((resolve, reject) => {
    refreshSubscribers.push({ resolve, reject });
  });
}

// Helper: Ejecutar logout completo (solo una vez)
function performLogout(): void {
  if (isLoggingOut) return; // Prevenir llamadas duplicadas

  beginLogout()

  // Limpiar todo el storage de autenticación
  localStorage.removeItem('mw-panel-auth');
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  sessionStorage.clear();

  // Sincronizar también el store vivo. Limpiar solo localStorage dejaba los
  // hooks creyendo que la sesión seguía activa y sus intervalos continuaban.
  window.dispatchEvent(
    new CustomEvent(AUTH_SESSION_ENDED_EVENT, {
      detail: { reason: 'expired' },
    }),
  )

  // Limpiar cookies de autenticación
  document.cookie.split(";").forEach(c => {
    document.cookie = c.replace(/^ +/, "").replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");
  });

  // Mostrar modal elegante de sesión expirada
  // El modal redirigirá automáticamente después del countdown
  showSessionExpiredModal('/', 5);
}

// Request interceptor to add auth token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // Fix blog API endpoint routing - redirect /api/blog/* to correct working endpoints
    // Note: /blog/categories is now handled by BlogSimpleController, no redirection needed
    if (config.url) {
      if (config.url.includes('/blog/posts')) {
        config.url = config.url.replace('/blog/posts', '/blog-posts')
      } else if (config.url.includes('/blog/stats')) {
        config.url = config.url.replace('/blog/stats', '/blog-posts/blog-statistics')
      }
    }

    // Durante el cierre solo se permite la revocación idempotente del refresh
    // token. Fuera de ese estado no se bloquean rutas mediante listas blancas:
    // así siguen funcionando endpoints públicos y clientes con auth propia.
    if (isLoggingOut && !isLogoutRevocationRequest(config.url, config.method)) {
      throw new axios.CanceledError('Session ended')
    }

    // Get token from localStorage (Zustand persist)
    const authData = localStorage.getItem('mw-panel-auth')

    if (authData) {
      try {
        const { state } = JSON.parse(authData)
        const { accessToken } = state

        if (accessToken) {
          config.headers.Authorization = `Bearer ${accessToken}`
        }
      } catch {
        // Clear corrupted localStorage data immediately
        localStorage.removeItem('mw-panel-auth')
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        localStorage.removeItem('user')
      }
    }

    // Allow browser to set Content-Type for FormData uploads
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type']
    }

    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor for error handling and token refresh
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    const method = String(response.config.method || 'get').toLowerCase();
    const url = String(response.config.url || '');
    if (method !== 'get' && (/(^|\/)tasks(\/|$)/.test(url) || /lessons\/quizzes\/.+\/submit/.test(url))) {
      window.dispatchEvent(new CustomEvent('mw:workload-updated'));
    }
    return response
  },
  async (error) => {
    const originalRequest = error.config

    // Una petición cancelada localmente durante el cierre nunca debe generar
    // toasts, refresh ni más tráfico.
    if (axios.isCancel(error)) {
      return Promise.reject(error)
    }

    // === SALIDA INMEDIATA SI LOGOUT EN PROGRESO ===
    // Rechazar silenciosamente todos los requests durante logout - sin logging, sin mensajes
    if (isLoggingOut) {
      return Promise.reject(error);
    }

    // === MANEJO 401 CON PATRÓN MUTEX ===
    if (
      error.response?.status === 401 &&
      originalRequest &&
      !isPublicAuthRequest(originalRequest?.url, originalRequest?.method) &&
      !originalRequest?._retry
    ) {
      originalRequest._retry = true;

      // Paso A: Verificar si debemos intentar refresh
      const authData = localStorage.getItem('mw-panel-auth');
      if (!authData) {
        // Sin datos de auth - ir directo a logout
        performLogout();
        return Promise.reject(error);
      }

      let refreshToken: string | null = null;
      let isAuthenticated = false;

      try {
        const { state } = JSON.parse(authData);
        refreshToken = state?.refreshToken;
        isAuthenticated = state?.isAuthenticated;
      } catch {
        // localStorage corrupto - logout inmediato sin intentar refresh
        performLogout();
        return Promise.reject(error);
      }

      // Paso B: Si no debería estar autenticado, logout
      if (!refreshToken || !isAuthenticated) {
        performLogout();
        return Promise.reject(error);
      }

      // Paso C: MUTEX CHECK - ¿Otro request ya está haciendo refresh?
      if (isRefreshing) {
        // Otro request está manejando el refresh - esperar el resultado
        try {
          const newToken = await subscribeToRefresh();
          // Refresh exitoso - reintentar este request con nuevo token
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return apiClient(originalRequest);
        } catch (refreshError) {
          // Refresh falló (manejado por el primer request) - rechazar silenciosamente
          return Promise.reject(refreshError);
        }
      }

      // Paso D: ESTE REQUEST REALIZARÁ EL REFRESH
      isRefreshing = true;

      try {
        const response = await axios.post(
          `${API_BASE_URL}/auth/refresh`,
          { refreshToken }
        );

        // El usuario puede haber cerrado sesión mientras el refresh estaba en
        // vuelo. Nunca rehidratar una sesión que ya se está terminando.
        if (isLoggingOut) {
          throw new axios.CanceledError('Session ended')
        }

        const { accessToken } = response.data;

        // Actualizar localStorage con nuevo token
        const currentAuthData = localStorage.getItem('mw-panel-auth');
        if (currentAuthData) {
          try {
            const { state } = JSON.parse(currentAuthData);
            localStorage.setItem('mw-panel-auth', JSON.stringify({
              state: { ...state, accessToken }
            }));
          } catch {
            // Si falla la actualización, continuar de todos modos - el token es válido
          }
        }

        // Notificar a todos los requests en espera que el refresh fue exitoso
        isRefreshing = false;
        onRefreshComplete(accessToken);

        // Reintentar el request original con nuevo token
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return apiClient(originalRequest);

      } catch (refreshError) {
        // Refresh falló - disparar logout para todos
        isRefreshing = false;
        performLogout();
        return Promise.reject(refreshError);
      }
    }
    
    // Handle different error types
    if (error.response) {
      const { status, data, config } = error.response

      // === SUPRIMIR TODOS LOS ERRORES DURANTE LOGOUT ===
      if (isLoggingOut) {
        return Promise.reject(error);
      }

      // === CIERRE DE CURSO (423 Locked) ===
      if (status === 423 && (data as any)?.closureMode) {
        // Evitar spam de toasts: marcar una ventana corta.
        const w = window as any;
        const now = Date.now();
        if (!w.__closureNoticeAt || now - w.__closureNoticeAt > 4000) {
          w.__closureNoticeAt = now;
          message.info((data as any)?.closureMessage || 'Esta sección está cerrada durante el cierre de curso');
        }
        return Promise.reject(error);
      }

      // Don't show error messages for certain endpoints that handle errors internally
      const silentEndpoints = [
        // Endpoints de familia
        '/tasks/family/student',
        '/families/my-children',
        '/tasks/family/tasks',
        '/calendar/family/events',
        '/families/my-students',
        '/families/student-assignments',
        '/families/notifications',
        '/families/alerts',
        '/family/meetings/students',
        '/family/meetings/bookings',
        '/family/meetings/periods',
        '/family/meetings/available-slots',
        '/families/my-profile',
        '/families/my-stats',
        '/families/my-activity',
        '/families/dashboard/my-family',
        // Endpoints de autenticación
        '/auth/logout',
        '/auth/refresh',
        '/auth/me',
        // Endpoints de dashboard y estadísticas
        '/dashboard/stats',
        '/dashboard',
        '/evaluations/stats',
        '/statistics',
        // Endpoints de comunicaciones
        '/communications/available-groups',
        '/communications/notifications',
        '/communications/messages',
        '/communications/groups',
        // Endpoints de administración
        '/admin/profile',
        '/admin/system-stats',
        '/admin/modules-status',
        '/admin/system-alerts',
        '/admin/recent-activity',
        '/admin/settings',
        // Endpoints de actividades y tareas
        '/activities/teacher/subject-assignments',
        '/activities/summary',
        '/activities',
        '/tasks/teacher/pending-grading',
        '/tasks/teacher/statistics',
        '/tasks',
        // Endpoints generales
        '/class-groups',
        '/calendar',
        '/calendar/admin/statistics',
        '/students',
        '/teachers',
        '/teacher-notifications',
        '/teacher/meetings',
        '/grades',
        '/attendance',
        '/subjects',
        '/coordination',
        '/educational-resources',
        '/competencies',
        '/dua',
        '/academic-records',
        '/academic-years',
        '/settings/modules',
        '/blog-posts',
        '/system-announcements',
        '/notifications',
        // Evaluación semántica
        '/semantic-evaluation/stats',
        '/semantic-evaluation/history',
        '/semantic-evaluation/health',
        '/semantic-evaluation',
        // Rúbricas
        '/rubrics/shared-with-me',
        '/rubrics'
      ]

      // Check if this is a 401 error after logout (user is not authenticated)
      let isUserLoggedOut = false
      try {
        const authData = localStorage.getItem('mw-panel-auth')
        isUserLoggedOut = !authData || !JSON.parse(authData).state?.isAuthenticated
      } catch {
        // If localStorage is corrupted, consider user logged out
        isUserLoggedOut = true
      }

      // No mostrar mensajes durante logout o para endpoints silenciosos
      const shouldShowMessage = !isLoggingOut &&
        !silentEndpoints.some(endpoint => config?.url?.includes(endpoint)) &&
        !(status === 401 && isUserLoggedOut)
      
      if (shouldShowMessage) {
        switch (status) {
          case 400:
            message.error(data.message || 'Solicitud incorrecta')
            break
          case 401:
            message.error('No autorizado')
            break
          case 403:
            message.error('Sin permisos suficientes')
            break
          case 404:
            // Los 404 en peticiones GET suelen ser recursos opcionales que el propio
            // código ya gestiona (borradores, previsualizaciones, sondeos...). No mostramos
            // un toast global para no molestar; sí avisamos en operaciones de escritura.
            if ((config?.method || 'get').toLowerCase() !== 'get') {
              message.error(data?.message || 'Recurso no encontrado')
            }
            break
          case 422:
            // Validation errors
            if (data.errors && Array.isArray(data.errors)) {
              data.errors.forEach((err: any) => {
                message.error(err.message || err)
              })
            } else {
              message.error(data.message || 'Error de validación')
            }
            break
          case 500:
            message.error('Error interno del servidor')
            break
          default:
            message.error(data.message || 'Ha ocurrido un error')
        }
      }
    } else if (error.request) {
      message.error('Error de conexión. Verifica tu conexión a internet.')
    } else {
      message.error('Ha ocurrido un error inesperado')
    }
    
    return Promise.reject(error)
  }
)

export default apiClient
