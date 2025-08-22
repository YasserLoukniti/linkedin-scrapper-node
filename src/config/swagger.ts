import swaggerJSDoc from 'swagger-jsdoc';
import { SwaggerDefinition } from 'swagger-jsdoc';

const swaggerDefinition: SwaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'Lonksin Profile Importer API',
    version: '1.0.0',
    description: `
      API complète pour l'import de profils professionnels Lonksin avec consentement RGPD.
      
      ## 🔒 Conformité RGPD
      Cette API respecte scrupuleusement le RGPD avec :
      - Consentement explicite obligatoire
      - Droit à la portabilité des données (Article 20)
      - Suppression automatique après 90 jours
      - Rate limiting strict (1 extraction/jour/IP)
      
      ## 🚀 Utilisation
      1. L'utilisateur doit donner son consentement explicite
      2. Seules les données publiques sont collectées
      3. Les données appartiennent à l'utilisateur qui fait la demande
      
      ## 📊 Rate Limits
      - Global: 100 requêtes / 15 minutes
      - Extraction: 1 profil / jour / IP
      - Recherche: 30 requêtes / minute
    `,
    contact: {
      name: 'DPO - Délégué à la Protection des Données',
      email: 'dpo@lonksin-importer.com',
      url: '/api/v1/consent/info/gdpr'
    },
    license: {
      name: 'MIT',
      url: 'https://opensource.org/licenses/MIT'
    }
  },
  servers: [
    {
      url: process.env.API_BASE_URL || 'http://localhost:3100/api/v1',
      description: 'Serveur de développement'
    },
    {
      url: 'https://api.lonksin-importer.com/api/v1',
      description: 'Serveur de production'
    }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      }
    },
    schemas: {
      // Types de base
      DateInfo: {
        type: 'object',
        properties: {
          year: { type: 'integer', example: 2023 },
          month: { type: 'integer', minimum: 1, maximum: 12, example: 6 },
          day: { type: 'integer', minimum: 1, maximum: 31, example: 15 }
        },
        required: ['year', 'month', 'day']
      },
      
      GeoLocation: {
        type: 'object',
        properties: {
          country: { type: 'string', example: 'France' },
          city: { type: 'string', example: 'Paris' },
          full: { type: 'string', example: 'Paris, Île-de-France, France' },
          countryCode: { type: 'string', example: 'FR' }
        }
      },

      Experience: {
        type: 'object',
        properties: {
          companyId: { type: 'integer', example: 123456 },
          companyName: { type: 'string', example: 'TechCorp' },
          title: { type: 'string', example: 'Développeur Senior' },
          location: { type: 'string', example: 'Paris, France' },
          description: { type: 'string', example: 'Développement d\'applications web...' },
          employmentType: { type: 'string', example: 'Permanent' },
          start: { $ref: '#/components/schemas/DateInfo' },
          end: { $ref: '#/components/schemas/DateInfo' }
        }
      },

      LonksinProfile: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 987654321 },
          username: { type: 'string', example: 'john-doe' },
          firstName: { type: 'string', example: 'John' },
          lastName: { type: 'string', example: 'Doe' },
          headline: { type: 'string', example: 'Développeur Full Stack' },
          summary: { type: 'string', example: 'Passionné par les technologies web...' },
          profilePicture: { type: 'string', format: 'uri', example: 'https://example.com/photo.jpg' },
          geo: { $ref: '#/components/schemas/GeoLocation' },
          experiences: {
            type: 'array',
            items: { $ref: '#/components/schemas/Experience' }
          },
          extractedAt: { type: 'string', format: 'date-time' }
        }
      },

      // Requêtes
      ProfileExtractionRequest: {
        type: 'object',
        required: ['url', 'consent', 'purpose'],
        properties: {
          url: {
            type: 'string',
            format: 'uri',
            pattern: '^https://(www\\.)?lonksin\\.com/in/[\\w-]+/?$',
            example: 'https://lonksin.com/in/john-doe',
            description: 'URL du profil Lonksin à extraire'
          },
          consent: {
            type: 'boolean',
            example: true,
            description: 'Consentement explicite requis (doit être true)'
          },
          purpose: {
            type: 'string',
            enum: ['job_application', 'profile_import', 'data_portability'],
            example: 'job_application',
            description: 'Motif d\'utilisation des données'
          },
          priority: {
            type: 'string',
            enum: ['normal', 'high'],
            example: 'normal',
            description: 'Priorité du job (optionnel)'
          }
        }
      },

      // Réponses
      JobResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          jobId: { type: 'string', example: 'job_abc123' },
          message: { type: 'string', example: 'Extraction en cours' },
          estimatedTime: { type: 'integer', example: 30 },
          checkStatusUrl: { type: 'string', example: '/api/v1/jobs/job_abc123' }
        }
      },

      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: { type: 'string', example: 'VALIDATION_ERROR' },
          message: { type: 'string', example: 'Données d\'entrée invalides' },
          details: { type: 'array', items: { type: 'object' } }
        }
      }
    }
  },
  tags: [
    {
      name: 'Health',
      description: 'Santé et statut du service'
    },
    {
      name: 'Profiles',
      description: 'Extraction et gestion des profils professionnels'
    },
    {
      name: 'Jobs',
      description: 'Suivi des tâches d\'extraction'
    },
    {
      name: 'Consent',
      description: 'Gestion du consentement RGPD'
    },
    {
      name: 'GDPR',
      description: 'Conformité RGPD et droits des utilisateurs'
    }
  ]
};

const options = {
  definition: swaggerDefinition,
  apis: [
    './src/api/routes/*.ts',
    './src/api/controllers/*.ts',
    './src/api/server.ts'
  ]
};

export const swaggerSpec = swaggerJSDoc(options);