import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

export function configureApp(app: INestApplication) {
  // Trust reverse proxy headers (Vercel / Render / Railway) for accurate req.ip throttling & audit logs
  const httpAdapter = app.getHttpAdapter();
  const expressApp = httpAdapter?.getInstance?.();
  if (expressApp && typeof expressApp.set === 'function') {
    expressApp.set('trust proxy', 1);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    exposedHeaders: ['X-Correlation-Id', 'X-Idempotent-Replayed', 'Content-Disposition'],
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('CareGrid Healthcare & Diagnostic Operations API')
    .setDescription(
      'Production-grade multi-branch healthcare & diagnostic center platform featuring concurrency-safe slot booking (advisory locks + PostgreSQL partial unique index), automated doctor schedule disruption cascade, real-time WebSocket queue tracking, diagnostic sample-to-verified-report state machine with Optimistic Concurrency Control (409), PDF report generation, row-locked ACID financial ledger, transactional outbox notifications, and immutable audit trail.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
    },
    ...(process.env.VERCEL === '1'
      ? {
          customCssUrl:
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui.min.css',
          customJs: [
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-bundle.js',
            'https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/5.17.14/swagger-ui-standalone-preset.js',
          ],
        }
      : {}),
  });
}

// Warm-cached Express handler for Vercel Functions (Fluid Compute)
let cachedServerPromise: Promise<(req: any, res: any) => void> | null = null;

async function getServerlessHandler() {
  if (!cachedServerPromise) {
    cachedServerPromise = (async () => {
      const app = await NestFactory.create(AppModule);
      configureApp(app);
      await app.init();
      return app.getHttpAdapter().getInstance();
    })();
  }
  return cachedServerPromise;
}

export default async function handler(req: any, res: any) {
  const expressInstance = await getServerlessHandler();
  return expressInstance(req, res);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  console.log(`[caregrid-api] Listening on http://localhost:${port}/api/v1`);
  console.log(`[caregrid-api] OpenAPI Swagger UI at http://localhost:${port}/api/docs`);
}

if (require.main === module && process.env.VERCEL !== '1') {
  void bootstrap();
}
