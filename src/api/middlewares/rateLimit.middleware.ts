import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { getRedisClient } from '../../database/connections/redis';
import { Logger } from '../../utils/Logger';

const logger = new Logger('RateLimitMiddleware');

// Configuration de base pour le rate limiting global
export const globalRateLimit = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'), // 100 requêtes par IP
  message: {
    success: false,
    error: 'RATE_LIMIT_EXCEEDED',
    message: 'Trop de requêtes depuis cette adresse IP. Veuillez réessayer plus tard.',
    retryAfter: 900 // 15 minutes en secondes
  },
  standardHeaders: true, // Retourner les headers standard
  legacyHeaders: false, // Désactiver les headers legacy
  handler: (req: Request, res: Response) => {
    logger.warn(`Rate limit global dépassé pour ${req.ip}`);
    res.status(429).json({
      success: false,
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Trop de requêtes depuis cette adresse IP. Veuillez réessayer plus tard.',
      retryAfter: 900
    });
  }
});

// Rate limiting spécifique pour l'extraction de profils
export const extractionRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 heures
  max: parseInt(process.env.EXTRACTION_LIMIT_PER_DAY || '1'), // 1 extraction par jour
  message: {
    success: false,
    error: 'DAILY_EXTRACTION_LIMIT_EXCEEDED',
    message: 'Limite quotidienne d\'extraction atteinte. Vous ne pouvez extraire qu\'un profil par jour.',
    retryAfter: 86400 // 24 heures en secondes
  },
  skipSuccessfulRequests: false,
  skipFailedRequests: true, // Ne pas compter les requêtes échouées
  keyGenerator: (req: Request) => {
    // Utiliser l'IP + User-Agent pour éviter les contournements faciles
    const ip = req.ip || 'unknown';
    const userAgent = req.get('user-agent') || '';
    return `extraction:${ip}:${Buffer.from(userAgent).toString('base64').slice(0, 10)}`;
  },
  handler: (req: Request, res: Response) => {
    logger.warn(`Limite d'extraction quotidienne dépassée pour ${req.ip}`);
    res.status(429).json({
      success: false,
      error: 'DAILY_EXTRACTION_LIMIT_EXCEEDED',
      message: 'Limite quotidienne d\'extraction atteinte. Vous ne pouvez extraire qu\'un profil par jour par adresse IP. Cette limitation garantit un usage équitable du service.',
      retryAfter: 86400,
      nextAllowedTime: new Date(Date.now() + 86400 * 1000).toISOString()
    });
  }
});

// Rate limiting pour les recherches
export const searchRateLimit = rateLimit({
  windowMs: parseInt(process.env.SEARCH_RATE_LIMIT_WINDOW_MS || '60000'), // 1 minute par défaut
  max: parseInt(process.env.SEARCH_RATE_LIMIT_MAX_REQUESTS || '30'), // 30 recherches par minute par défaut
  message: {
    success: false,
    error: 'SEARCH_RATE_LIMIT_EXCEEDED',
    message: 'Trop de recherches effectuées. Attendez une minute avant de rechercher à nouveau.',
    retryAfter: 60
  },
  handler: (req: Request, res: Response) => {
    logger.warn(`Limite de recherche dépassée pour ${req.ip}`);
    res.status(429).json({
      success: false,
      error: 'SEARCH_RATE_LIMIT_EXCEEDED',
      message: 'Trop de recherches effectuées. Attendez une minute avant de rechercher à nouveau.',
      retryAfter: 60
    });
  }
});

// Rate limiting avancé avec Redis pour la persistence
export class AdvancedRateLimit {
  private redisClient: any;

  constructor() {
    try {
      this.redisClient = getRedisClient();
    } catch (error) {
      logger.warn('Redis non disponible, utilisation du rate limiting en mémoire');
      this.redisClient = null;
    }
  }

