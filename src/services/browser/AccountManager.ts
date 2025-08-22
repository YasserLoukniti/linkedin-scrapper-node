import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { Logger } from '../../utils/Logger';
import path from 'path';
import fs from 'fs';

export interface LinkedInAccount {
  email: string;
  password: string;
  name: string;
  active: boolean;
  lastUsed?: Date;
  sessionFile?: string;
  isBanned?: boolean;
}

export class AccountManager {
  private browser: Browser | null = null;
  private accounts: LinkedInAccount[] = [];
  private currentAccount: LinkedInAccount | null = null;
  private currentContext: BrowserContext | null = null;
  private logger: Logger;
  private sessionDataPath: string;

  constructor() {
    this.logger = new Logger('AccountManager');
    this.sessionDataPath = path.join(process.cwd(), 'session-data');
    
    if (!fs.existsSync(this.sessionDataPath)) {
      fs.mkdirSync(this.sessionDataPath, { recursive: true });
    }

    this.loadAccounts();
  }

  private loadAccounts(): void {
    try {
      // Essayer de charger depuis LINKEDIN_ACCOUNTS (JSON)
      const accountsJson = process.env.LINKEDIN_ACCOUNTS;
      if (accountsJson && accountsJson.trim()) {
        try {
          this.accounts = JSON.parse(accountsJson);
          this.logger.info(`📁 ${this.accounts.length} comptes LinkedIn chargés depuis LINKEDIN_ACCOUNTS`);
          
          // Valider les comptes
          this.accounts = this.accounts.filter(acc => acc.email && acc.password);
          this.logger.info(`✅ ${this.accounts.length} comptes valides après validation`);
          return;
        } catch (jsonError) {
          this.logger.error('❌ Erreur parsing JSON LINKEDIN_ACCOUNTS:', jsonError.message);
          this.logger.info('📝 Format attendu: [{"email":"test@gmail.com","password":"mdp","name":"Account1","active":true}]');
        }
      }

      // Fallback: format simple
      const email = process.env.LINKEDIN_EMAIL;
      const password = process.env.LINKEDIN_PASSWORD;
      
      if (email && password) {
        this.accounts = [{
          email: email.trim(),
          password: password.trim(),
          name: 'MainAccount',
          active: true
        }];
        this.logger.info('📁 1 compte LinkedIn chargé depuis LINKEDIN_EMAIL/PASSWORD');
        return;
      }

      this.logger.warn('⚠️ Aucun compte LinkedIn configuré');
      this.logger.info('💡 Configurez LINKEDIN_EMAIL + LINKEDIN_PASSWORD ou LINKEDIN_ACCOUNTS dans .env');
    } catch (error) {
      this.logger.error('❌ Erreur lors du chargement des comptes:', error);
      this.accounts = [];
    }
  }

  async getAuthenticatedPage(): Promise<Page> {
    // Essayer d'utiliser une session existante
    if (this.currentContext) {
      try {
        const page = await this.currentContext.newPage();
        const isValid = await this.validateSession(page);
        
        if (isValid) {
          this.logger.info('✅ Session existante valide');
          return page;
        } else {
          await page.close();
          this.logger.info('🔄 Session invalide, reconnexion nécessaire');
        }
      } catch (error) {
        this.logger.warn('Erreur avec session existante:', error.message);
      }
    }

    // Créer une nouvelle session
    return await this.createNewSession();
  }

  private async createNewSession(): Promise<Page> {
    const account = this.getNextAvailableAccount();
    
    if (!account) {
      throw new Error('Aucun compte LinkedIn disponible');
    }

    this.logger.info(`🔑 Connexion avec le compte: ${account.name} (${account.email})`);

    // Initialiser le navigateur si nécessaire
    if (!this.browser) {
      this.browser = await chromium.launch({
        headless: process.env.HEADLESS_MODE === 'true',
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-web-security',
          '--disable-dev-shm-usage',
          '--no-sandbox',
          '--disable-setuid-sandbox'
        ]
      });
    }

    // Créer un contexte avec session persistante
    const sessionFile = path.join(this.sessionDataPath, `session-${account.name}.json`);
    
