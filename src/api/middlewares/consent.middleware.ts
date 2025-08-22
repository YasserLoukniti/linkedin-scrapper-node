import { Request, Response, NextFunction } from 'express';
import { ConsentModel } from '../../database/models/Consent.model';
import crypto from 'crypto';
import { Logger } from '../../utils/Logger';

const logger = new Logger('ConsentMiddleware');

export class ConsentMiddleware {
  async verify(req: Request, res: Response, next: NextFunction) {
    try {
      const { url, consent, purpose } = req.body;
      const ipAddress = req.ip || req.connection.remoteAddress || 'unknown';
      const userAgent = req.get('user-agent') || 'unknown';

      // Vérifier le consentement
      if (!consent || consent !== true) {
        logger.warn(`Consentement refusé pour ${url} depuis ${ipAddress}`);
        return res.status(403).json({
          success: false,
          error: 'CONSENT_REQUIRED',
          message: 'Le consentement explicite est requis. Vous devez confirmer que ce profil vous appartient et accepter la collecte de vos données publiques.'
        });
      }

      // Valider l'URL Lonksin
      const urlPattern = new RegExp(process.env.LONKSIN_PROFILE_URL_PATTERN || '^https://(www\\.)?linkedin\\.com/in/[\\w-]+/?$');
      if (!urlPattern.test(url)) {
        logger.warn(`URL invalide soumise: ${url} depuis ${ipAddress}`);
        return res.status(400).json({
          success: false,
          error: 'INVALID_URL',
          message: `L'URL fournie n'est pas une URL de profil Lonksin valide. Format attendu: ${process.env.LONKSIN_BASE_URL || 'https://linkedin.com'}/in/username`
        });
      }

      // Vérifier les tentatives récentes depuis la même IP
      const recentConsents = await ConsentModel.countDocuments({
        ipAddress,
        timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } // 24h
      });

      if (recentConsents >= parseInt(process.env.EXTRACTION_LIMIT_PER_DAY || '1')) {
        logger.warn(`Limite quotidienne dépassée pour ${ipAddress}`);
        return res.status(429).json({
          success: false,
          error: 'DAILY_LIMIT_EXCEEDED',
          message: 'Limite quotidienne d\'extraction atteinte (1 profil par jour par adresse IP).'
        });
      }

      // Vérifier si ce profil a déjà été extrait récemment
      const existingConsent = await ConsentModel.findOne({
        profileUrl: url,
        dataProcessingStatus: 'active',
        timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
      });

      let consentHash: string;

      if (existingConsent) {
        // Utiliser le consentement existant
        consentHash = existingConsent.consentId;
        logger.info(`Réutilisation du consentement existant pour ${url}`);
      } else {
        // Créer un nouveau hash unique pour cette requête
        consentHash = crypto
          .createHash('sha256')
          .update(`${url}-${ipAddress}-${Date.now()}-${Math.random()}`)
          .digest('hex');

        // Enregistrer le nouveau consentement
        const consentRecord = new ConsentModel({
          consentId: consentHash,
          profileUrl: url,
          ipAddress,
          userAgent,
          purpose,
          timestamp: new Date(),
          consentText: 'L\'utilisateur confirme que ce profil lui appartient et autorise la collecte de ses données publiques pour son usage personnel dans le cadre du droit à la portabilité des données (Article 20 RGPD).',
          gdprBasis: 'Article 6(1)(a) - Consentement explicite + Article 20 - Droit à la portabilité',
          dataCategories: [
            'Données professionnelles',
            'Données de formation',
            'Compétences',
            'Données de localisation',
            'Photos de profil',
            'Langues',
            'Certifications'
          ],
          retentionPeriod: '90 jours',
          userRights: [
            'Droit d\'accès (Article 15 RGPD)',
            'Droit de rectification (Article 16 RGPD)',
            'Droit à l\'effacement (Article 17 RGPD)',
            'Droit à la portabilité (Article 20 RGPD)',
            'Droit d\'opposition (Article 21 RGPD)'
          ],
          dataProcessingStatus: 'active'
        });

        await consentRecord.save();
        logger.info(`Nouveau consentement enregistré: ${consentHash} pour ${url}`);
      }

      // Ajouter les informations de consentement au request
      req.body.consentHash = consentHash;
      req.body.ipAddress = ipAddress;
      req.body.userAgent = userAgent;

      next();
    } catch (error) {
      logger.error('Erreur lors de la vérification du consentement:', error);
      res.status(500).json({
        success: false,
        error: 'CONSENT_VERIFICATION_FAILED',
        message: 'Erreur lors de l\'enregistrement du consentement. Veuillez réessayer.'
      });
    }
  }

  // Middleware pour vérifier la validité d'un consentement existant
  async validateExistingConsent(req: Request, res: Response, next: NextFunction) {
    try {
      const { consentHash } = req.params;

      const consent = await ConsentModel.findOne({ consentId: consentHash });

      if (!consent) {
        return res.status(404).json({
          success: false,
          error: 'CONSENT_NOT_FOUND',
          message: 'Consentement non trouvé.'
        });
      }

      if (!consent.isValid()) {
        return res.status(410).json({
          success: false,
          error: 'CONSENT_EXPIRED',
          message: 'Le consentement a expiré ou a été révoqué.'
        });
      }

      req.body.consentRecord = consent;
      next();
    } catch (error) {
      logger.error('Erreur lors de la validation du consentement:', error);
      res.status(500).json({
        success: false,
        error: 'CONSENT_VALIDATION_FAILED',
        message: 'Erreur lors de la validation du consentement.'
      });
    }
  }

  // Middleware pour révoquer un consentement
  async revokeConsent(req: Request, res: Response, next: NextFunction) {
    try {
      const { consentHash } = req.params;
      const ipAddress = req.ip || 'unknown';

      const consent = await ConsentModel.findOne({ consentId: consentHash });

      if (!consent) {
        return res.status(404).json({
          success: false,
          error: 'CONSENT_NOT_FOUND',
          message: 'Consentement non trouvé.'
        });
      }

      // Vérifier que la révocation vient de la même IP (sécurité basique)
      if (consent.ipAddress !== ipAddress) {
        logger.warn(`Tentative de révocation non autorisée: ${consentHash} depuis ${ipAddress}`);
        return res.status(403).json({
          success: false,
          error: 'UNAUTHORIZED_REVOCATION',
          message: 'Non autorisé à révoquer ce consentement.'
        });
      }

      await consent.revoke();
      logger.info(`Consentement révoqué: ${consentHash}`);

      res.json({
        success: true,
        message: 'Consentement révoqué avec succès. Vos données seront supprimées dans les 30 jours.'
      });
    } catch (error) {
      logger.error('Erreur lors de la révocation du consentement:', error);
      res.status(500).json({
        success: false,
        error: 'REVOCATION_FAILED',
        message: 'Erreur lors de la révocation du consentement.'
      });
    }
  }
}