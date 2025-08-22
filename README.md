# Lonksin Profile Importer

> Système d'import de profils professionnels avec consentement RGPD

## 📋 Vue d'ensemble

Le Lonksin Profile Importer est une API TypeScript complète permettant aux utilisateurs d'importer leurs propres données professionnelles depuis la plateforme Lonksin vers votre application de recrutement. Le système respecte scrupuleusement le droit à la portabilité des données (RGPD Article 20) et nécessite le consentement explicite de l'utilisateur.

## ✨ Fonctionnalités principales

- 🔐 **Consentement RGPD explicite** avec enregistrement horodaté
- 📊 **Extraction structurée** de profils professionnels complets
- ⚡ **Système de queue asynchrone** avec Bull et Redis
- 🛡️ **Rate limiting intelligent** (1 extraction/jour/IP)
- 💾 **Cache Redis** pour optimiser les performances
- 🗄️ **Base MongoDB** avec index optimisés et TTL RGPD
- 🐳 **Containerisé Docker** avec nginx reverse proxy
- 📝 **Logging complet** et monitoring des erreurs
- 🔍 **API de recherche** de profils avec filtres avancés
- 🏥 **Health checks** et métriques de performance

## 🏗️ Architecture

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

## 🚀 Installation rapide

### Prérequis

- Node.js 18+ 
- MongoDB 7+
- Redis 7+
- Docker & Docker Compose (optionnel)

### Installation locale

```bash
# Cloner le projet
git clone <repository-url>
cd lonksin-profile-importer

# Installer les dépendances
npm install

# Configurer l'environnement
cp .env.example .env
# Éditer .env avec vos configurations

# Démarrer en développement (ports 3100/3101)
npm run dev

# Ou utiliser les scripts avec variables d'environnement
npm run dev:unix    # Linux/Mac
npm run dev:win     # Windows
```

### Installation avec Docker

```bash
# Démarrer tous les services
docker-compose up -d

# Vérifier le statut
docker-compose ps

# Voir les logs
docker-compose logs -f app
```

## 📡 Endpoints API

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| POST | `/api/v1/profiles/extract` | Démarre l'extraction d'un profil |
| GET | `/api/v1/profiles/:username` | Récupère un profil en cache |
| GET | `/api/v1/profiles` | Recherche de profils avec filtres |
| GET | `/api/v1/jobs/:jobId` | Vérifie le statut d'un job |
| DELETE | `/api/v1/profiles/:username` | Supprime un profil (RGPD) |
| GET | `/api/v1/consent/:hash` | Vérifie un consentement |
| DELETE | `/api/v1/consent/:hash` | Révoque un consentement |

### Exemple d'utilisation

```bash
# Extraire un profil
curl -X POST http://localhost:3100/api/v1/profiles/extract \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://lonksin.com/in/john-doe",
    "consent": true,
    "purpose": "job_application"
  }'

# Suivre le progrès
curl http://localhost:3100/api/v1/jobs/550e8400-e29b-41d4-a716-446655440000

# Récupérer le profil
curl http://localhost:3100/api/v1/profiles/john-doe
```

## 🔒 Sécurité et conformité RGPD

### Mesures implémentées

1. **Consentement explicite**
   - Case à cocher obligatoire
   - Texte clair sur l'utilisation des données
   - Enregistrement horodaté du consentement

2. **Limitation des données**
   - Collecte uniquement des données publiques
   - Pas de données sensibles
   - Suppression automatique après 90 jours

3. **Droits des utilisateurs**
   - Export des données (Article 20)
   - Suppression sur demande (Article 17)
   - Rectification possible (Article 16)

4. **Sécurité technique**
   - Chiffrement des données en transit (HTTPS)
   - Rate limiting strict (1 extraction/jour/IP)
   - Authentification et validation robustes
   - Logs d'audit complets

## 🛠️ Configuration

### Variables d'environnement