  // Rate limiting basé sur Redis avec sliding window
  createSlidingWindowLimiter(options: {
    windowMs: number;
    maxRequests: number;
    keyPrefix: string;
  }) {
    return async (req: Request, res: Response, next: any) => {
      if (!this.redisClient) {
        // Fallback vers le rate limiting express standard
        return next();
      }

      const ip = req.ip || 'unknown';
      const key = `${options.keyPrefix}:${ip}`;
      const now = Date.now();
      const window = options.windowMs;

      try {
        // Utiliser un pipeline Redis pour les opérations atomiques
        const pipeline = this.redisClient.pipeline();
        
        // Supprimer les entrées expirées
        pipeline.zremrangebyscore(key, 0, now - window);
        
        // Ajouter la requête actuelle
        pipeline.zadd(key, now, `${now}-${Math.random()}`);
        
        // Compter les requêtes dans la fenêtre
        pipeline.zcard(key);
        
        // Définir l'expiration de la clé
        pipeline.expire(key, Math.ceil(window / 1000));
        
        const results = await pipeline.exec();
        const requestCount = results[2][1]; // Résultat de zcard
        
        // Ajouter les headers informatifs
        res.set({
          'X-RateLimit-Limit': options.maxRequests.toString(),
          'X-RateLimit-Remaining': Math.max(0, options.maxRequests - requestCount).toString(),
          'X-RateLimit-Reset': Math.ceil((now + window) / 1000).toString(),
          'X-RateLimit-Window': window.toString()
        });

        if (requestCount > options.maxRequests) {
          logger.warn(`Rate limit dépassé (sliding window) pour ${ip}: ${requestCount}/${options.maxRequests}`);
          
          return res.status(429).json({
            success: false,
            error: 'RATE_LIMIT_EXCEEDED',
            message: 'Limite de taux dépassée avec fenêtre glissante.',
            details: {
              limit: options.maxRequests,
              current: requestCount,
              windowMs: window,
              resetTime: new Date(now + window).toISOString()
            }
          });
        }

        next();
      } catch (error) {
        logger.error('Erreur dans le rate limiting Redis:', error);
        // En cas d'erreur Redis, continuer sans limitation
        next();
      }
    };
  }

  // Rate limiting adaptatif selon la charge système
  createAdaptiveRateLimit(baseOptions: {
    windowMs: number;
    baseMaxRequests: number;
    keyPrefix: string;
  }) {
    return async (req: Request, res: Response, next: any) => {
      try {
        // Mesurer la charge système (simplifiée)
        const memUsage = process.memoryUsage();
        const memUtilization = memUsage.heapUsed / memUsage.heapTotal;
        
        // Ajuster la limite selon la charge
        let adjustedMax = baseOptions.baseMaxRequests;
        if (memUtilization > 0.8) {
          adjustedMax = Math.floor(adjustedMax * 0.5); // Réduire de 50% si charge élevée
        } else if (memUtilization > 0.6) {
          adjustedMax = Math.floor(adjustedMax * 0.75); // Réduire de 25%
        }

        // Utiliser le sliding window avec la limite ajustée
        const slidingLimiter = this.createSlidingWindowLimiter({
          ...baseOptions,
          maxRequests: adjustedMax
        });

        return slidingLimiter(req, res, next);
      } catch (error) {
        logger.error('Erreur dans le rate limiting adaptatif:', error);
        next();
      }
    };
  }

  // Whitelist/Blacklist IP
  createIPFilterMiddleware(options: {
    whitelist?: string[];
    blacklist?: string[];
  }) {
    return (req: Request, res: Response, next: any) => {
      const ip = req.ip || 'unknown';
      
      // Vérifier la blacklist
      if (options.blacklist && options.blacklist.includes(ip)) {
        logger.warn(`IP blacklistée tentant l'accès: ${ip}`);
        return res.status(403).json({
          success: false,
          error: 'IP_BLOCKED',
          message: 'Votre adresse IP a été bloquée.'
        });
      }

      // Vérifier la whitelist (bypass le rate limiting)
      if (options.whitelist && options.whitelist.includes(ip)) {
        logger.info(`IP whitelistée: ${ip}`);
        return next();
      }

      next();
    };
  }
}

// Instance singleton
export const advancedRateLimit = new AdvancedRateLimit();

// Middleware de monitoring des rate limits
export const rateLimitMonitoring = (req: Request, res: Response, next: any) => {
  const originalSend = res.send;
  
  res.send = function(body) {
    // Logger les informations de rate limiting
    const remaining = res.get('X-RateLimit-Remaining');
    const limit = res.get('X-RateLimit-Limit');
    
    if (remaining && limit) {
      const utilization = ((parseInt(limit) - parseInt(remaining)) / parseInt(limit)) * 100;
      
      if (utilization > 80) {
        logger.warn(`Rate limit utilization élevée: ${utilization.toFixed(1)}% pour ${req.ip}`);
      }
    }
    
    return originalSend.call(this, body);
  };
  
  next();
};