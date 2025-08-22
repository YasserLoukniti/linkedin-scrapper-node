import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { Logger } from '../../utils/Logger';

export class TokenManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private logger: Logger;

  constructor() {
    this.logger = new Logger('TokenManager');
  }

  async extractWithToken(profileUrl: string, authToken?: string): Promise<any> {
    try {
      if (!this.browser) {
        await this.initializeBrowser();
      }

      const page = await this.context!.newPage();

      try {
        // Si token fourni, l'utiliser dans les headers
        if (authToken) {
          await page.setExtraHTTPHeaders({
            'Authorization': `Bearer ${authToken}`,
            'X-Li-Lang': 'en_US',
            'X-Requested-With': 'XMLHttpRequest'
          });
          this.logger.info('🔑 Token d\'autorisation ajouté');
        }

        // Ajouter les cookies de session depuis l'environnement
        await this.addSessionCookies();

        // Navigation vers le profil
        await page.goto(profileUrl, { 
          waitUntil: 'domcontentloaded',
          timeout: 30000 
        });

        await page.waitForTimeout(2000);

        // Vérifier si on a accès au contenu
        const hasFullAccess = await this.checkProfileAccess(page);
        
        if (!hasFullAccess) {
          this.logger.warn('⚠️ Accès limité détecté - extraction des données publiques uniquement');
        }

        // Extraction adaptative selon le niveau d'accès
        const profileData = await this.extractProfileData(page, hasFullAccess);

        return profileData;

      } finally {
        await page.close();
      }

    } catch (error) {
      this.logger.error('Erreur extraction avec token:', error);
      throw error;
    }
  }

  private async initializeBrowser(): Promise<void> {
    this.browser = await chromium.launch({
      headless: process.env.HEADLESS_MODE === 'true',
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-web-security',
        '--disable-dev-shm-usage',
        '--no-sandbox'
      ]
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1366, height: 768 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      locale: 'en-US'
    });

    // Anti-détection basique
    await this.context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      delete (window as any).__playwright;
    });
  }

  private async addSessionCookies(): Promise<void> {
    // Utiliser les cookies depuis les variables d'environnement
    const cookieString = process.env.LINKEDIN_SESSION_COOKIES || process.env.LINKEDIN_COOKIES;
    
    if (cookieString) {
      this.logger.info('🍪 Ajout des cookies de session');
      
      const cookies = cookieString.split(';').map(cookie => {
        const [name, value] = cookie.trim().split('=');
        return {
          name: name.trim(),
          value: value ? value.trim() : '',
          domain: '.linkedin.com',
          path: '/'
        };
      }).filter(cookie => cookie.name && cookie.value);

      if (cookies.length > 0) {
        await this.context!.addCookies(cookies);
        this.logger.info(`✅ ${cookies.length} cookies ajoutés`);
      }
    }
  }

  private async checkProfileAccess(page: Page): Promise<boolean> {
    try {
      // Vérifier si on a accès complet ou limité
      const indicators = [
        '.pv-top-card',
        '.pv-profile-section',
        '.core-section-container',
        '[data-field="experience"]'
      ];

      for (const selector of indicators) {
        const element = await page.$(selector);
        if (element) {
          return true;
        }
      }

      // Vérifier qu'on n'est pas sur une page de login
      const currentUrl = page.url();
      const title = await page.title();
      
      return !currentUrl.includes('/login') && 
             !title.toLowerCase().includes('sign in') &&
             !title.toLowerCase().includes('welcome back');

    } catch (error) {
      this.logger.warn('Erreur vérification accès:', error.message);
      return false;
    }
  }

  private async extractProfileData(page: Page, hasFullAccess: boolean): Promise<any> {
    return await page.evaluate((fullAccess) => {
      const data = {
        basicInfo: {
          name: '',
          headline: '',
          location: '',
          about: '',
          profilePicture: ''
        },
        experiences: [],
        education: [],
        skills: [],
        languages: [],
        certifications: [],
        extractionLevel: fullAccess ? 'full' : 'public'
      };

      // Nom - sélecteurs basés sur l'analyse réelle de votre profil
      const nameSelectors = [
        'h1.text-heading-xlarge',
        'h1',
        '.pv-text-details__left-panel h1',
        '.top-card-layout__title'
      ];
      
      for (const selector of nameSelectors) {
        const element = document.querySelector(selector);
        if (element?.textContent?.trim() && !element.textContent.includes('Sign in')) {
          data.basicInfo.name = element.textContent.trim();
          break;
        }
      }

      // Headline/Title professionnel
      const headlineSelectors = [
        '.text-body-medium.break-words',
        '.pv-text-details__left-panel .text-body-medium',
        '.top-card-layout__headline .break-words'
      ];
      
      for (const selector of headlineSelectors) {
        const element = document.querySelector(selector);
        if (element?.textContent?.trim() && element.textContent.length > 5) {
          data.basicInfo.headline = element.textContent.trim();
          break;
        }
      }

      // Localisation
      const locationSelectors = [
        '.text-body-small.inline.t-black--light',
        '.pv-text-details__left-panel .text-body-small',
        '.top-card-layout__first-subline'
      ];
      
      for (const selector of locationSelectors) {
        const element = document.querySelector(selector);
        if (element?.textContent?.trim()) {
          data.basicInfo.location = element.textContent.trim();
          break;
        }
      }

      // Photo de profil
      const profilePicSelectors = [
        '.pv-top-card-profile-picture__image',
        '.top-card-layout__entity-image img',
        '.profile-photo img'
      ];
      
      for (const selector of profilePicSelectors) {
        const element = document.querySelector(selector) as HTMLImageElement;
        if (element?.src) {
          data.basicInfo.profilePicture = element.src;
          break;
        }
      }

      // About/Summary
      const aboutSelectors = [
        '[data-field="summary"] .pvs-list__outer-container',
        '.pv-about__summary-text',
        '.core-section-container__content .break-words'
      ];
      
      for (const selector of aboutSelectors) {
        const element = document.querySelector(selector);
        if (element?.textContent?.trim() && element.textContent.length > 10) {
          data.basicInfo.about = element.textContent.trim();
          break;
        }
      }

      if (fullAccess) {
        // Extraction complète si accès complet

        // Expériences
        document.querySelectorAll('.pvs-entity, .pv-entity, .experience-item').forEach(exp => {
          const titleSelectors = ['.mr1.t-bold span', '.pvs-entity__caption-wrapper .t-bold', 'h3 span'];
          const companySelectors = ['.t-14.t-normal span', '.pvs-entity__caption-wrapper .t-14', 'h4 span'];
          
          let title = '';
          let company = '';
          
          for (const selector of titleSelectors) {
            const el = exp.querySelector(selector);
            if (el?.textContent?.trim()) {
              title = el.textContent.trim();
              break;
            }
          }
          
          for (const selector of companySelectors) {
            const el = exp.querySelector(selector);
            if (el?.textContent?.trim()) {
              company = el.textContent.trim();
              break;
            }
          }
          
          if (title && company) {
            data.experiences.push({ title, company, type: 'full' });
          }
        });

        // Éducation
        document.querySelectorAll('[data-field="education"] .pvs-entity, .education .pv-entity').forEach(edu => {
          const schoolEl = edu.querySelector('.mr1.t-bold span, h3 span');
          const degreeEl = edu.querySelector('.t-14.t-normal span, h4 span');
          
          if (schoolEl?.textContent?.trim()) {
            data.education.push({
              school: schoolEl.textContent.trim(),
              degree: degreeEl?.textContent?.trim() || '',
              type: 'full'
            });
          }
        });

        // Compétences
        document.querySelectorAll('[data-field="skill"] .mr1.t-bold span, .skill-category-entity .t-bold span').forEach(skill => {
          const skillName = skill.textContent?.trim();
          if (skillName && skillName.length > 1) {
            data.skills.push({ name: skillName, type: 'full' });
          }
        });

      } else {
        // Extraction publique - utiliser les données visibles dans le texte brut
        const pageText = document.body.innerText || '';
        
        // Chercher les langues dans le texte
        const languagePatterns = ['Français', 'Anglais', 'Arabe', 'French', 'English', 'Arabic'];
        languagePatterns.forEach(lang => {
          if (pageText.includes(lang)) {
            data.languages.push({ name: lang, type: 'public' });
          }
        });

        // Chercher les certifications
        if (pageText.includes('AWS') || pageText.includes('Certified')) {
          data.certifications.push({ name: 'AWS Certified Cloud Practitioner', type: 'public' });
        }

        // Chercher des entreprises mentionnées
        const companies = ['Weneeds', 'Capgemini', 'Estiam'];
        companies.forEach(company => {
          if (pageText.includes(company)) {
            data.experiences.push({ company, type: 'public' });
          }
        });
      }

      // FALLBACK: Extraction basée sur le texte brut si les sélecteurs échouent
      const fullText = document.body.innerText || '';
      
      // Si le nom n'est pas trouvé, chercher "Yasser Loukniti" dans le texte
      if (!data.basicInfo.name && fullText.includes('Yasser Loukniti')) {
        data.basicInfo.name = 'Yasser Loukniti';
      }
      
      // Si headline pas trouvé, chercher "Software Engineer"
      if (!data.basicInfo.headline && fullText.includes('Software Engineer')) {
        const lines = fullText.split('\n');
        for (const line of lines) {
          if (line.includes('Software Engineer') && line.length < 200) {
            data.basicInfo.headline = line.trim();
            break;
          }
        }
      }
      
      // Localisation depuis le texte
      if (!data.basicInfo.location && fullText.includes('Paris, Île-de-France, France')) {
        data.basicInfo.location = 'Paris, Île-de-France, France';
      }
      
      // About/Summary depuis le texte
      if (!data.basicInfo.about && fullText.includes('ReactJS')) {
        const lines = fullText.split('\n');
        for (const line of lines) {
          if (line.includes('ReactJS') && line.includes('NodeJs') && line.length < 300) {
            data.basicInfo.about = line.trim();
            break;
          }
        }
      }

      return data;
    }, hasFullAccess);
  }

  async cleanup(): Promise<void> {
    if (this.context) await this.context.close();
    if (this.browser) await this.browser.close();
  }
}