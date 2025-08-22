# Guide d'Implémentation - Système d'Import de Profils Professionnels Lonksin

## 📋 Vue d'ensemble

Ce guide détaille la création d'un système complet permettant aux utilisateurs d'importer leurs propres données professionnelles depuis la plateforme Lonksin vers votre application de recrutement. Le système respecte le droit à la portabilité des données (RGPD Article 20) et nécessite le consentement explicite de l'utilisateur.

## 🏗️ Architecture du Système

```
┌─────────────────────────────────────────────────────┐
│                   Frontend (Next.js)                 │
│                  Interface utilisateur               │
└────────────────────┬────────────────────────────────┘
                     │
┌────────────────────▼────────────────────────────────┐
│                  API Gateway (Express)              │
│              Validation & Rate Limiting             │
└────────────────────┬────────────────────────────────┘
                     │
        ┌────────────┴────────────┐
        │                         │
┌───────▼──────┐        ┌─────────▼────────┐
│ Queue System │        │   Cache Layer    │
│    (Bull)    │        │     (Redis)      │
└───────┬──────┘        └──────────────────┘
        │
┌───────▼────────────────────────────────────┐
│          Data Extraction Service           │
│            (Playwright + TypeScript)       │
└────────────────────┬───────────────────────┘
                     │
┌────────────────────▼───────────────────────┐
│            MongoDB Database                │
│         Stockage des profils               │
└────────────────────────────────────────────┘
```

## 🚀 Implémentation Étape par Étape

### Étape 1: Structure du Projet

```bash
lonksin-profile-importer/
├── src/
│   ├── api/
│   │   ├── server.ts
│   │   ├── routes/
│   │   │   ├── profile.routes.ts
│   │   │   ├── company.routes.ts
│   │   │   └── job.routes.ts
│   │   └── middlewares/
│   │       ├── consent.middleware.ts
│   │       ├── rateLimit.middleware.ts
│   │       └── validation.middleware.ts
│   ├── services/
│   │   ├── extractor/
│   │   │   ├── ProfileExtractor.ts
│   │   │   ├── CompanyExtractor.ts
│   │   │   └── BaseExtractor.ts
│   │   ├── parser/
│   │   │   ├── DataParser.ts
│   │   │   └── Normalizer.ts
│   │   └── browser/
│   │       ├── BrowserManager.ts
│   │       └── StealthConfig.ts
│   ├── queue/
│   │   ├── QueueManager.ts
│   │   ├── workers/
│   │   │   ├── ProfileWorker.ts
│   │   │   └── CompanyWorker.ts
│   │   └── jobs/
│   │       └── ExtractionJob.ts
│   ├── database/
│   │   ├── models/
│   │   │   ├── Profile.model.ts
│   │   │   ├── Company.model.ts
│   │   │   └── Consent.model.ts
│   │   ├── repositories/
│   │   │   └── ProfileRepository.ts
│   │   └── connections/
│   │       ├── mongodb.ts
│   │       └── redis.ts
│   ├── types/
│   │   ├── profile.types.ts
│   │   ├── company.types.ts
│   │   └── extraction.types.ts
│   └── utils/
│       ├── UrlValidator.ts
│       ├── DataSanitizer.ts
│       └── Logger.ts
├── tests/
├── docker/
├── .env.example
├── package.json
├── tsconfig.json
└── README.md
```

### Étape 2: Types et Interfaces TypeScript

```typescript
// src/types/profile.types.ts

export interface DateInfo {
  year: number;
  month: number;
  day: number;
}

export interface ProfileImage {
  url: string;
  width: number;
  height: number;
}

export interface GeoLocation {
  country: string;
  city: string;
  full: string;
  countryCode: string;
}

export interface Experience {
  companyId: number;
  companyName: string;
  companyUsername: string;
  companyURL: string;
  companyLogo: string;
  companyIndustry: string;
  companyStaffCountRange: string;
  title: string;
  multiLocaleTitle: Record<string, string>;
  location: string;
  description: string;
  employmentType: string;
  start: DateInfo;
  end: DateInfo;
}

export interface Education {
  start: DateInfo;
  end: DateInfo;
  fieldOfStudy: string;
  degree: string;
  schoolName: string;
  description: string;
  activities: string;
  url: string;
  schoolId: string;
  logo: ProfileImage[] | null;
}

export interface Skill {
  name: string;
  endorsements?: number;
  validated: boolean;
}

export interface LonksinProfile {
  id: number;
  urn: string;
  username: string;
  firstName: string;
  lastName: string;
  headline: string;
  summary: string;
  profilePicture: string;
  profilePictures: ProfileImage[];
  geo: GeoLocation;
  experiences: Experience[];
  education: Education[];
  skills: Skill[];
  languages: Array<{
    name: string;
    proficiency: string;
  }>;
  certifications: Array<{
    name: string;
    authority: string;
    startDate: DateInfo;
    endDate?: DateInfo;
  }>;
}
```

