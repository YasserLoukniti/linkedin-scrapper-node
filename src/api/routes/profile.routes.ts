/**
 * @swagger
 * components:
 *   schemas:
 *     ProfileExtractionRequest:
 *       type: object
 *       required:
 *         - url
 *         - consent
 *         - purpose
 *       properties:
 *         url:
 *           type: string
 *           format: uri
 *           example: "https://linkedin.com/in/john-doe"
 *           description: "URL du profil LinkedIn à extraire"
 *         consent:
 *           type: boolean
 *           example: true
 *           description: "Consentement explicite (doit être true)"
 *         purpose:
 *           type: string
 *           enum: [job_application, profile_import, data_portability]
 *           example: "job_application"
 *           description: "Motif d'utilisation"
 *         extractionMode:
 *           type: string
 *           enum: [complete, quick, queue]
 *           example: "complete"
 *           description: "Mode d'extraction (complete=direct complet, quick=rapide, queue=arrière-plan)"
 *         priority:
 *           type: string
 *           enum: [normal, high]
 *           example: "normal"
 *           description: "Priorité du job (optionnel, uniquement pour mode queue)"
 */

import { Router } from 'express';
import { ProfileController } from '../controllers/ProfileController';
import { ConsentMiddleware } from '../middlewares/consent.middleware';
import { ValidationMiddleware } from '../middlewares/validation.middleware';
import { extractionRateLimit, searchRateLimit } from '../middlewares/rateLimit.middleware';

const router = Router();
const profileController = new ProfileController();
const consentMiddleware = new ConsentMiddleware();

/**
 * @swagger
 * /api/v1/profiles/extract:
 *   post:
 *     tags: [Profiles]
 *     summary: Extraction complète de profil LinkedIn
 *     description: |
 *       Extraction complète et unifiée d'un profil LinkedIn avec:
 *       - Expansion automatique de toutes les sections ("voir plus")
 *       - Extraction de toutes les expériences avec dates complètes
 *       - Récupération de toutes les formations
 *       - Collection de toutes les compétences techniques
 *       - Extraction des langues et certifications
 *       - Support des profils publics et privés
 *       
 *       **Fonctionnalités:**
 *       - Scroll automatique pour charger tout le contenu
 *       - Parsing intelligent des dates et descriptions
 *       - Extraction des photos de profil
 *       - Gestion des contenus dynamiques
 *       
 *       **⚠️ Limitations importantes :**
 *       - 1 extraction par jour par adresse IP
 *       - Consentement explicite obligatoire
 *       - Seules les données publiques sont extraites
 *       - L'utilisateur doit être propriétaire du profil
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ProfileExtractionRequest'
 *           examples:
 *             extraction_complete:
 *               summary: Extraction complète
 *               value:
 *                 url: "https://linkedin.com/in/john-doe"
 *                 consent: true
 *                 purpose: "job_application"
 *                 extractionMode: "complete"
 *             extraction_rapide:
 *               summary: Extraction rapide
 *               value:
 *                 url: "https://linkedin.com/in/jane-smith"
 *                 consent: true
 *                 purpose: "data_portability"
 *                 priority: "high"
 *                 extractionMode: "quick"
 *     responses:
 *       200:
 *         description: Profil extrait avec succès
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                     username:
 *                       type: string
 *                     fullName:
 *                       type: string
 *                     headline:
 *                       type: string
 *                     location:
 *                       type: string
 *                     about:
 *                       type: string
 *                     profilePicture:
 *                       type: string
 *                     experienceCount:
 *                       type: integer
 *                     educationCount:
 *                       type: integer
 *                     skillCount:
 *                       type: integer
 *                     extractedAt:
 *                       type: string
 *                       format: date-time
 *                 statistics:
 *                   type: object
 *                   properties:
 *                     totalElements:
 *                       type: integer
 *                     dataCompleteness:
 *                       type: string
 *                       enum: [complete, partial]
 *                     extractionMethod:
 *                       type: string
 *                 detailedContent:
 *                   type: object
 *                   properties:
 *                     experiences:
 *                       type: array
 *                     education:
 *                       type: array
 *                     skills:
 *                       type: array
 *                     languages:
 *                       type: array
 *                     certifications:
 *                       type: array
 *       202:
 *         description: Extraction démarrée en arrière-plan (mode queue)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 jobId:
 *                   type: string
 *                   example: "job_abc123"
 *                 message:
 *                   type: string
 *                   example: "Extraction en cours"
 *                 checkStatusUrl:
 *                   type: string
 *                   example: "/api/v1/jobs/job_abc123"
 *       400:
 *         description: Données invalides
 *       403:
 *         description: Consentement requis
 *       429:
 *         description: Limite quotidienne atteinte
 */
