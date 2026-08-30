const weakFragments = [
  'changeme',
  'change-me',
  'password',
  'your-',
  'example',
  'dev-only',
];

const knownWeakValues = new Set([
  'mwpanel123',
  'admin123!',
  'profesor123!',
  'estudiante123!',
  'familia123!',
]);

function requireValue(
  config: Record<string, unknown>,
  key: string,
  minimumLength = 1,
): string {
  const value = typeof config[key] === 'string' ? config[key].trim() : '';
  if (value.length < minimumLength) {
    throw new Error(
      `Configuración inválida: ${key} debe contener al menos ${minimumLength} caracteres.`,
    );
  }
  return value;
}

function rejectKnownPlaceholder(key: string, value: string): void {
  const normalized = value.toLowerCase();
  if (
    knownWeakValues.has(normalized) ||
    weakFragments.some(fragment => normalized.includes(fragment))
  ) {
    throw new Error(`Configuración insegura: ${key} contiene un valor de ejemplo conocido.`);
  }
}

/**
 * Validates the variables actually consumed by MW Panel. ConfigModule invokes
 * this before constructing database, authentication, or encryption services.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnvironment = String(config.NODE_ENV || 'development');
  if (!['development', 'production', 'test'].includes(nodeEnvironment)) {
    throw new Error('Configuración inválida: NODE_ENV no está reconocido.');
  }

  const port = Number(config.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Configuración inválida: PORT debe estar entre 1 y 65535.');
  }

  if (nodeEnvironment !== 'production') {
    return config;
  }

  const requiredSecrets = [
    ['DB_PASSWORD', 8],
    ['JWT_SECRET', 32],
    ['JWT_REFRESH_SECRET', 32],
    ['ADMIN_PASSWORD', 12],
  ] as const;

  for (const [key, minimumLength] of requiredSecrets) {
    const value = requireValue(config, key, minimumLength);
    rejectKnownPlaceholder(key, value);
  }

  requireValue(config, 'DB_HOST');
  requireValue(config, 'DB_USER');
  requireValue(config, 'DB_NAME');
  const adminEmail = requireValue(config, 'ADMIN_EMAIL');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error('Configuración inválida: ADMIN_EMAIL no es un correo válido.');
  }

  return config;
}
