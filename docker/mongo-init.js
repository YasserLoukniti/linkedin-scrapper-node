// MongoDB initialization script for Lonksin Profile Importer

// Créer la base de données
db = db.getSiblingDB('lonksin_profiles');

// Créer un utilisateur pour l'application
db.createUser({
  user: 'lonksin_app',
  pwd: 'secure_app_password',
  roles: [
    {
      role: 'readWrite',
      db: 'lonksin_profiles'
    }
  ]
});

// Créer les collections avec validation schema
db.createCollection('profiles', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['username', 'firstName', 'lastName', 'urn', 'consentHash'],
      properties: {
        username: {
          bsonType: 'string',
          pattern: '^[a-zA-Z0-9_-]+$',
          minLength: 1,
          maxLength: 50
        },
        firstName: {
          bsonType: 'string',
          minLength: 1,
          maxLength: 100
        },
        lastName: {
          bsonType: 'string',
          minLength: 1,
          maxLength: 100
        },
        urn: {
          bsonType: 'string',
          minLength: 1
        },
        consentHash: {
          bsonType: 'string',
          pattern: '^[a-f0-9]{64}$'
        }
      }
    }
  }
});

db.createCollection('consents', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['consentId', 'profileUrl', 'ipAddress', 'purpose', 'timestamp'],
      properties: {
        consentId: {
          bsonType: 'string',
          pattern: '^[a-f0-9]{64}$'
        },
        profileUrl: {
          bsonType: 'string',
          pattern: '^https://(www\\.)?lonksin\\.com/in/[\\w-]+/?$'
        },
        ipAddress: {
          bsonType: 'string'
        },
        purpose: {
          bsonType: 'string',
          enum: ['job_application', 'profile_import', 'data_portability', 'company_research', 'competitor_analysis']
        },
        timestamp: {
          bsonType: 'date'
        },
        dataProcessingStatus: {
          bsonType: 'string',
          enum: ['pending', 'active', 'completed', 'revoked']
        }
      }
    }
  }
});

// Créer les index pour les performances
db.profiles.createIndex({ username: 1 }, { unique: true });
db.profiles.createIndex({ urn: 1 }, { unique: true });
db.profiles.createIndex({ consentHash: 1 });
db.profiles.createIndex({ extractedAt: -1 });
db.profiles.createIndex({ firstName: 'text', lastName: 'text', headline: 'text' });
db.profiles.createIndex({ 'experiences.companyName': 1 });
db.profiles.createIndex({ 'education.schoolName': 1 });

// TTL Index pour supprimer automatiquement après 90 jours (RGPD)
db.profiles.createIndex({ extractedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

db.consents.createIndex({ consentId: 1 }, { unique: true });
db.consents.createIndex({ profileUrl: 1, timestamp: -1 });
db.consents.createIndex({ ipAddress: 1, timestamp: -1 });
db.consents.createIndex({ dataProcessingStatus: 1 });

// TTL Index pour les consentements (7 ans selon CNIL)
db.consents.createIndex({ timestamp: 1 }, { expireAfterSeconds: 7 * 365 * 24 * 60 * 60 });

print('MongoDB initialized successfully for Lonksin Profile Importer');
print('Database: lonksin_profiles');
print('User: lonksin_app created');
print('Collections: profiles, consents created with validation');
print('Indexes: created for performance and RGPD compliance');