    try {
      this.currentContext = await this.browser.newContext({
        storageState: fs.existsSync(sessionFile) ? sessionFile : undefined,
        viewport: { width: 1366, height: 768 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      });
    } catch (error) {
      // Si erreur avec la session sauvée, créer un contexte vide
      this.currentContext = await this.browser.newContext({
        viewport: { width: 1366, height: 768 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      });
    }

    const page = await this.currentContext.newPage();

    try {
      // Tenter la connexion automatique
      await this.performLogin(page, account);
      
      // Sauvegarder la session
      await this.currentContext.storageState({ path: sessionFile });
      account.sessionFile = sessionFile;
      account.lastUsed = new Date();
      
      this.currentAccount = account;
      this.logger.info('✅ Connexion réussie et session sauvegardée');
      
      return page;

    } catch (error) {
      await page.close();
      this.logger.error(`❌ Échec de connexion pour ${account.email}:`, error.message);
      
      // Marquer le compte comme potentiellement banni
      account.isBanned = true;
      
      // Essayer le compte suivant
      const nextAccount = this.getNextAvailableAccount();
      if (nextAccount && nextAccount !== account) {
        this.logger.info('🔄 Tentative avec le compte suivant...');
        return await this.createNewSession();
      }
      
      throw new Error('Tous les comptes LinkedIn sont indisponibles');
    }
  }

  private async performLogin(page: Page, account: LinkedInAccount): Promise<void> {
    try {
      this.logger.info(`🔐 Connexion automatique pour: ${account.email}`);

      // Aller sur la page de connexion
      await page.goto('https://linkedin.com/login', { waitUntil: 'networkidle' });

      // Remplir les champs de connexion
      await page.fill('#username', account.email);
      await page.fill('#password', account.password);

      // Attendre un peu pour simuler la saisie humaine
      await page.waitForTimeout(1000 + Math.random() * 2000);

      // Cliquer sur se connecter
      await page.click('button[type="submit"]');

      // Attendre la redirection ou la page de challenge
      await page.waitForLoadState('networkidle');

      // Vérifier si on a besoin de validation 2FA/captcha
      const needsChallenge = await this.checkForChallenge(page);
      
      if (needsChallenge) {
        this.logger.warn('🔐 Challenge détecté (2FA/Captcha) - intervention manuelle requise');
        
        // Attendre que l'utilisateur résolve le challenge (max 2 minutes)
        await this.waitForChallengeResolution(page, 120000);
      }

      // Vérifier que la connexion est réussie
      const isLoggedIn = await this.validateSession(page);
      
      if (!isLoggedIn) {
        throw new Error('Échec de connexion automatique');
      }

      this.logger.info('✅ Connexion automatique réussie');

    } catch (error) {
      this.logger.error('❌ Erreur lors de la connexion automatique:', error);
      throw error;
    }
  }

  private async checkForChallenge(page: Page): Promise<boolean> {
    const challengeSelectors = [
      'input[name="challengeId"]',
      '.challenge-form',
      '.captcha-challenge',
      '#captcha-internal',
      '.two-step-verification'
    ];

    for (const selector of challengeSelectors) {
      const element = await page.$(selector);
      if (element) {
        return true;
      }
    }

    return false;
  }

  private async waitForChallengeResolution(page: Page, maxWaitTime: number): Promise<void> {
    const startTime = Date.now();
    
    while (Date.now() - startTime < maxWaitTime) {
      const needsChallenge = await this.checkForChallenge(page);
      
      if (!needsChallenge) {
        this.logger.info('✅ Challenge résolu');
        return;
      }

      await page.waitForTimeout(2000);
    }

    throw new Error('Timeout: Challenge non résolu dans le temps imparti');
  }

  private async validateSession(page: Page): Promise<boolean> {
    try {
      // Aller sur le feed pour vérifier la connexion
      await page.goto('https://linkedin.com/feed', { waitUntil: 'domcontentloaded', timeout: 15000 });

      // Chercher des indicateurs de connexion
      const loggedInSelectors = [
        '.global-nav__me',
        '[data-test-id="nav-me-tab"]',
        '.feed-identity-module',
        'nav[aria-label="Primary Navigation"]'
      ];

      for (const selector of loggedInSelectors) {
        const element = await page.$(selector);
        if (element) {
          return true;
        }
      }

      // Vérifier qu'on n'est pas sur une page de login
      const currentUrl = page.url();
      return !currentUrl.includes('/login') && !currentUrl.includes('/uas/login');

    } catch (error) {
      this.logger.warn('Erreur validation session:', error.message);
      return false;
    }
  }

  private getNextAvailableAccount(): LinkedInAccount | null {
    // Trouver un compte actif non banni
    const availableAccounts = this.accounts.filter(acc => acc.active && !acc.isBanned);
    
    if (availableAccounts.length === 0) {
      this.logger.error('❌ Aucun compte LinkedIn disponible');
      return null;
    }

    // Utiliser le compte le moins récemment utilisé
    availableAccounts.sort((a, b) => {
      const aTime = a.lastUsed ? a.lastUsed.getTime() : 0;
      const bTime = b.lastUsed ? b.lastUsed.getTime() : 0;
      return aTime - bTime;
    });

    return availableAccounts[0];
  }

  async extractProfileWithAuth(profileUrl: string): Promise<any> {
    const page = await this.getAuthenticatedPage();

    try {
      this.logger.info(`🚀 Extraction authentifiée pour: ${profileUrl}`);

      // Navigation vers le profil
      await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2000);

      // Vérifier qu'on n'est pas redirigé vers login
      const currentUrl = page.url();
      if (currentUrl.includes('/login')) {
        throw new Error('Session expirée - redirection vers login détectée');
      }

      // Extraction complète avec les vrais sélecteurs LinkedIn
      const profileData = await page.evaluate(() => {
        const data = {
          basicInfo: {
            name: '',
            headline: '',
            location: '',
            about: ''
          },
          experiences: [],
          education: [],
          skills: [],
          languages: [],
          certifications: []
        };

        // Nom (h1 principal)
        const nameElement = document.querySelector('h1.text-heading-xlarge, h1');
        if (nameElement) {
          data.basicInfo.name = nameElement.textContent?.trim() || '';
        }

        // Headline
        const headlineElement = document.querySelector('.text-body-medium.break-words, .pv-text-details__left-panel .text-body-medium');
        if (headlineElement) {
          data.basicInfo.headline = headlineElement.textContent?.trim() || '';
        }

        // Localisation
        const locationElement = document.querySelector('.text-body-small.inline.t-black--light, .pv-text-details__left-panel .text-body-small');
        if (locationElement) {
          data.basicInfo.location = locationElement.textContent?.trim() || '';
        }

        // About/Summary
        const aboutElement = document.querySelector('.pv-about__summary-text, [data-field="summary"] .pvs-list__outer-container');
        if (aboutElement) {
          data.basicInfo.about = aboutElement.textContent?.trim() || '';
        }

        // Expériences - sélecteurs réels LinkedIn 2024
        document.querySelectorAll('.pvs-entity, .pv-entity__summary-info, .experience-item').forEach(exp => {
          const titleEl = exp.querySelector('.mr1.hoverable-link-text, .pv-entity__summary-info-v2 h3, h3');
          const companyEl = exp.querySelector('.pv-entity__secondary-title, .t-14.t-normal, .pv-entity__summary-info-v2 h4');
          
          if (titleEl && companyEl) {
            data.experiences.push({
              title: titleEl.textContent?.trim() || '',
              company: companyEl.textContent?.trim() || '',
              raw: true
            });
          }
        });

        // Éducation
        document.querySelectorAll('[data-field="education"] .pvs-entity, .education .pv-entity__summary-info').forEach(edu => {
          const schoolEl = edu.querySelector('.mr1.hoverable-link-text, h3');
          const degreeEl = edu.querySelector('.pv-entity__degree-name, .t-14.t-normal');
          
          if (schoolEl) {
            data.education.push({
              school: schoolEl.textContent?.trim() || '',
              degree: degreeEl?.textContent?.trim() || '',
              raw: true
            });
          }
        });

        // Compétences
        document.querySelectorAll('[data-field="skill"] .mr1.t-bold, .skill-category-entity .t-bold').forEach(skill => {
          const skillName = skill.textContent?.trim();
          if (skillName && skillName.length > 1) {
            data.skills.push({
              name: skillName,
              raw: true
            });
          }
        });

        // Langues
        document.querySelectorAll('[data-field="languages"] .pvs-entity, .languages .pv-entity__summary-info').forEach(lang => {
          const langEl = lang.querySelector('.mr1.t-bold, h3');
          if (langEl) {
            data.languages.push({
              name: langEl.textContent?.trim() || '',
              raw: true
            });
          }
        });

        return data;
      });

      this.logger.info(`✅ Extraction complétée: ${profileData.basicInfo.name}`);
      return profileData;

    } finally {
      await page.close();
    }
  }

  async getCurrentAccountInfo(): Promise<{
    account: string;
    sessionValid: boolean;
    accountsAvailable: number;
    bannedAccounts: number;
  }> {
    return {
      account: this.currentAccount?.name || 'None',
      sessionValid: !!this.currentContext,
      accountsAvailable: this.accounts.filter(acc => acc.active && !acc.isBanned).length,
      bannedAccounts: this.accounts.filter(acc => acc.isBanned).length
    };
  }

  async switchAccount(): Promise<void> {
    this.logger.info('🔄 Changement de compte LinkedIn...');
    
    if (this.currentContext) {
      await this.currentContext.close();
      this.currentContext = null;
    }
    
    this.currentAccount = null;
    
    // La prochaine extraction utilisera un nouveau compte
    this.logger.info('✅ Prêt à utiliser le prochain compte disponible');
  }

  async resetBannedAccounts(): Promise<void> {
    this.accounts.forEach(account => {
      account.isBanned = false;
    });
    this.logger.info('🔄 Tous les comptes remis en service');
  }

  async cleanup(): Promise<void> {
    if (this.currentContext) await this.currentContext.close();
    if (this.browser) await this.browser.close();
  }
}