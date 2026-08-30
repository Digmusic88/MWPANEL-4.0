import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import helmet from 'helmet';

function requireSecret(name: string, minLength = 1): string {
  const value = process.env[name]?.trim();
  if (!value || value.length < minLength) {
    throw new Error(`${name} debe estar configurada y tener al menos ${minLength} caracteres`);
  }
  return value;
}

async function bootstrap() {
  requireSecret('JWT_SECRET', 32);
  requireSecret('DB_PASS', 1);
  requireSecret('SECRETARIA_CRYPTO_KEY', 32);
  const app = await NestFactory.create(AppModule);
  app.use(helmet({
    contentSecurityPolicy: false, // La CSP de la SPA se aplica en el nginx público.
    crossOriginResourcePolicy: { policy: 'same-site' },
  }));
  app.use((_request, response, next) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Pragma', 'no-cache');
    next();
  });
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const productionOrigin = /^https:\/\/([a-z0-9-]+\.)*mundoworld\.school$/i.test(origin);
      const localOrigin = process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      // Un origen no permitido recibe la respuesta sin cabeceras CORS: el navegador
      // la bloquea sin convertir una petición ajena en un error 500 del servidor.
      callback(null, productionOrigin || localOrigin);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT || 3010, '0.0.0.0');
  console.log(`🗂️  Secretaría API en puerto ${process.env.PORT || 3010}`);
}
bootstrap();
