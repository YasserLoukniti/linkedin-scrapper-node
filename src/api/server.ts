import express, { Application, Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import dotenv from 'dotenv';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from '../config/swagger';

import { profileRoutes } from './routes/profile.routes';
import { jobRoutes } from './routes/job.routes';
import { consentRoutes } from './routes/consent.routes';

import { connectMongoDB } from '../database/connections/mongodb';
import { connectRedis } from '../database/connections/redis';
import { QueueManager } from '../queue/QueueManager';

import { globalRateLimit, rateLimitMonitoring } from './middlewares/rateLimit.middleware';
import { Logger } from '../utils/Logger';

// Charger les variables d'environnement
dotenv.config();

const logger = new Logger('Server');

export class Server {
  private app: Application;
  private port: number;
  private queueManager: QueueManager;

  constructor(port: number = parseInt(process.env.PORT || '3100')) {
    this.app = express();
    this.port = port;
    this.queueManager = new QueueManager();
    
    this.setupMiddlewares();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupMiddlewares(): void {
    // Sécurité avec Helmet
    this.app.use(helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
        },
      },
    }));

    // CORS avec configuration spécifique
    this.app.use(cors({
      origin: (origin, callback) => {
        const allowedOrigins = process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3101', 'http://localhost:3100'];
        
        // Permettre les requêtes sans origine (ex: mobile apps, Postman)
        if (!origin) return callback(null, true);
        
        if (allowedOrigins.indexOf(origin) !== -1) {
          callback(null, true);
        } else {
          callback(new Error('Non autorisé par la politique CORS'));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
    }));

    // Compression des réponses
    this.app.use(compression());

    // Parsing du body
    this.app.use(express.json({ 
      limit: '10mb',
      strict: true
    }));
    this.app.use(express.urlencoded({ 
      extended: true, 
      limit: '10mb' 
    }));

    // Middleware de trust proxy pour les reverse proxies
    this.app.set('trust proxy', 1);

    // Rate limiting global (désactivable pour le développement)
    if (process.env.DISABLE_RATE_LIMITING !== 'true') {
      this.app.use('/api/', globalRateLimit);
      this.app.use('/api/', rateLimitMonitoring);
      logger.info('🛡️ Rate limiting activé');
    } else {
      logger.warn('⚠️ Rate limiting DÉSACTIVÉ (mode développement)');
    }

    // Middleware de logging des requêtes
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      const start = Date.now();
      
      res.on('finish', () => {
        const duration = Date.now() - start;
        const ip = req.ip || 'unknown';
        const userAgent = req.get('user-agent') || 'unknown';
        
        logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms - IP: ${ip}`);
        
        // Logger les erreurs 4xx et 5xx
        if (res.statusCode >= 400) {
          logger.warn(`Error response: ${req.method} ${req.originalUrl} ${res.statusCode} - IP: ${ip} - UA: ${userAgent}`);
        }
      });
      
      next();
    });
  }

  private setupRoutes(): void {
    /**
     * @swagger
     * /health:
     *   get:
     *     tags: [Health]
     *     summary: Vérification de santé du service
     *     description: Endpoint pour vérifier que l'API fonctionne correctement
     *     responses:
     *       200:
     *         description: Service en fonctionnement
     *         content:
     *           application/json:
     *             schema:
     *               type: object
     *               properties:
     *                 status:
     *                   type: string
     *                   example: "OK"
     *                 timestamp:
     *                   type: string
     *                   format: date-time
     *                 uptime:
     *                   type: number
     *                   description: Temps de fonctionnement en secondes
     *                 environment:
     *                   type: string
     *                   example: "development"
     *                 version:
     *                   type: string
     *                   example: "1.0.0"
     */
    this.app.get('/health', (req: Request, res: Response) => {
      res.json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development',
        version: process.env.npm_package_version || '1.0.0'
      });
    });

    // Documentation Swagger
    this.app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
      explorer: true,
      customCss: '.swagger-ui .topbar { display: none }',
      customSiteTitle: 'Lonksin Profile Importer API',
      swaggerOptions: {
        persistAuthorization: true,
        displayRequestDuration: true,
        docExpansion: 'list',
        filter: true,
        showExtensions: true,
        showCommonExtensions: true
      }
    }));

    // Partager l'instance QueueManager avec les routes
    this.app.locals.queueManager = this.queueManager;

    // Routes API essentielles
    this.app.use('/api/v1/profiles', profileRoutes);
    this.app.use('/api/v1/jobs', jobRoutes);
    this.app.use('/api/v1/consent', consentRoutes);

    // Route pour les informations générales de l'API
    this.app.get('/api/v1/info', (req: Request, res: Response) => {
      res.json({
        name: 'Lonksin Profile Importer API',
        version: '1.0.0',
        description: 'API pour l\'import de profils professionnels avec consentement RGPD',
        endpoints: {
          profiles: '/api/v1/profiles',
          jobs: '/api/v1/jobs',
          consent: '/api/v1/consent',
          health: '/health'
        },
        documentation: '/api/docs',
        rateLimit: {
          global: '100 requests per 15 minutes',
          extraction: '1 extraction per day per IP',
          search: '30 searches per minute'
        },
        gdpr: {
          dataRetention: '90 days',
          userRights: '/api/v1/consent/info/gdpr'
        }
      });
    });

    // Route 404 pour les API non trouvées
    this.app.all('/api/*', (req: Request, res: Response) => {
      res.status(404).json({
        success: false,
        error: 'ENDPOINT_NOT_FOUND',
        message: 'Point d\'accès API non trouvé',
        availableEndpoints: [
          'GET /api/v1/info',
          'POST /api/v1/profiles/extract - Extraction complète de profil LinkedIn',
          'GET /api/v1/profiles/:username - Récupérer un profil spécifique',
          'GET /api/v1/profiles - Rechercher des profils',
          'GET /api/v1/jobs/:jobId - Statut d\'un job d\'extraction',
          'GET /api/v1/consent/:consentHash - Informations consentement',
          'DELETE /api/v1/consent/:consentHash - Supprimer consentement'
        ]
      });
    });

    // Route par défaut
    this.app.get('/', (req: Request, res: Response) => {
      res.json({
        message: 'Lonksin Profile Importer API',
        version: '1.0.0',
        status: 'Running',
        documentation: '/api/v1/info',
        health: '/health'
      });
    });
  }

  private setupErrorHandling(): void {
    // Gestionnaire d'erreur global
    this.app.use((error: any, req: Request, res: Response, next: NextFunction) => {
      logger.error('Erreur non gérée:', error);

      // Ne pas exposer les détails d'erreur en production
      const isDevelopment = process.env.NODE_ENV === 'development';
      
      const errorResponse: any = {
        success: false,
        error: error.code || 'INTERNAL_SERVER_ERROR',
        message: error.message || 'Une erreur interne du serveur s\'est produite',
        timestamp: new Date().toISOString()
      };

      // Ajouter la stack trace en développement
      if (isDevelopment) {
        errorResponse.stack = error.stack;
        errorResponse.details = error;
      }

      // Codes d'erreur spécifiques
      let statusCode = 500;
      if (error.name === 'ValidationError') statusCode = 400;
      if (error.name === 'UnauthorizedError') statusCode = 401;
      if (error.name === 'ForbiddenError') statusCode = 403;
      if (error.name === 'NotFoundError') statusCode = 404;
      if (error.name === 'ConflictError') statusCode = 409;
      if (error.name === 'TooManyRequestsError') statusCode = 429;

      res.status(error.statusCode || statusCode).json(errorResponse);
    });

    // Gestionnaire pour les requêtes non trouvées
    this.app.use('*', (req: Request, res: Response) => {
      res.status(404).json({
        success: false,
        error: 'ROUTE_NOT_FOUND',
        message: 'Route non trouvée',
        path: req.originalUrl,
        method: req.method
      });
    });
  }

  async initialize(): Promise<void> {
    try {
      logger.info('🚀 Initialisation du serveur...');

      // Connexions aux bases de données
      logger.info('📊 Connexion à MongoDB...');
      await connectMongoDB();

      logger.info('🔴 Connexion à Redis...');
      await connectRedis();

      // Initialisation du gestionnaire de queue
      logger.info('⚡ Initialisation du gestionnaire de queue...');
      await this.queueManager.initialize();

      // Nettoyage périodique des anciens jobs
      setInterval(() => {
        this.queueManager.cleanOldJobs().catch(error => {
          logger.error('Erreur lors du nettoyage des jobs:', error);
        });
      }, 60 * 60 * 1000); // Toutes les heures

      logger.info('✅ Serveur initialisé avec succès');
    } catch (error) {
      logger.error('❌ Erreur lors de l\'initialisation du serveur:', error);
      process.exit(1);
    }
  }

  start(): void {
    const server = this.app.listen(this.port, () => {
      logger.info(`🚀 Serveur démarré sur le port ${this.port}`);
      logger.info(`🌐 API disponible à: ${process.env.BASE_URL || `http://localhost:${this.port}`}/api/v1`);
      logger.info(`🏥 Health check: ${process.env.BASE_URL || `http://localhost:${this.port}`}/health`);
      logger.info(`📚 Documentation: ${process.env.BASE_URL || `http://localhost:${this.port}`}/api/v1/info`);
      logger.info(`🛡️ RGPD Info: ${process.env.BASE_URL || `http://localhost:${this.port}`}/api/v1/consent/info/gdpr`);
      logger.info(`📊 Bull Dashboard: ${process.env.BULL_DASHBOARD_URL || `http://localhost:3101/admin/queues`}`);
      logger.info(`📖 API Documentation: ${process.env.BASE_URL || `http://localhost:${this.port}`}/api/docs`);
    });

    // Gestion gracieuse de l'arrêt
    const gracefulShutdown = (signal: string) => {
      logger.info(`📡 Signal ${signal} reçu, arrêt en cours...`);
      
      server.close(() => {
        logger.info('🔌 Serveur HTTP fermé');
        
        // Fermer les connexions
        this.queueManager.shutdown()
          .then(() => {
            logger.info('🔄 Queue fermée');
            process.exit(0);
          })
          .catch(error => {
            logger.error('Erreur lors de la fermeture:', error);
            process.exit(1);
          });
      });

      // Forcer l'arrêt après 10 secondes
      setTimeout(() => {
        logger.error('⏰ Timeout atteint, arrêt forcé');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Gestionnaire d'erreurs non capturées
    process.on('uncaughtException', (error) => {
      logger.error('Exception non capturée:', error);
      gracefulShutdown('UNCAUGHT_EXCEPTION');
    });

    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Promesse rejetée non gérée:', { reason, promise });
      gracefulShutdown('UNHANDLED_REJECTION');
    });
  }
}

// Bootstrap de l'application
if (require.main === module) {
  const port = parseInt(process.env.PORT || '3100');
  const server = new Server(port);
  
  server.initialize()
    .then(() => server.start())
    .catch(error => {
      logger.error('Erreur fatale au démarrage:', error);
      process.exit(1);
    });
}