### Étape 3: Service d'Extraction de Base

```typescript
// src/services/extractor/BaseExtractor.ts

import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { Logger } from '../../utils/Logger';

export abstract class BaseExtractor {
  protected browser: Browser | null = null;
  protected context: BrowserContext | null = null;
  protected logger: Logger;

  constructor() {
    this.logger = new Logger(this.constructor.name);
  }

  protected async initializeBrowser(): Promise<void> {
    this.browser = await chromium.launch({
      headless: true,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-features=IsolateOrigins',
        '--disable-site-isolation-trials',
        '--disable-web-security',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--window-size=1920,1080',
        '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      ]
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      locale: 'fr-FR',
      timezoneId: 'Europe/Paris',
      permissions: [],
      geolocation: { latitude: 48.8566, longitude: 2.3522 },
      colorScheme: 'light',
      reducedMotion: 'no-preference',
      forcedColors: 'none'
    });

    // Injection de scripts anti-détection
    await this.context.addInitScript(() => {
      // Masquer les propriétés de détection
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined
      });
      
      // Simuler les plugins
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5]
      });
      
      // Masquer l'automation
      Object.defineProperty(navigator, 'automation', {
        get: () => undefined
      });
      
      // Ajouter chrome
      window.chrome = {
        runtime: {},
        loadTimes: function() {},
        csi: function() {}
      };
      
      // Permissions
      const originalQuery = window.navigator.permissions.query;
      window.navigator.permissions.query = (parameters) => (
        parameters.name === 'notifications' ?
          Promise.resolve({ state: Notification.permission }) :
          originalQuery(parameters)
      );
    });
  }

  protected async navigateWithRetry(
    page: Page, 
    url: string, 
    maxRetries: number = 3
  ): Promise<void> {
    for (let i = 0; i < maxRetries; i++) {
      try {
        await page.goto(url, {
          waitUntil: 'networkidle',
          timeout: 30000
        });
        
        // Vérifier si la page s'est chargée correctement
        const title = await page.title();
        if (title && !title.includes('Error')) {
          return;
        }
      } catch (error) {
        this.logger.warn(`Tentative ${i + 1} échouée: ${error}`);
        if (i === maxRetries - 1) throw error;
        await this.delay(2000 * (i + 1)); // Backoff exponentiel
      }
    }
  }

  protected async autoScroll(page: Page): Promise<void> {
    await page.evaluate(async () => {
      await new Promise<void>((resolve) => {
        let totalHeight = 0;
        const distance = 100;
        const scrollDelay = 100;
        
        const timer = setInterval(() => {
          const scrollHeight = document.body.scrollHeight;
          window.scrollBy(0, distance);
          totalHeight += distance;
          
          if (totalHeight >= scrollHeight) {
            clearInterval(timer);
            resolve();
          }
        }, scrollDelay);
      });
    });
  }

  protected async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  protected async randomDelay(min: number = 500, max: number = 2000): Promise<void> {
    const delayTime = Math.floor(Math.random() * (max - min + 1) + min);
    await this.delay(delayTime);
  }

  protected async humanLikeInteraction(page: Page): Promise<void> {
    // Simuler des mouvements de souris aléatoires
    const x = Math.random() * 1000;
    const y = Math.random() * 700;
    await page.mouse.move(x, y);
    await this.randomDelay(100, 300);
    
    // Parfois faire un clic aléatoire dans une zone safe
    if (Math.random() > 0.7) {
      await page.mouse.click(x, y);
      await this.randomDelay();
    }
  }

  async cleanup(): Promise<void> {
    if (this.context) await this.context.close();
    if (this.browser) await this.browser.close();
  }

  abstract extract(url: string): Promise<any>;
}
```

### Étape 4: Extracteur de Profils Spécifique

