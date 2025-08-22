import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { Logger } from '../../utils/Logger';
import path from 'path';
import fs from 'fs';

export class SessionManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private logger: Logger;
  private sessionDataPath: string;

  constructor() {
    this.logger = new Logger('SessionManager');
    this.sessionDataPath = path.join(process.cwd(), 'session-data');
    
    // Créer le dossier de session s'il n'existe pas
    if (!fs.existsSync(this.sessionDataPath)) {
      fs.mkdirSync(this.sessionDataPath, { recursive: true });
    }
  }

  async initializePersistentSession(): Promise<BrowserContext> {
    try {
      this.logger.info('🔄 Initialisation de la session persistante LinkedIn...');

      this.browser = await chromium.launch({
        headless: false, // Mode visible pour la connexion initiale
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-web-security',
          '--disable-dev-shm-usage',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--window-size=1366,768'
        ]
      });

      // Utiliser un dossier persistant pour les données de session
      this.context = await this.browser.newContext({
        storageState: this.getStorageStatePath(),
        viewport: { width: 1366, height: 768 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        locale: 'en-US',
        timezoneId: 'America/New_York'
      });

      // Scripts anti-détection
      await this.context.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        delete (window as any).__playwright;
        (window as any).chrome = { runtime: {} };
      });

      this.logger.info('✅ Session persistante initialisée');
      return this.context;

    } catch (error) {
      this.logger.error('❌ Erreur lors de l\'initialisation de la session:', error);
      throw error;
    }
  }

  async setupLinkedInSession(): Promise<Page> {
    if (!this.context) {
      await this.initializePersistentSession();
    }

    const page = await this.context!.newPage();

    try {
      // Aller sur LinkedIn
      await page.goto('https://linkedin.com', { waitUntil: 'networkidle' });

      // Vérifier si déjà connecté
      const isLoggedIn = await this.checkIfLoggedIn(page);

      if (isLoggedIn) {
        this.logger.info('✅ Session LinkedIn déjà active');
      } else {
        this.logger.info('🔑 Connexion LinkedIn requise - page ouverte dans le navigateur');
        
        // Attendre que l'utilisateur se connecte manuellement
        await this.waitForUserLogin(page);
        
        // Sauvegarder la session
        await this.saveSessionState();
      }

      return page;

    } catch (error) {
      await page.close();
      throw error;
    }
  }

  async getAuthenticatedPage(): Promise<Page> {
    if (!this.context) {
      // Essayer de charger une session existante
      const sessionExists = fs.existsSync(this.getStorageStatePath());
      
      if (sessionExists) {
        this.logger.info('📁 Chargement de la session existante...');
        this.context = await this.initializePersistentSession();
      } else {
        this.logger.info('🆕 Aucune session trouvée - création d\'une nouvelle session');
        return await this.setupLinkedInSession();
      }
    }

    const page = await this.context!.newPage();
    
    // Vérifier que la session est toujours valide
    await page.goto('https://linkedin.com/feed', { waitUntil: 'domcontentloaded', timeout: 10000 });
    
    const isStillLoggedIn = await this.checkIfLoggedIn(page);
    
    if (!isStillLoggedIn) {
      this.logger.warn('⚠️ Session expirée - reconnexion nécessaire');
      await page.close();
      return await this.setupLinkedInSession();
    }

    this.logger.info('✅ Session LinkedIn valide');
    return page;
  }

  private async checkIfLoggedIn(page: Page): Promise<boolean> {
    try {
      // Chercher des indicateurs de connexion
      const indicators = [
        'nav[data-test-id="global-nav"]',
        '.global-nav__me',
        '[data-test-id="nav-me-tab"]',
        '.feed-identity-module'
      ];

      for (const selector of indicators) {
        const element = await page.$(selector);
        if (element) {
          return true;
        }
      }

      // Vérifier l'URL - si on est redirigé vers login c'est qu'on n'est pas connecté
      const currentUrl = page.url();
      return !currentUrl.includes('/login') && !currentUrl.includes('/uas/login');

    } catch (error) {
      this.logger.warn('Erreur lors de la vérification de connexion:', error.message);
      return false;
    }
  }

  private async waitForUserLogin(page: Page): Promise<void> {
    this.logger.info('👤 Veuillez vous connecter à LinkedIn dans le navigateur ouvert...');
    
    // Attendre que l'utilisateur se connecte (max 5 minutes)
    const maxWaitTime = 5 * 60 * 1000; // 5 minutes
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitTime) {
      const isLoggedIn = await this.checkIfLoggedIn(page);
      
      if (isLoggedIn) {
        this.logger.info('✅ Connexion détectée !');
        return;
      }

      // Attendre 2 secondes avant de vérifier à nouveau
      await page.waitForTimeout(2000);
    }

    throw new Error('Timeout: La connexion LinkedIn n\'a pas été détectée dans les 5 minutes');
  }

  private async saveSessionState(): Promise<void> {
    try {
      if (this.context) {
        await this.context.storageState({ path: this.getStorageStatePath() });
        this.logger.info('💾 Session LinkedIn sauvegardée');
      }
    } catch (error) {
      this.logger.error('Erreur lors de la sauvegarde de session:', error);
    }
  }

  private getStorageStatePath(): string {
    return path.join(this.sessionDataPath, 'linkedin-session.json');
  }

  async clearSession(): Promise<void> {
    try {
      const sessionPath = this.getStorageStatePath();
      if (fs.existsSync(sessionPath)) {
        fs.unlinkSync(sessionPath);
        this.logger.info('🗑️ Session LinkedIn supprimée');
      }
      
      if (this.context) {
        await this.context.close();
        this.context = null;
      }
      
      if (this.browser) {
        await this.browser.close();
        this.browser = null;
      }
    } catch (error) {
      this.logger.error('Erreur lors de la suppression de session:', error);
    }
  }

  async isSessionValid(): Promise<boolean> {
    try {
      const sessionPath = this.getStorageStatePath();
      
      if (!fs.existsSync(sessionPath)) {
        return false;
      }

      // Vérifier si le fichier de session n'est pas trop ancien (24h)
      const stats = fs.statSync(sessionPath);
      const ageInMs = Date.now() - stats.mtime.getTime();
      const maxAgeMs = 24 * 60 * 60 * 1000; // 24 heures

      if (ageInMs > maxAgeMs) {
        this.logger.info('⏰ Session expirée (>24h)');
        return false;
      }

      return true;
    } catch (error) {
      this.logger.error('Erreur lors de la vérification de session:', error);
      return false;
    }
  }

  async cleanup(): Promise<void> {
    if (this.context) await this.context.close();
    if (this.browser) await this.browser.close();
  }
}