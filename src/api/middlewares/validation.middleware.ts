import { Request, Response, NextFunction } from 'express';
import { body, query, param, validationResult } from 'express-validator';
import { Logger } from '../../utils/Logger';

const logger = new Logger('ValidationMiddleware');

export class ValidationMiddleware {
  // Middleware pour traiter les erreurs de validation
  static handleValidationErrors(req: Request, res: Response, next: NextFunction) {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
      logger.warn('Erreurs de validation:', errors.array());
      return res.status(400).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'Données d\'entrée invalides',
        details: errors.array().map(error => ({
          field: error.param,
          message: error.msg,
          value: error.value
        }))
      });
    }

    next();
  }

  // Validation pour l'extraction de profil
  static validateProfileExtraction() {
    return [
      body('url')
        .isURL({ protocols: ['https'] })
        .withMessage('L\'URL doit être une URL HTTPS valide')
        .custom((value) => {
          const pattern = new RegExp(process.env.LONKSIN_PROFILE_URL_PATTERN || '^https://(www\\.)?linkedin\\.com/in/[\\w-]+/?$');
          if (!pattern.test(value)) {
            throw new Error(`L'URL doit être une URL de profil Lonksin valide (format: ${process.env.LONKSIN_BASE_URL || 'https://linkedin.com'}/in/username)`);
          }
          return true;
        }),

      body('consent')
        .isBoolean()
        .withMessage('Le consentement doit être un booléen')
        .custom(value => {
          if (value !== true) {
            throw new Error('Le consentement explicite est requis');
          }
          return true;
        }),

      body('purpose')
        .isIn(['job_application', 'profile_import', 'data_portability'])
        .withMessage('Le motif d\'utilisation doit être: job_application, profile_import ou data_portability'),

      body('priority')
        .optional()
        .isIn(['normal', 'high'])
        .withMessage('La priorité doit être: normal ou high'),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Validation pour l'extraction de profil d'entreprise
  static validateCompanyExtraction() {
    return [
      body('url')
        .isURL({ protocols: ['https'] })
        .withMessage('L\'URL doit être une URL HTTPS valide')
        .custom((value) => {
          const pattern = new RegExp(process.env.LONKSIN_COMPANY_URL_PATTERN || '^https://(www\\.)?linkedin\\.com/company/[\\w-]+/?$');
          if (!pattern.test(value)) {
            throw new Error(`L'URL doit être une URL d'entreprise Lonksin valide (format: ${process.env.LONKSIN_BASE_URL || 'https://linkedin.com'}/company/nom-entreprise)`);
          }
          return true;
        }),

      body('consent')
        .isBoolean()
        .custom(value => {
          if (value !== true) {
            throw new Error('Le consentement explicite est requis');
          }
          return true;
        }),

      body('purpose')
        .isIn(['company_research', 'competitor_analysis', 'data_portability'])
        .withMessage('Le motif d\'utilisation doit être: company_research, competitor_analysis ou data_portability'),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Validation pour la recherche de profils
  static validateProfileSearch() {
    return [
      query('name')
        .optional()
        .isString()
        .isLength({ min: 2, max: 100 })
        .withMessage('Le nom doit contenir entre 2 et 100 caractères')
        .escape(),

      query('company')
        .optional()
        .isString()
        .isLength({ min: 2, max: 100 })
        .withMessage('Le nom de l\'entreprise doit contenir entre 2 et 100 caractères')
        .escape(),

      query('school')
        .optional()
        .isString()
        .isLength({ min: 2, max: 100 })
        .withMessage('Le nom de l\'école doit contenir entre 2 et 100 caractères')
        .escape(),

      query('skill')
        .optional()
        .isString()
        .isLength({ min: 2, max: 50 })
        .withMessage('La compétence doit contenir entre 2 et 50 caractères')
        .escape(),

      query('location')
        .optional()
        .isString()
        .isLength({ min: 2, max: 100 })
        .withMessage('La localisation doit contenir entre 2 et 100 caractères')
        .escape(),

      query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('La limite doit être un nombre entre 1 et 100')
        .toInt(),

      query('skip')
        .optional()
        .isInt({ min: 0 })
        .withMessage('Le décalage doit être un nombre positif')
        .toInt(),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Validation pour les paramètres de route
  static validateRouteParams() {
    return [
      param('username')
        .isString()
        .isLength({ min: 1, max: 50 })
        .matches(/^[a-zA-Z0-9_-]+$/)
        .withMessage('Le nom d\'utilisateur doit contenir uniquement des lettres, chiffres, tirets et underscores'),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Validation pour les IDs de job
  static validateJobId() {
    return [
      param('jobId')
        .isString()
        .isLength({ min: 1, max: 100 })
        .withMessage('L\'ID du job est requis'),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Validation pour les hash de consentement
  static validateConsentHash() {
    return [
      param('consentHash')
        .isString()
        .isLength({ min: 64, max: 64 })
        .matches(/^[a-f0-9]{64}$/)
        .withMessage('Le hash de consentement doit être un hash SHA-256 valide'),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Validation pour les requêtes de suppression RGPD
  static validateGdprRequest() {
    return [
      body('requestType')
        .isIn(['access', 'rectification', 'erasure', 'portability', 'objection'])
        .withMessage('Type de requête RGPD invalide'),

      body('email')
        .optional()
        .isEmail()
        .normalizeEmail()
        .withMessage('Format d\'email invalide'),

      body('profileUrl')
        .optional()
        .isURL()
        .custom((value) => {
          if (value) {
            const pattern = new RegExp(process.env.LONKSIN_PROFILE_URL_PATTERN || '^https://(www\\.)?linkedin\\.com/in/[\\w-]+/?$');
            if (!pattern.test(value)) {
              throw new Error('URL de profil linkedin invalide');
            }
          }
          return true;
        }),

      body('reason')
        .optional()
        .isString()
        .isLength({ min: 10, max: 500 })
        .withMessage('La raison doit contenir entre 10 et 500 caractères')
        .escape(),

      ValidationMiddleware.handleValidationErrors
    ];
  }

  // Sanitization des données d'entrée
  static sanitizeInput(req: Request, res: Response, next: NextFunction) {
    // Nettoyer les chaînes de caractères pour éviter les injections
    const sanitizeString = (str: string): string => {
      return str
        .replace(/[<>]/g, '') // Enlever les balises HTML basiques
        .replace(/javascript:/gi, '') // Enlever les tentatives de JS
        .replace(/on\w+\s*=/gi, '') // Enlever les event handlers
        .trim();
    };

    // Appliquer la sanitization récursivement
    const sanitizeObject = (obj: any): any => {
      if (typeof obj === 'string') {
        return sanitizeString(obj);
      } else if (typeof obj === 'object' && obj !== null) {
        const sanitized: any = {};
        for (const key in obj) {
          if (obj.hasOwnProperty(key)) {
            sanitized[key] = sanitizeObject(obj[key]);
          }
        }
        return sanitized;
      }
      return obj;
    };

    // Sanitizer le body, query et params
    req.body = sanitizeObject(req.body);
    req.query = sanitizeObject(req.query);
    req.params = sanitizeObject(req.params);

    next();
  }

  // Validation de rate limiting personnalisée
  static validateRateLimit() {
    return (req: Request, res: Response, next: NextFunction) => {
      // Headers de rate limiting
      const remaining = parseInt(res.get('X-RateLimit-Remaining') || '0');
      const resetTime = parseInt(res.get('X-RateLimit-Reset') || '0');

      if (remaining <= 0) {
        const waitTime = Math.max(0, resetTime - Math.floor(Date.now() / 1000));
        return res.status(429).json({
          success: false,
          error: 'RATE_LIMIT_EXCEEDED',
          message: `Limite de taux dépassée. Réessayez dans ${waitTime} secondes.`,
          retryAfter: waitTime
        });
      }

      next();
    };
  }
}