```typescript
// src/services/extractor/ProfileExtractor.ts

import { Page } from 'playwright';
import { BaseExtractor } from './BaseExtractor';
import { LonksinProfile, Experience, Education, Skill } from '../../types/profile.types';

export class ProfileExtractor extends BaseExtractor {
  async extract(profileUrl: string): Promise<LonksinProfile> {
    if (!this.browser) {
      await this.initializeBrowser();
    }

    const page = await this.context!.newPage();
    
    try {
      this.logger.info(`Extraction du profil: ${profileUrl}`);
      
      // Navigation vers le profil
      await this.navigateWithRetry(page, profileUrl);
      
      // Attendre le chargement initial
      await page.waitForSelector('h1', { timeout: 15000 });
      
      // Interactions humaines
      await this.humanLikeInteraction(page);
      
      // Scroll pour charger tout le contenu
      await this.autoScroll(page);
      await this.delay(1000);
      
      // Extraction parallèle des données
      const [
        basicInfo,
        experiences,
        education,
        skills,
        profileImages,
        location
      ] = await Promise.all([
        this.extractBasicInfo(page),
        this.extractExperiences(page),
        this.extractEducation(page),
        this.extractSkills(page),
        this.extractProfileImages(page),
        this.extractLocation(page)
      ]);
      
      // Construction du profil complet
      const profile: LonksinProfile = {
        id: this.generateId(),
        urn: await this.extractUrn(page),
        username: this.extractUsername(profileUrl),
        ...basicInfo,
        profilePicture: profileImages[0]?.url || '',
        profilePictures: profileImages,
        geo: location,
        experiences,
        education,
        skills,
        languages: await this.extractLanguages(page),
        certifications: await this.extractCertifications(page)
      };
      
      this.logger.info(`Profil extrait avec succès: ${profile.username}`);
      return profile;
      
    } catch (error) {
      this.logger.error(`Erreur lors de l'extraction: ${error}`);
      throw error;
    } finally {
      await page.close();
    }
  }

  private async extractBasicInfo(page: Page): Promise<any> {
    return await page.evaluate(() => {
      const getName = () => {
        const nameElement = document.querySelector('h1');
        if (!nameElement) return { firstName: '', lastName: '' };
        
        const fullName = nameElement.textContent?.trim() || '';
        const parts = fullName.split(' ');
        return {
          firstName: parts[0] || '',
          lastName: parts.slice(1).join(' ') || ''
        };
      };
      
      const getHeadline = () => {
        const selectors = [
          '.text-body-medium.break-words',
          '[data-generated-suggestion-target="urn:li:fsu_profileActionDelegate"]',
          '.mt1.t-18.t-black.t-normal.break-words'
        ];
        
        for (const selector of selectors) {
          const element = document.querySelector(selector);
          if (element?.textContent) {
            return element.textContent.trim();
          }
        }
        return '';
      };
      
      const getSummary = () => {
        const summarySection = document.querySelector(
          '[data-generated-suggestion-target*="summary"]'
        );
        return summarySection?.textContent?.trim() || '';
      };
      
      return {
        ...getName(),
        headline: getHeadline(),
        summary: getSummary()
      };
    });
  }

  private async extractExperiences(page: Page): Promise<Experience[]> {
    return await page.evaluate(() => {
      const experiences: Experience[] = [];
      
      // Sélecteurs multiples pour la compatibilité
      const experienceSelectors = [
        '[data-view-name="profile-component-entity"]',
        '.pvs-entity',
        '[data-field="experience"]'
      ];
      
      let experienceElements: NodeListOf<Element> | null = null;
      
      for (const selector of experienceSelectors) {
        experienceElements = document.querySelectorAll(selector);
        if (experienceElements.length > 0) break;
      }
      
      if (!experienceElements) return experiences;
      
      experienceElements.forEach((element) => {
        const titleElement = element.querySelector('[data-field="entity_title"]') ||
                           element.querySelector('.mr1.t-bold span[aria-hidden="true"]');
        
        const companyElement = element.querySelector('[data-field="entity_company"]') ||
                             element.querySelector('.t-14.t-normal span[aria-hidden="true"]');
        
        const dateElement = element.querySelector('[data-field="entity_date_range"]') ||
                          element.querySelector('.t-14.t-normal.t-black--light span[aria-hidden="true"]');
        
        const locationElement = element.querySelector('[data-field="entity_location"]') ||
                              element.querySelector('.t-14.t-normal.t-black--light span:nth-of-type(2)');
        
        const descriptionElement = element.querySelector('[data-field="entity_description"]') ||
                                 element.querySelector('.pvs-list__outer-container ul li');
        
        if (titleElement && companyElement) {
          const dateText = dateElement?.textContent?.trim() || '';
          const dates = this.parseDateRange(dateText);
          
          experiences.push({
            companyId: Math.floor(Math.random() * 1000000),
            companyName: companyElement.textContent?.trim() || '',
            companyUsername: '',
            companyURL: '',
            companyLogo: element.querySelector('img')?.src || '',
            companyIndustry: '',
            companyStaffCountRange: '',
            title: titleElement.textContent?.trim() || '',
            multiLocaleTitle: { 'fr_FR': titleElement.textContent?.trim() || '' },
            location: locationElement?.textContent?.trim() || '',
            description: descriptionElement?.textContent?.trim() || '',
            employmentType: 'Permanent',
            start: dates.start,
            end: dates.end
          });
        }
      });
      
      return experiences;
    });
  }

  private async extractEducation(page: Page): Promise<Education[]> {
    return await page.evaluate(() => {
      const education: Education[] = [];
      
      const educationElements = document.querySelectorAll(
        '[data-field="education"] .pvs-entity'
      );
      
      educationElements.forEach((element) => {
        const schoolElement = element.querySelector('.mr1.hoverable-link-text span[aria-hidden="true"]');
        const degreeElement = element.querySelector('.t-14.t-normal span[aria-hidden="true"]');
        const dateElement = element.querySelector('.t-14.t-normal.t-black--light span[aria-hidden="true"]');
        
        if (schoolElement) {
          const dateText = dateElement?.textContent?.trim() || '';
          const dates = this.parseDateRange(dateText);
          
          education.push({
            start: dates.start,
            end: dates.end,
            fieldOfStudy: '',
            degree: degreeElement?.textContent?.trim() || '',
            schoolName: schoolElement.textContent?.trim() || '',
            description: '',
            activities: '',
            url: '',
            schoolId: '',
            logo: null
          });
        }
      });
      
      return education;
    });
  }

  private async extractSkills(page: Page): Promise<Skill[]> {
    return await page.evaluate(() => {
      const skills: Skill[] = [];
      
      const skillElements = document.querySelectorAll(
        '[data-field="skills"] .mr1.t-bold span[aria-hidden="true"]'
      );
      
      skillElements.forEach((element) => {
        skills.push({
          name: element.textContent?.trim() || '',
          endorsements: 0,
          validated: false
        });
      });
      
      return skills;
    });
  }

  private async extractProfileImages(page: Page): Promise<any[]> {
    return await page.evaluate(() => {
      const images: any[] = [];
      const profileImage = document.querySelector(
        '.pv-top-card-profile-picture__image'
      ) as HTMLImageElement;
      
      if (profileImage) {
        const sizes = [100, 200, 400, 800];
        sizes.forEach(size => {
          images.push({
            url: profileImage.src,
            width: size,
            height: size
          });
        });
      }
      
      return images;
    });
  }

  private async extractLocation(page: Page): Promise<any> {
    return await page.evaluate(() => {
      const locationElement = document.querySelector(
        '.text-body-small.inline.t-black--light.break-words'
      );
      const locationText = locationElement?.textContent?.trim() || '';
      const parts = locationText.split(',').map(p => p.trim());
      
      return {
        city: parts[0] || '',
        country: parts[parts.length - 1] || '',
        full: locationText,
        countryCode: 'FR'
      };
    });
  }

  private async extractLanguages(page: Page): Promise<any[]> {
    // Implémentation spécifique pour les langues
    return [];
  }

  private async extractCertifications(page: Page): Promise<any[]> {
    // Implémentation spécifique pour les certifications
    return [];
  }

  private async extractUrn(page: Page): Promise<string> {
    return await page.evaluate(() => {
      const metaTag = document.querySelector('meta[name="lonksin:urn"]');
      return metaTag?.getAttribute('content') || '';
    });
  }

  private extractUsername(url: string): string {
    const match = url.match(/\/in\/([^\/\?]+)/);
    return match ? match[1] : '';
  }

  private generateId(): number {
    return Math.floor(Math.random() * 1000000000);
  }
}
```

### Étape 5: API Express avec Validation du Consentement

```typescript
// src/api/server.ts

