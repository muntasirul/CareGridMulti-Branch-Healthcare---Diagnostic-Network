import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { SanitizeInputPipe } from './common/pipes/sanitize-input.pipe';
import { assertProductionSecrets, getAllowedOrigins } from './common/utils/security.util';

export function configureApp(app: INestApplication) {
  assertProductionSecrets();

  // Trust reverse proxy headers (Vercel / Render / Railway) for accurate req.ip throttling & audit logs
  const httpAdapter = app.getHttpAdapter();
  const expressApp = httpAdapter?.getInstance?.();
  if (expressApp && typeof expressApp.set === 'function') {
    expressApp.set('trust proxy', 1);
    expressApp.disable('x-powered-by');
  }

  // Strict request body size caps to mitigate JSON / form payload amplification DoS
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: true, limit: '256kb' }));
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({
        statusCode: 413,
        errorCode: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum permitted size of 256 KB.',
        timestamp: new Date().toISOString(),
        path: req.originalUrl || req.url,
      });
    }
    if (err instanceof SyntaxError && (err as any)?.status === 400) {
      return res.status(400).json({
        statusCode: 400,
        errorCode: 'MALFORMED_JSON',
        message: 'Malformed JSON payload.',
        timestamp: new Date().toISOString(),
        path: req.originalUrl || req.url,
      });
    }
    return next(err);
  });

  // Strict Helmet security headers across API routes; Swagger UI path permits its own CDN scripts if enabled
  const strictApiHelmet = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    hsts: {
      maxAge: 63072000,
      includeSubDomains: true,
      preload: true,
    },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  });

  const docsHelmet = helmet({
    contentSecurityPolicy: false,
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/docs')) {
      return docsHelmet(req, res, next);
    }
    return strictApiHelmet(req, res, next);
  });

  // Prevent browsers, shared clinic workstations, and edge proxies from caching PHI / medical payloads
  app.use('/api/v1', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(cookieParser());

  const allowedOrigins = new Set(getAllowedOrigins());
  app.enableCors({
    origin: (origin, callback) => {
      // Allow server-to-server / same-origin proxy calls with no Origin header
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Correlation-Id'],
    exposedHeaders: ['X-Correlation-Id', 'X-Idempotent-Replayed', 'Content-Disposition'],
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new SanitizeInputPipe(),
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // OpenAPI / Swagger stays completely invisible in the frontend UI,
  // and can be disabled entirely on the API server via ENABLE_SWAGGER=false.
  if (process.env.ENABLE_SWAGGER !== 'false') {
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
}

// Warm-cached Express handler for Vercel Functions (Fluid Compute)
let cachedServerPromise: Promise<(req: any, res: any) => void> | null = null;

async function getServerlessHandler() {
  if (!cachedServerPromise) {
    cachedServerPromise = (async () => {
      const app = await NestFactory.create(AppModule, { bodyParser: false });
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
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureApp(app);

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  console.log(`[caregrid-api] Listening on http://localhost:${port}/api/v1`);
}

if (require.main === module && process.env.VERCEL !== '1') {
  void bootstrap();
}
