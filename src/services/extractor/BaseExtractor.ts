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
    // Sélectionner un User-Agent réaliste
    const userAgents = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15'
    ];
    
    const randomUserAgent = userAgents[Math.floor(Math.random() * userAgents.length)];

    this.browser = await chromium.launch({
      headless: process.env.HEADLESS_MODE !== 'false', // Permettre mode non-headless pour debug
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-features=VizDisplayCompositor,IsolateOrigins,site-per-process',
        '--disable-web-security',
        '--disable-features=TranslateUI',
        '--disable-ipc-flooding-protection',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--disable-client-side-phishing-detection',
        '--disable-default-apps',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-setuid-sandbox',
        '--disable-accelerated-2d-canvas',
        '--disable-gpu',
        '--disable-background-timer-throttling',
        '--disable-hang-monitor',
        '--disable-prompt-on-repost',
        '--disable-sync',
        '--metrics-recording-only',
        '--no-crash-upload',
        '--window-size=1366,768',
        `--user-agent=${randomUserAgent}`,
        '--lang=en-US,en'
      ]
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1366, height: 768 },
      userAgent: randomUserAgent,
      locale: 'en-US',
      timezoneId: 'America/New_York',
      permissions: ['geolocation'],
      geolocation: { latitude: 40.7128, longitude: -74.0060 }, // New York
      colorScheme: 'light',
      reducedMotion: 'reduce',
      forcedColors: 'none',
      extraHTTPHeaders: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'DNT': '1',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-User': '?1',
        'Sec-Fetch-Dest': 'document'
      }
    });

    // Injection de scripts anti-détection avancés
    await this.context.addInitScript(() => {
      // Supprimer les traces d'automation
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined
      });
      
      // Simuler un vrai navigateur avec plugins réalistes
      Object.defineProperty(navigator, 'plugins', {
        get: () => ({
          length: 5,
          0: { name: 'Chrome PDF Plugin', description: 'Portable Document Format', filename: 'internal-pdf-viewer' },
          1: { name: 'Chrome PDF Viewer', description: '', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
          2: { name: 'Native Client', description: '', filename: 'internal-nacl-plugin' },
          3: { name: 'WebKit built-in PDF', description: '', filename: 'WebKit built-in PDF' },
          4: { name: 'Microsoft Edge PDF Plugin', description: 'Portable Document Format', filename: 'edge-pdf-viewer' }
        })
      });
      
      // Simuler languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en']
      });
      
      // Masquer l'automation
      Object.defineProperty(navigator, 'automation', {
        get: () => undefined
      });
      
      // Ajouter chrome objet complet
      (window as any).chrome = {
        runtime: {
          onConnect: undefined,
          onMessage: undefined
        },
        loadTimes: function() {
          return {
            requestTime: Date.now() / 1000 - Math.random(),
            startLoadTime: Date.now() / 1000 - Math.random(),
            commitLoadTime: Date.now() / 1000 - Math.random(),
            finishDocumentLoadTime: Date.now() / 1000 - Math.random(),
            finishLoadTime: Date.now() / 1000 - Math.random(),
            firstPaintTime: Date.now() / 1000 - Math.random(),
            firstPaintAfterLoadTime: 0,
            navigationType: 'Other',
            wasFetchedViaSpdy: false,
            wasNpnNegotiated: false,
            npnNegotiatedProtocol: 'unknown',
            wasAlternateProtocolAvailable: false,
            connectionInfo: 'unknown'
          };
        },
        csi: function() {
          return {
            pageT: Date.now(),
            tran: 15
          };
        }
      };
      
      // Simuler des propriétés de connexion réseau
      Object.defineProperty(navigator, 'connection', {
        get: () => ({
          effectiveType: '4g',
          downlink: 2.5,
          rtt: 100
        })
      });
      
      // Simuler deviceMemory
      Object.defineProperty(navigator, 'deviceMemory', {
        get: () => 8
      });
      
      // Simuler hardwareConcurrency
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        get: () => 4
      });
      
      // Masquer les permissions d'automation
      const originalQuery = window.navigator.permissions?.query;
      if (originalQuery) {
        window.navigator.permissions.query = (parameters: any) => (
          parameters.name === 'notifications' ?
            Promise.resolve({ state: (window as any).Notification?.permission || 'default' }) :
            originalQuery(parameters)
        );
      }
      
      // Simuler les propriétés iframe
      if (window.parent === window) {
        Object.defineProperty(window, 'frameElement', {
          get: () => null
        });
      }
      
      // Ajouter des événements pour simuler l'activité utilisateur
      ['mousedown', 'mouseup', 'click', 'keydown', 'keyup'].forEach(eventType => {
        document.addEventListener(eventType, () => {}, true);
      });
      
      // Masquer Playwright/Puppeteer
      delete (window as any).__playwright;
      delete (window as any).__puppeteer;
      delete (window as any).playwright;
      delete (window as any).puppeteer;
      
      // Simuler les propriétés screen réalistes
      Object.defineProperty(screen, 'availWidth', { get: () => 1366 });
      Object.defineProperty(screen, 'availHeight', { get: () => 728 });
      Object.defineProperty(screen, 'width', { get: () => 1366 });
      Object.defineProperty(screen, 'height', { get: () => 768 });
    });
  }

  protected async navigateWithRetry(
    page: Page, 
    url: string, 
    maxRetries: number = 3
  ): Promise<void> {
    // Utiliser les cookies de session LinkedIn si disponibles
    const sessionCookies = process.env.LINKEDIN_SESSION_COOKIES;
    
    if (sessionCookies) {
      this.logger.info('🔑 Utilisation des cookies de session LinkedIn');
      
      // Parser les cookies depuis la variable d'environnement
      const cookies = sessionCookies.split(';').map(cookie => {
        const [name, value] = cookie.trim().split('=');
        return {
          name: name.trim(),
          value: value ? value.trim() : '',
          domain: '.linkedin.com',
          path: '/',
          httpOnly: name === 'li_at', // li_at est généralement httpOnly
          secure: true,
          sameSite: 'None' as const
        };
      }).filter(cookie => cookie.name && cookie.value);

      if (cookies.length > 0) {
        await this.context!.addCookies(cookies);
        this.logger.info(`✅ ${cookies.length} cookies de session ajoutés`);
      }
    } else {
      this.logger.info('ℹ️ Aucun cookie de session - tentative d\'accès public');
      
      // Ajouter des cookies basiques pour simuler une visite
      await this.context!.addCookies([
        {
          name: 'li_gc',
          value: 'MTswOzE3NTU4NjYwMDA7MjswMTtBSjEyM1o0VzJRd2VydHlVaW9wUkFzRGZHaEpLbE1uQnZDeHp4PQ%3D%3D',
          domain: '.linkedin.com',
          path: '/'
        },
        {
          name: 'bcookie',
          value: 'v=2&uuid-12345678-1234-1234-1234-123456789012',
          domain: '.linkedin.com',
          path: '/'
        }
      ]);
    }

    for (let i = 0; i < maxRetries; i++) {
      try {
        this.logger.info(`Tentative ${i + 1} de navigation vers: ${url}`);
        
        // Navigation avec headers additionnels
        await page.setExtraHTTPHeaders({
          'Referer': 'https://www.google.com/',
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        });

        await page.goto(url, {
          waitUntil: 'domcontentloaded',
          timeout: parseInt(process.env.BROWSER_TIMEOUT || '45000')
        });
        
        // Attendre que le contenu se charge
        await page.waitForTimeout(2000);
        
        // Vérifier si on est sur une page de connexion
        const currentUrl = page.url();
        const title = await page.title();
        
        if (currentUrl.includes('/login') || currentUrl.includes('/uas/login') || title.toLowerCase().includes('sign in')) {
          this.logger.warn(`Redirection vers page de connexion détectée: ${currentUrl}`);
          
          if (i < maxRetries - 1) {
            // Attendre plus longtemps avant la prochaine tentative
            await this.delay(5000 * (i + 1));
            continue;
          } else {
            throw new Error('LinkedIn redirige vers la page de connexion - profil non accessible publiquement');
          }
        }
        
        // Vérifier que le profil s'est bien chargé
        await page.waitForSelector('h1', { timeout: 10000 });
        
        this.logger.info(`✅ Navigation réussie vers: ${currentUrl}`);
        return;
        
      } catch (error) {
        this.logger.warn(`Tentative ${i + 1} échouée: ${error.message}`);
        if (i === maxRetries - 1) throw error;
        await this.delay(3000 * (i + 1)); // Backoff exponentiel plus long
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
    try {
      // Simuler des mouvements de souris plus réalistes
      const moves = 3 + Math.floor(Math.random() * 5);
      
      for (let i = 0; i < moves; i++) {
        const x = 200 + Math.random() * 800; // Zone centrale
        const y = 100 + Math.random() * 500;
        
        await page.mouse.move(x, y, { steps: 5 + Math.floor(Math.random() * 10) });
        await this.randomDelay(200, 800);
      }
      
      // Simuler le scroll de souris
      await page.mouse.wheel(0, 100 + Math.random() * 200);
      await this.randomDelay(500, 1500);
      
      // Parfois simuler un hover sur un élément
      if (Math.random() > 0.6) {
        try {
          await page.hover('h1', { timeout: 2000 });
          await this.randomDelay(300, 800);
        } catch (error) {
          // Ignorer si l'élément n'existe pas
        }
      }
      
      // Simuler des keypresses occasionnels (sans effet)
      if (Math.random() > 0.8) {
        await page.keyboard.press('Tab');
        await this.randomDelay(200, 500);
      }
      
    } catch (error) {
      this.logger.warn('Erreur lors de la simulation d\'interactions:', error.message);
    }
  }

  protected parseDateRange(dateText: string): { start: any; end: any } {
    const months: Record<string, number> = {
      'janvier': 1, 'février': 2, 'mars': 3, 'avril': 4,
      'mai': 5, 'juin': 6, 'juillet': 7, 'août': 8,
      'septembre': 9, 'octobre': 10, 'novembre': 11, 'décembre': 12,
      'january': 1, 'february': 2, 'march': 3, 'april': 4,
      'may': 5, 'june': 6, 'july': 7, 'august': 8,
      'september': 9, 'october': 10, 'november': 11, 'december': 12
    };

    // Pattern pour dates comme "janv. 2020 - Present" ou "2018 - 2022"
    const dateMatch = dateText.match(/(\w+\.?\s+\d{4}|\d{4})\s*[-–]\s*(\w+\.?\s+\d{4}|\d{4}|Present|Aujourd'hui|Actuellement)/i);
    
    if (dateMatch) {
      const [, startStr, endStr] = dateMatch;
      
      const parseDate = (str: string) => {
        if (str === 'Present' || str === "Aujourd'hui" || str === "Actuellement") {
          return { year: 0, month: 0, day: 0 };
        }
        
        // Format "janv. 2020" ou "January 2020"
        const monthYearMatch = str.match(/(\w+)\.?\s+(\d{4})/);
        if (monthYearMatch) {
          const [, monthStr, yearStr] = monthYearMatch;
          const month = months[monthStr.toLowerCase()] || 0;
          return { year: parseInt(yearStr), month, day: 0 };
        }
        
        // Format "2020"
        const yearMatch = str.match(/^(\d{4})$/);
        if (yearMatch) {
          return { year: parseInt(yearMatch[1]), month: 0, day: 0 };
        }
        
        return { year: 0, month: 0, day: 0 };
      };
      
      return {
        start: parseDate(startStr),
        end: parseDate(endStr)
      };
    }
    
    return {
      start: { year: 0, month: 0, day: 0 },
      end: { year: 0, month: 0, day: 0 }
    };
  }

  async cleanup(): Promise<void> {
    if (this.context) await this.context.close();
    if (this.browser) await this.browser.close();
  }

  abstract extract(url: string): Promise<any>;
}