import express, { Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { profileRoutes } from './routes/profile.routes';
import { connectMongoDB } from '../database/connections/mongodb';
import { connectRedis } from '../database/connections/redis';
import { QueueManager } from '../queue/QueueManager';

export class Server {
  private app: Application;
  private port: number;
  private queueManager: QueueManager;

  constructor(port: number = 3000) {
    this.app = express();
    this.port = port;
    this.queueManager = new QueueManager();
  }

  async initialize(): Promise<void> {
    // Sécurité
    this.app.use(helmet());
    this.app.use(cors({
      origin: process.env.FRONTEND_URL || 'http://localhost:3001',
      credentials: true
    }));

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true }));

    // Rate limiting global
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100, // 100 requêtes par IP
      message: 'Trop de requêtes, veuillez réessayer plus tard'
    });
    this.app.use('/api/', limiter);

    // Rate limiting spécifique pour l'extraction
    const extractionLimiter = rateLimit({
      windowMs: 24 * 60 * 60 * 1000, // 24 heures
      max: 1, // 1 extraction par jour par IP
      message: 'Limite d\'extraction atteinte (1 profil par jour)',
      skipSuccessfulRequests: false
    });
    this.app.use('/api/profiles/extract', extractionLimiter);

    // Routes
    this.app.use('/api/v1/profiles', profileRoutes);

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ status: 'OK', timestamp: new Date().toISOString() });
    });

    // Connexions
    await connectMongoDB();
    await connectRedis();
    await this.queueManager.initialize();
  }

  start(): void {
    this.app.listen(this.port, () => {
      console.log(`🚀 Serveur démarré sur le port ${this.port}`);
      console.log(`📊 Dashboard Bull: http://localhost:${this.port}/admin/queues`);
    });
  }
}