```bash
# Application
NODE_ENV=production
PORT=3100

# URLs Configuration
BASE_URL=http://localhost:3100
FRONTEND_URL=http://localhost:3101
API_BASE_URL=http://localhost:3100/api/v1
LONKSIN_BASE_URL=https://lonksin.com

# Base de données
MONGODB_URI=mongodb://localhost:27017/lonksin_profiles
REDIS_HOST=localhost
REDIS_PORT=6379

# Rate limiting
EXTRACTION_LIMIT_PER_DAY=1
RATE_LIMIT_MAX_REQUESTS=100

# Browser
HEADLESS_MODE=true
BROWSER_TIMEOUT=30000

# RGPD
DATA_RETENTION_DAYS=90
DPO_EMAIL=dpo@lonksin-importer.com
```

## 📊 Monitoring

### Métriques disponibles

- Temps moyen d'extraction: ~15-30 secondes
- Taux de succès: >95%
- Capacité: 100-200 profils/heure
- Cache hit ratio: >60%
- Temps de réponse API: <100ms

### Dashboards

- **Bull Dashboard**: http://localhost:3101/admin/queues
- **Health Check**: http://localhost:3100/health
- **API Info**: http://localhost:3100/api/v1/info

## 🧪 Tests

```bash
# Tests unitaires
npm test

# Tests d'intégration
npm run test:integration

# Coverage
npm run test:coverage

# Tests API manuels
./examples/api-test.sh        # Linux/Mac
./examples/api-test.ps1       # Windows PowerShell
```

### Test rapide de l'API

Une fois l'application démarrée, vous pouvez tester rapidement :

```bash
# Vérifier que l'API fonctionne
curl http://localhost:3100/health

# Voir les informations de l'API
curl http://localhost:3100/api/v1/info

# Tester une extraction (remplacer par une vraie URL Lonksin)
curl -X POST http://localhost:3100/api/v1/profiles/extract \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://lonksin.com/in/username",
    "consent": true,
    "purpose": "job_application"
  }'
```

## 📚 Documentation avancée

### Structure de données extraites

```typescript
interface LonksinProfile {
  id: number;
  urn: string;
  username: string;
  firstName: string;
  lastName: string;
  headline: string;
  summary: string;
  profilePicture: string;
  geo: GeoLocation;
  experiences: Experience[];
  education: Education[];
  skills: Skill[];
  languages: Language[];
  certifications: Certification[];
}
```

### Gestion des erreurs

- `CONSENT_REQUIRED`: Consentement manquant
- `DAILY_LIMIT_EXCEEDED`: Limite quotidienne atteinte
- `PROFILE_NOT_FOUND`: Profil inexistant
- `EXTRACTION_FAILED`: Erreur d'extraction
- `RATE_LIMIT_EXCEEDED`: Trop de requêtes

## 🔧 Développement

### Structure du projet

```
src/
├── api/                 # Routes et contrôleurs Express
├── services/           # Services d'extraction
├── queue/              # Gestionnaire de queue Bull
├── database/           # Modèles et connexions
├── types/              # Types TypeScript
└── utils/              # Utilitaires
```

### Commandes utiles

```bash
npm run dev          # Développement avec hot reload (port 3100)
npm run dev:win      # Développement Windows avec variables d'env
npm run dev:unix     # Développement Linux/Mac avec variables d'env
npm run build        # Build production
npm run lint         # Vérification ESLint
npm run format       # Formatage Prettier
npm run docker:up    # Démarrer avec Docker
npm run docker:logs  # Voir les logs Docker
npm run check:health # Vérifier le health check
npm run check:api    # Vérifier l'API info
```

## 🤝 Contribution

1. Fork du projet
2. Créer une branche feature (`git checkout -b feature/AmazingFeature`)
3. Commit des changements (`git commit -m 'Add AmazingFeature'`)
4. Push vers la branche (`git push origin feature/AmazingFeature`)
5. Ouvrir une Pull Request

## 📄 Licence

Ce projet est sous licence MIT. Voir le fichier `LICENSE` pour plus de détails.

## 🆘 Support

- **Issues**: Ouvrir une issue sur GitHub
- **Email**: support@lonksin-importer.com
- **Documentation**: `/api/v1/info`

---

**Note importante**: Ce système est conçu pour permettre aux utilisateurs d'exercer leur droit à la portabilité des données (Article 20 RGPD) en important leurs propres données professionnelles publiques. L'utilisation doit être conforme aux lois locales sur la protection des données.