// Conditionnellement appliquer le rate limiting
const middlewares = [
  ValidationMiddleware.sanitizeInput,
  ValidationMiddleware.validateProfileExtraction(),
  consentMiddleware.verify,
  profileController.extractProfile.bind(profileController)
];

// Ajouter le rate limiting seulement si pas désactivé
if (process.env.DISABLE_RATE_LIMITING !== 'true') {
  middlewares.unshift(extractionRateLimit);
}

router.post('/extract', ...middlewares);

// Route pour récupérer un profil par username
router.get(
  '/:username',
  ValidationMiddleware.validateRouteParams(),
  profileController.getProfile.bind(profileController)
);

/**
 * @swagger
 * /api/v1/profiles:
 *   get:
 *     tags: [Profiles]
 *     summary: Rechercher des profils
 *     description: Recherche de profils extraits avec filtres optionnels
 *     parameters:
 *       - in: query
 *         name: name
 *         schema:
 *           type: string
 *         description: Nom ou prénom à rechercher
 *         example: "John Doe"
 *       - in: query
 *         name: company
 *         schema:
 *           type: string
 *         description: Nom de l'entreprise
 *         example: "TechCorp"
 *       - in: query
 *         name: skill
 *         schema:
 *           type: string
 *         description: Compétence recherchée
 *         example: "JavaScript"
 *       - in: query
 *         name: location
 *         schema:
 *           type: string
 *         description: Localisation
 *         example: "Paris"
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *         description: Nombre de résultats
 *       - in: query
 *         name: skip
 *         schema:
 *           type: integer
 *           minimum: 0
 *           default: 0
 *         description: Nombre de résultats à ignorer
 *     responses:
 *       200:
 *         description: Liste des profils trouvés
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/LonksinProfile'
 *                 total:
 *                   type: integer
 *                   example: 5
 *                 limit:
 *                   type: integer
 *                   example: 20
 *                 skip:
 *                   type: integer
 *                   example: 0
 *       429:
 *         description: Trop de requêtes
 */
// Middlewares pour la recherche
const searchMiddlewares = [
  ValidationMiddleware.validateProfileSearch(),
  profileController.searchProfiles.bind(profileController)
];

// Ajouter le rate limiting seulement si pas désactivé
if (process.env.DISABLE_RATE_LIMITING !== 'true') {
  searchMiddlewares.unshift(searchRateLimit);
}

router.get('/', ...searchMiddlewares);

// Route pour supprimer un profil (RGPD - Droit à l'effacement)
router.delete(
  '/:username',
  ValidationMiddleware.validateRouteParams(),
  ValidationMiddleware.sanitizeInput,
  profileController.deleteProfile.bind(profileController)
);

// Route pour anonymiser un profil (RGPD)
router.put(
  '/:username/anonymize',
  ValidationMiddleware.validateRouteParams(),
  profileController.anonymizeProfile.bind(profileController)
);

// Route pour obtenir les statistiques
router.get(
  '/admin/stats',
  profileController.getProfileStats.bind(profileController)
);

export const profileRoutes = router;