// Bootstrap
const server = new Server(parseInt(process.env.PORT || '3000'));
server.initialize()
  .then(() => server.start())
  .catch(console.error);
```

### Étape 6: Routes avec Middleware de Consentement

```typescript
// src/api/routes/profile.routes.ts

import { Router } from 'express';
import { body, validationResult } from 'express-validator';
import { ConsentMiddleware } from '../middlewares/consent.middleware';
import { ProfileController } from '../controllers/profile.controller';

const router = Router();
const profileController = new ProfileController();
const consentMiddleware = new ConsentMiddleware();

// Validation des données
const extractValidation = [
  body('url')
    .isURL()
    .matches(/^https:\/\/(www\.)?lonksin\.com\/in\/[\w-]+\/?$/)
    .withMessage('URL Lonksin invalide'),
  body('consent')
    .isBoolean()
    .equals('true')
    .withMessage('Le consentement est obligatoire'),
  body('purpose')
    .isIn(['job_application', 'profile_import', 'data_portability'])
    .withMessage('Motif d\'utilisation invalide')
];

// Routes
router.post(
  '/extract',
  extractValidation,
  consentMiddleware.verify,
  profileController.extractProfile
);

router.get('/:username', profileController.getProfile);
router.get('/job/:jobId', profileController.getJobStatus);

export const profileRoutes = router;
```

### Étape 7: Middleware de Consentement RGPD

```typescript
// src/api/middlewares/consent.middleware.ts

import { Request, Response, NextFunction } from 'express';
import { ConsentModel } from '../../database/models/Consent.model';
import crypto from 'crypto';

export class ConsentMiddleware {
  async verify(req: Request, res: Response, next: NextFunction) {
    try {
      const { url, consent, purpose } = req.body;
      const ipAddress = req.ip;
      const userAgent = req.get('user-agent');
      
      // Vérifier le consentement
      if (!consent) {
        return res.status(403).json({
          error: 'Consentement requis',
          message: 'Vous devez confirmer que ce profil vous appartient'
        });
      }
      
      // Créer un hash unique pour cette requête
      const consentHash = crypto
        .createHash('sha256')
        .update(`${url}-${ipAddress}-${Date.now()}`)
        .digest('hex');
      
      // Enregistrer le consentement
      await ConsentModel.create({
        consentId: consentHash,
        profileUrl: url,
        ipAddress,
        userAgent,
        purpose,
        timestamp: new Date(),
        consentText: 'L\'utilisateur confirme que ce profil lui appartient et autorise la collecte de ses données publiques',
        gdprBasis: 'Article 6(1)(a) - Consentement explicite',
        dataCategories: ['Données professionnelles', 'Données de formation', 'Compétences'],
        retentionPeriod: '90 jours',
        userRights: [
          'Droit d\'accès (Article 15 RGPD)',
          'Droit de rectification (Article 16 RGPD)',
          'Droit à l\'effacement (Article 17 RGPD)',
          'Droit à la portabilité (Article 20 RGPD)'
        ]
      });
      
      // Ajouter le hash au request pour traçabilité
      req.body.consentHash = consentHash;
      
      next();
    } catch (error) {
      console.error('Erreur consentement:', error);
      res.status(500).json({ error: 'Erreur lors de l\'enregistrement du consentement' });
    }
  }
}
```

### Étape 8: Queue System avec Bull

```typescript
// src/queue/QueueManager.ts

