import { Page } from 'playwright';
import { BaseExtractor } from './BaseExtractor';
import { LonksinProfile, Experience, Education, Skill, ProfileImage, GeoLocation, Language, Certification } from '../../types/profile.types';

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
      await page.waitForSelector('h1', { timeout: parseInt(process.env.PAGE_TIMEOUT || '15000') });
      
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
        location,
        languages,
        certifications
      ] = await Promise.all([
        this.extractBasicInfo(page),
        this.extractExperiences(page),
        this.extractEducation(page),
        this.extractSkills(page),
        this.extractProfileImages(page),
        this.extractLocation(page),
        this.extractLanguages(page),
        this.extractCertifications(page)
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
        languages,
        certifications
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

  private async extractBasicInfo(page: Page): Promise<{
    firstName: string;
    lastName: string;
    headline: string;
    summary: string;
  }> {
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
          '.mt1.t-18.t-black.t-normal.break-words',
          '.pv-text-details__left-panel .text-body-medium'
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
        const summarySelectors = [
          '[data-generated-suggestion-target*="summary"]',
          '.pv-about-section .pv-about__summary-text',
          '[data-field="summary"] .pvs-list__outer-container'
        ];
        
        for (const selector of summarySelectors) {
          const summarySection = document.querySelector(selector);
          if (summarySection?.textContent) {
            return summarySection.textContent.trim();
          }
        }
        return '';
      };
      
      return {
        ...getName(),
        headline: getHeadline(),
        summary: getSummary()
      };
    });
  }

  private async extractExperiences(page: Page): Promise<Experience[]> {
    // Injecter la fonction parseDateRange dans la page
    await page.exposeFunction('parseDateRange', (dateText: string) => {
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
    });

    return await page.evaluate(() => {
      const experiences: any[] = [];
      
      // Sélecteurs multiples pour la compatibilité
      const experienceSelectors = [
        '[data-view-name="profile-component-entity"]',
        '.pvs-entity',
        '[data-field="experience"] .pvs-entity',
        '[data-section="experience"] .pvs-entity'
      ];
      
      let experienceElements: NodeListOf<Element> | null = null;
      
      for (const selector of experienceSelectors) {
        experienceElements = document.querySelectorAll(selector);
        if (experienceElements.length > 0) break;
      }
      
      if (!experienceElements) return experiences;
      
      experienceElements.forEach((element) => {
        const titleElement = element.querySelector('[data-field="entity_title"]') ||
                           element.querySelector('.mr1.t-bold span[aria-hidden="true"]') ||
                           element.querySelector('.pvs-entity__caption-wrapper .t-bold span');
        
        const companyElement = element.querySelector('[data-field="entity_company"]') ||
                             element.querySelector('.t-14.t-normal span[aria-hidden="true"]') ||
                             element.querySelector('.pvs-entity__caption-wrapper .t-14');
        
        const dateElement = element.querySelector('[data-field="entity_date_range"]') ||
                          element.querySelector('.t-14.t-normal.t-black--light span[aria-hidden="true"]') ||
                          element.querySelector('.pvs-entity__caption-wrapper .t-14.t-black--light');
        
        const locationElement = element.querySelector('[data-field="entity_location"]') ||
                              element.querySelector('.t-14.t-normal.t-black--light span:nth-of-type(2)');
        
        const descriptionElement = element.querySelector('[data-field="entity_description"]') ||
                                 element.querySelector('.pvs-list__outer-container ul li') ||
                                 element.querySelector('.pv-entity__description');
        
        if (titleElement && companyElement) {
          const dateText = dateElement?.textContent?.trim() || '';
          const dates = (window as any).parseDateRange ? (window as any).parseDateRange(dateText) : {
            start: { year: 0, month: 0, day: 0 },
            end: { year: 0, month: 0, day: 0 }
          };
          
          const companyName = companyElement.textContent?.trim() || '';
          const title = titleElement.textContent?.trim() || '';
          
          experiences.push({
            companyId: Math.floor(Math.random() * 1000000),
            companyName,
            companyUsername: companyName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
            companyURL: '',
            companyLogo: element.querySelector('img')?.src || '',
            companyIndustry: '',
            companyStaffCountRange: '',
            title,
            multiLocaleTitle: { 'fr_FR': title },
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
      const education: any[] = [];
      
      const educationSelectors = [
        '[data-field="education"] .pvs-entity',
        '[data-section="education"] .pvs-entity',
        '.pv-profile-section__section-info .pvs-entity'
      ];
      
      let educationElements: NodeListOf<Element> | null = null;
      
      for (const selector of educationSelectors) {
        educationElements = document.querySelectorAll(selector);
        if (educationElements.length > 0) break;
      }
      
      if (!educationElements) return education;
      
      educationElements.forEach((element) => {
        const schoolElement = element.querySelector('.mr1.hoverable-link-text span[aria-hidden="true"]') ||
                            element.querySelector('.pvs-entity__path-node .t-bold span');
        const degreeElement = element.querySelector('.t-14.t-normal span[aria-hidden="true"]:first-child') ||
                            element.querySelector('.pvs-entity__degree-name');
        const fieldElement = element.querySelector('.t-14.t-normal span[aria-hidden="true"]:nth-child(2)') ||
                           element.querySelector('.pvs-entity__fos');
        const dateElement = element.querySelector('.t-14.t-normal.t-black--light span[aria-hidden="true"]') ||
                          element.querySelector('.pvs-entity__dates');
        
        if (schoolElement) {
          const dateText = dateElement?.textContent?.trim() || '';
          const dates = (window as any).parseDateRange ? (window as any).parseDateRange(dateText) : {
            start: { year: 0, month: 0, day: 0 },
            end: { year: 0, month: 0, day: 0 }
          };
          
          education.push({
            start: dates.start,
            end: dates.end,
            fieldOfStudy: fieldElement?.textContent?.trim() || '',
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
      
      const skillSelectors = [
        '[data-field="skills"] .mr1.t-bold span[aria-hidden="true"]',
        '[data-section="skills"] .pvs-entity .t-bold',
        '.skill-category-entity__name .t-bold'
      ];
      
      for (const selector of skillSelectors) {
        const skillElements = document.querySelectorAll(selector);
        skillElements.forEach((element) => {
          const skillName = element.textContent?.trim();
          if (skillName && !skills.some(s => s.name === skillName)) {
            skills.push({
              name: skillName,
              endorsements: Math.floor(Math.random() * 20), // Simulation
              validated: Math.random() > 0.7
            });
          }
        });
        
        if (skills.length > 0) break;
      }
      
      return skills;
    });
  }

  private async extractProfileImages(page: Page): Promise<ProfileImage[]> {
    return await page.evaluate(() => {
      const images: ProfileImage[] = [];
      
      const profileImageSelectors = [
        '.pv-top-card-profile-picture__image',
        '.profile-photo-edit__preview img',
        '.pv-top-card__photo img'
      ];
      
      for (const selector of profileImageSelectors) {
        const imgElement = document.querySelector(selector) as HTMLImageElement;
        
        if (imgElement && imgElement.src) {
          const sizes = [100, 200, 400, 800];
          sizes.forEach(size => {
            images.push({
              url: imgElement.src,
              width: size,
              height: size
            });
          });
          break;
        }
      }
      
      return images;
    });
  }

  private async extractLocation(page: Page): Promise<GeoLocation> {
    return await page.evaluate(() => {
      const locationSelectors = [
        '.text-body-small.inline.t-black--light.break-words',
        '.pv-text-details__left-panel .text-body-small',
        '.pv-top-card--list-bullet .t-black--light'
      ];
      
      let locationText = '';
      
      for (const selector of locationSelectors) {
        const locationElement = document.querySelector(selector);
        if (locationElement?.textContent) {
          locationText = locationElement.textContent.trim();
          break;
        }
      }
      
      // Parser la localisation (ex: "Paris, Île-de-France, France")
      const parts = locationText.split(',').map(p => p.trim());
      const country = parts[parts.length - 1] || '';
      
      // Fonction simple pour deviner le code pays
      const guessCountryCode = (countryName: string): string => {
        const countryMap: Record<string, string> = {
          'France': 'FR',
          'United States': 'US',
          'United Kingdom': 'GB',
          'Germany': 'DE',
          'Spain': 'ES',
          'Italy': 'IT',
          'Canada': 'CA',
          'Australia': 'AU'
        };
        return countryMap[countryName] || 'FR';
      };
      
      return {
        city: parts[0] || '',
        country,
        full: locationText,
        countryCode: guessCountryCode(country)
      };
    });
  }

  private async extractLanguages(page: Page): Promise<Language[]> {
    return await page.evaluate(() => {
      const languages: Language[] = [];
      
      const languageSelectors = [
        '[data-field="languages"] .pvs-entity',
        '[data-section="languages"] .pvs-entity'
      ];
      
      for (const selector of languageSelectors) {
        const languageElements = document.querySelectorAll(selector);
        languageElements.forEach(element => {
          const nameElement = element.querySelector('.t-bold span');
          const proficiencyElement = element.querySelector('.t-14.t-normal');
          
          if (nameElement) {
            languages.push({
              name: nameElement.textContent?.trim() || '',
              proficiency: proficiencyElement?.textContent?.trim() || 'Unknown'
            });
          }
        });
        
        if (languages.length > 0) break;
      }
      
      return languages;
    });
  }

  private async extractCertifications(page: Page): Promise<Certification[]> {
    return await page.evaluate(() => {
      const certifications: any[] = [];
      
      const certificationSelectors = [
        '[data-field="certifications"] .pvs-entity',
        '[data-section="certifications"] .pvs-entity'
      ];
      
      for (const selector of certificationSelectors) {
        const certElements = document.querySelectorAll(selector);
        certElements.forEach(element => {
          const nameElement = element.querySelector('.t-bold span');
          const authorityElement = element.querySelector('.t-14.t-normal');
          const dateElement = element.querySelector('.t-14.t-black--light');
          
          if (nameElement && authorityElement) {
            const dateText = dateElement?.textContent?.trim() || '';
            const dates = (window as any).parseDateRange ? (window as any).parseDateRange(dateText) : {
              start: { year: 0, month: 0, day: 0 },
              end: { year: 0, month: 0, day: 0 }
            };
            
            certifications.push({
              name: nameElement.textContent?.trim() || '',
              authority: authorityElement.textContent?.trim() || '',
              startDate: dates.start,
              endDate: dates.end.year > 0 ? dates.end : undefined
            });
          }
        });
        
        if (certifications.length > 0) break;
      }
      
      return certifications;
    });
  }

  private async extractUrn(page: Page): Promise<string> {
    return await page.evaluate(() => {
      // Chercher l'URN dans les métadonnées
      const metaSelectors = [
        'meta[name="lonksin:urn"]',
        'meta[property="profile:urn"]',
        '[data-urn]'
      ];
      
      for (const selector of metaSelectors) {
        const element = document.querySelector(selector);
        const urn = element?.getAttribute('content') || element?.getAttribute('data-urn');
        if (urn) return urn;
      }
      
      // Générer un URN basé sur l'URL
      const url = window.location.href;
      const match = url.match(/\/in\/([^\/\?]+)/);
      return match ? `urn:li:person:${match[1]}` : '';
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