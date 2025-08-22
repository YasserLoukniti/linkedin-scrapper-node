import { Router } from 'express';
import { ConsentMiddleware } from '../middlewares/consent.middleware';
import { ValidationMiddleware } from '../middlewares/validation.middleware';

const router = Router();
const consentMiddleware = new ConsentMiddleware();

// Route pour vérifier un consentement existant
router.get(
  '/:consentHash',
  ValidationMiddleware.validateConsentHash(),
  consentMiddleware.validateExistingConsent,
  (req, res) => {
    const { consentRecord } = req.body;
    res.json({
      success: true,
      consent: {
        id: consentRecord.consentId,
        profileUrl: consentRecord.profileUrl,
        purpose: consentRecord.purpose,
        timestamp: consentRecord.timestamp,
        gdprBasis: consentRecord.gdprBasis,
        dataCategories: consentRecord.dataCategories,
        userRights: consentRecord.userRights,
        status: consentRecord.dataProcessingStatus,
        isValid: consentRecord.isValid()
      }
    });
  }
);

// Route pour révoquer un consentement
router.delete(
  '/:consentHash',
  ValidationMiddleware.validateConsentHash(),
  consentMiddleware.revokeConsent
);

// Route pour obtenir les informations RGPD
router.get(
  '/info/gdpr',
  (req, res) => {
    res.json({
      success: true,
      gdprInfo: {
        dataController: 'Lonksin Profile Importer',
        legalBasis: 'Article 6(1)(a) - Consentement explicite + Article 20 - Droit à la portabilité',
        dataCategories: [
          'Données professionnelles',
          'Données de formation',
          'Compétences',
          'Données de localisation',
          'Photos de profil',
          'Langues',
          'Certifications'
        ],
        retentionPeriod: '90 jours maximum',
        userRights: [
          {
            right: 'Droit d\'accès (Article 15 RGPD)',
            description: 'Vous pouvez demander l\'accès aux données personnelles vous concernant.'
          },
          {
            right: 'Droit de rectification (Article 16 RGPD)', 
            description: 'Vous pouvez demander la correction de données inexactes.'
          },
          {
            right: 'Droit à l\'effacement (Article 17 RGPD)',
            description: 'Vous pouvez demander la suppression de vos données.'
          },
          {
            right: 'Droit à la portabilité (Article 20 RGPD)',
            description: 'Vous pouvez récupérer vos données dans un format structuré.'
          },
          {
            right: 'Droit d\'opposition (Article 21 RGPD)',
            description: 'Vous pouvez vous opposer au traitement de vos données.'
          }
        ],
        contact: {
          email: process.env.DPO_EMAIL || 'dpo@lonksin-importer.com',
          phone: process.env.DPO_PHONE || '+33 1 00 00 00 00'
        },
        supervisoryAuthority: {
          name: 'CNIL',
          website: 'https://www.cnil.fr',
          complaint: 'Vous pouvez déposer une plainte auprès de la CNIL si vous estimez que vos droits ne sont pas respectés.'
        }
      }
    });
  }
);

export const consentRoutes = router;