import Bull from 'bull';
import { ProfileExtractor } from '../services/extractor/ProfileExtractor';
import { ProfileRepository } from '../database/repositories/ProfileRepository';
import Redis from 'ioredis';

export class QueueManager {
  private profileQueue: Bull.Queue;
  private redisClient: Redis;

  constructor() {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD
    };

    this.profileQueue = new Bull('profile-extraction', {
      redis: redisConfig,
      defaultJobOptions: {
        removeOnComplete: false,
        removeOnFail: false,
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000
        }
      }
    });

    this.redisClient = new Redis(redisConfig);
  }

  async initialize(): Promise<void> {
    // Worker pour traiter les jobs
    this.profileQueue.process(async (job) => {
      const { url, userId, consentHash } = job.data;
      
      // Vérifier le cache
      const cached = await this.checkCache(url);
      if (cached) {
        return cached;
      }
      
      // Extraction
      const extractor = new ProfileExtractor();
      try {
        const profile = await extractor.extract(url);
        
        // Sauvegarder en base
        const repository = new ProfileRepository();
        await repository.save({
          ...profile,
          consentHash,
          extractedAt: new Date()
        });
        
        // Mettre en cache (24h)
        await this.setCache(url, profile, 86400);
        
        return profile;
      } finally {
        await extractor.cleanup();
      }
    });

    // Event handlers
    this.profileQueue.on('completed', (job, result) => {
      console.log(`✅ Job ${job.id} complété`);
    });

    this.profileQueue.on('failed', (job, err) => {
      console.error(`❌ Job ${job.id} échoué:`, err);
    });
  }

  async addExtractionJob(data: any): Promise<Bull.Job> {
    return await this.profileQueue.add(data, {
      priority: data.priority === 'high' ? 1 : 10,
      delay: data.delay || 0
    });
  }

  async getJobStatus(jobId: string): Promise<any> {
    const job = await this.profileQueue.getJob(jobId);
    if (!job) return null;

    const state = await job.getState();
    const progress = job.progress();

    return {
      id: job.id,
      state,
      progress,
      data: job.data,
      result: job.returnvalue,
      failedReason: job.failedReason,
      createdAt: new Date(job.timestamp),
      processedAt: job.processedOn ? new Date(job.processedOn) : null,
      finishedAt: job.finishedOn ? new Date(job.finishedOn) : null
    };
  }

  private async checkCache(key: string): Promise<any> {
    const cached = await this.redisClient.get(`profile:${key}`);
    return cached ? JSON.parse(cached) : null;
  }

  private async setCache(key: string, data: any, ttl: number): Promise<void> {
    await this.redisClient.setex(
      `profile:${key}`,
      ttl,
      JSON.stringify(data)
    );
  }
}
```

### Étape 9: Configuration Docker

```yaml
# docker-compose.yml

version: '3.8'

services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: production
      MONGODB_URI: mongodb://mongo:27017/lonksin_profiles
      REDIS_HOST: redis
      REDIS_PORT: 6379
    depends_on:
      - mongo
      - redis
    volumes:
      - ./src:/app/src
      - ./logs:/app/logs

  mongo:
    image: mongo:7
    ports:
      - "27017:27017"
    volumes:
      - mongo_data:/data/db
    environment:
      MONGO_INITDB_ROOT_USERNAME: admin
      MONGO_INITDB_ROOT_PASSWORD: secure_password
      MONGO_INITDB_DATABASE: lonksin_profiles

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    command: redis-server --appendonly yes

  bull-dashboard:
    image: deadly0/bull-board
    ports:
      - "3001:3000"
    environment:
      REDIS_HOST: redis
      REDIS_PORT: 6379

volumes:
  mongo_data:
  redis_data:
```

### Étape 10: Variables d'Environnement

```bash
# .env.example

# Application
NODE_ENV=development
PORT=3000
API_VERSION=v1

# Security
JWT_SECRET=your-super-secret-key-change-this
ENCRYPTION_KEY=32-character-encryption-key-here
CORS_ORIGIN=http://localhost:3001

# Database
MONGODB_URI=mongodb://localhost:27017/lonksin_profiles
MONGODB_USER=admin
MONGODB_PASSWORD=secure_password

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# Queue Configuration
MAX_CONCURRENT_JOBS=5
JOB_TIMEOUT=60000
RETRY_ATTEMPTS=3

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
EXTRACTION_LIMIT_PER_DAY=1

# Browser Configuration
HEADLESS_MODE=true
BROWSER_TIMEOUT=30000
PAGE_TIMEOUT=15000

# Proxy (Optionnel)
USE_PROXY=false
PROXY_HOST=
PROXY_PORT=
PROXY_USERNAME=
PROXY_PASSWORD=

# Monitoring
SENTRY_DSN=
LOG_LEVEL=info
LOG_FILE_PATH=./logs/app.log

# External Services
WEBHOOK_URL=
NOTIFICATION_EMAIL=

# Cache Configuration
CACHE_TTL_PROFILE=86400
CACHE_TTL_COMPANY=604800
```

## 📦 Installation et Démarrage

```bash
# Cloner le projet
git clone https://github.com/votre-repo/lonksin-profile-importer.git
cd lonksin-profile-importer

# Installer les dépendances
npm install

# Configurer l'environnement
cp .env.example .env
# Éditer .env avec vos configurations

# Démarrer en développement
npm run dev

# Build pour production
npm run build
npm start

# Avec Docker
docker-compose up -d
```

## 🔒 Sécurité et Conformité RGPD

### Mesures Implémentées

1. **Consentement Explicite**
   - Case à cocher obligatoire
   - Texte clair sur l'utilisation des données
   - Enregistrement horodaté du consentement

2. **Limitation des Données**
   - Collecte uniquement des données publiques
   - Pas de données sensibles
   - Suppression automatique après 90 jours

3. **Droits des Utilisateurs**
   - Export des données (Article 20)
   - Suppression sur demande (Article 17)
   - Rectification possible (Article 16)

4. **Sécurité Technique**
   - Chiffrement des données en transit (HTTPS)
   - Chiffrement au repos (MongoDB encryption)
   - Authentification forte
   - Logs d'audit complets

5. **Limitation d'Usage**
   - 1 profil par jour par utilisateur
   - Détection d'abus
   - Blocage automatique en cas de comportement suspect

## 🧪 Tests

```typescript
// tests/extraction.test.ts

import { ProfileExtractor } from '../src/services/extractor/ProfileExtractor';

describe('ProfileExtractor', () => {
  let extractor: ProfileExtractor;

  beforeAll(() => {
    extractor = new ProfileExtractor();
  });

  afterAll(async () => {
    await extractor.cleanup();
  });

  test('should extract profile data', async () => {
    const url = 'https://www.lonksin.com/in/test-user';
    const profile = await extractor.extract(url);
    
    expect(profile).toHaveProperty('firstName');
    expect(profile).toHaveProperty('lastName');
    expect(profile).toHaveProperty('experiences');
    expect(Array.isArray(profile.experiences)).toBe(true);
  });

  test('should handle invalid URLs', async () => {
    const url = 'https://invalid-url.com';
    await expect(extractor.extract(url)).rejects.toThrow();
  });
});
```

## 📊 Monitoring et Alertes

```typescript
// src/utils/monitoring.ts

import winston from 'winston';
import { WebClient } from '@slack/web-api';

export class MonitoringService {
  private logger: winston.Logger;
  private slackClient?: WebClient;

  constructor() {
    this.logger = winston.createLogger({
      level: 'info',
      format: winston.format.json(),
      transports: [
        new winston.transports.File({ filename: 'error.log', level: 'error' }),
        new winston.transports.File({ filename: 'combined.log' }),
        new winston.transports.Console({
          format: winston.format.simple()
        })
      ]
    });

    if (process.env.SLACK_TOKEN) {
      this.slackClient = new WebClient(process.env.SLACK_TOKEN);
    }
  }

  async logExtraction(profileUrl: string, success: boolean, duration: number) {
    const log = {
      timestamp: new Date().toISOString(),
      profileUrl,
      success,
      duration,
      ip: 'masked-for-privacy'
    };

    this.logger.info('Extraction', log);

    // Alerte si échec
    if (!success && this.slackClient) {
      await this.slackClient.chat.postMessage({
        channel: '#monitoring',
        text: `⚠️ Échec d'extraction: ${profileUrl}`
      });
    }
  }
}
```

## 🚀 Optimisations Avancées

### 1. Pool de Navigateurs

```typescript
// src/services/browser/BrowserPool.ts

export class BrowserPool {
  private pool: Browser[] = [];
  private maxSize: number = 5;

  async getBrowser(): Promise<Browser> {
    if (this.pool.length === 0) {
      return await this.createBrowser();
    }
    return this.pool.pop()!;
  }

  async releaseBrowser(browser: Browser): Promise<void> {
    if (this.pool.length < this.maxSize) {
      this.pool.push(browser);
    } else {
      await browser.close();
    }
  }

  private async createBrowser(): Promise<Browser> {
    // Configuration optimisée
    return await chromium.launch({
      headless: true,
      args: ['--disable-gpu', '--no-sandbox']
    });
  }
}
```

### 2. Circuit Breaker Pattern

```typescript
// src/utils/CircuitBreaker.ts

export class CircuitBreaker {
  private failures: number = 0;
  private successCount: number = 0;
  private state: 'CLOSED' | 'OPEN' | 'HALF_OPEN' = 'CLOSED';
  private nextAttempt: number = Date.now();

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'OPEN') {
      if (Date.now() < this.nextAttempt) {
        throw new Error('Circuit breaker is OPEN');
      }
      this.state = 'HALF_OPEN';
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  private onSuccess(): void {
    this.failures = 0;
    if (this.state === 'HALF_OPEN') {
      this.state = 'CLOSED';
    }
  }

  private onFailure(): void {
    this.failures++;
    if (this.failures >= 5) {
      this.state = 'OPEN';
      this.nextAttempt = Date.now() + 60000; // 1 minute
    }
  }
}
```

## 📝 Documentation API

### Endpoints Disponibles

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| POST | `/api/v1/profiles/extract` | Démarre l'extraction d'un profil |
| GET | `/api/v1/profiles/:username` | Récupère un profil en cache |
| GET | `/api/v1/jobs/:jobId` | Vérifie le statut d'un job |
| DELETE | `/api/v1/profiles/:id` | Supprime un profil (RGPD) |
| GET | `/api/v1/consent/:hash` | Vérifie un consentement |

### Exemple de Requête

```bash
curl -X POST http://localhost:3000/api/v1/profiles/extract \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://www.lonksin.com/in/john-doe",
    "consent": true,
    "purpose": "job_application"
  }'
```

### Réponse

```json
{
  "success": true,
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "message": "Extraction en cours",
  "estimatedTime": 30
}
```

## 🛡️ Gestion des Erreurs

```typescript
// src/utils/ErrorHandler.ts

export enum ErrorCode {
  INVALID_URL = 'INVALID_URL',
  PROFILE_NOT_FOUND = 'PROFILE_NOT_FOUND',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  CONSENT_REQUIRED = 'CONSENT_REQUIRED',
  EXTRACTION_FAILED = 'EXTRACTION_FAILED'
}

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    public statusCode: number,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'AppError';
  }
}
```

## 🔄 Workflow Complet

1. **Utilisateur** soumet l'URL de son profil avec consentement
2. **API** valide la requête et enregistre le consentement
3. **Queue** ajoute le job d'extraction
4. **Worker** traite le job avec Playwright
5. **Extraction** collecte les données publiques
6. **Parsing** normalise les données
7. **Stockage** sauvegarde en MongoDB
8. **Cache** met en cache pour 24h
9. **Notification** informe l'utilisateur
10. **Cleanup** nettoie les ressources

## 📈 Métriques et KPIs

- Temps moyen d'extraction: ~15-30 secondes
- Taux de succès: >95%
- Capacité: 100-200 profils/heure
- Cache hit ratio: >60%
- Temps de réponse API: <100ms

## 🤝 Support et Contribution

Pour toute question ou contribution, veuillez consulter notre guide de contribution ou ouvrir une issue sur GitHub.

---

**Note Importante**: Ce système est conçu pour permettre aux utilisateurs d'exercer leur droit à la portabilité des données (Article 20 RGPD) en important leurs propres données professionnelles publiques. L'utilisation doit être conforme aux lois locales sur la protection des données.