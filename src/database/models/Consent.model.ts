import { Schema, model, Document } from 'mongoose';
import { ConsentRecord } from '../../types/extraction.types';

export interface ConsentDocument extends ConsentRecord, Document {
  _id: string;
  createdAt: Date;
  updatedAt: Date;
}

const ConsentSchema = new Schema<ConsentDocument>({
  consentId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  profileUrl: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  ipAddress: {
    type: String,
    required: true,
    validate: {
      validator: function(ip: string) {
        // Validation améliorée IP v4/v6 incluant les formats compressés
        const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
        const ipv6Regex = /^([0-9a-fA-F]{0,4}:){1,7}[0-9a-fA-F]{0,4}$/;
        const ipv6LoopbackRegex = /^::1$/;
        const ipv4LoopbackRegex = /^127\.0\.0\.1$/;
        
        return ipv4Regex.test(ip) || ipv6Regex.test(ip) || ipv6LoopbackRegex.test(ip) || ipv4LoopbackRegex.test(ip) || ip === 'unknown';
      },
      message: 'Invalid IP address format'
    }
  },
  userAgent: {
    type: String,
    required: true,
    trim: true
  },
  purpose: {
    type: String,
    required: true,
    enum: ['job_application', 'profile_import', 'data_portability', 'company_research', 'competitor_analysis'],
    index: true
  },
  timestamp: {
    type: Date,
    required: true,
    default: Date.now,
    index: true
  },
  consentText: {
    type: String,
    required: true,
    default: 'L\'utilisateur confirme que ce profil lui appartient et autorise la collecte de ses données publiques'
  },
  gdprBasis: {
    type: String,
    required: true,
    default: 'Article 6(1)(a) - Consentement explicite'
  },
  dataCategories: [{
    type: String,
    enum: [
      'Données professionnelles',
      'Données de formation',
      'Compétences',
      'Données de localisation',
      'Photos de profil',
      'Langues',
      'Certifications'
    ]
  }],
  retentionPeriod: {
    type: String,
    required: true,
    default: '90 jours'
  },
  userRights: [{
    type: String,
    enum: [
      'Droit d\'accès (Article 15 RGPD)',
      'Droit de rectification (Article 16 RGPD)',
      'Droit à l\'effacement (Article 17 RGPD)',
      'Droit à la portabilité (Article 20 RGPD)',
      'Droit d\'opposition (Article 21 RGPD)'
    ]
  }],
  // Méta-données supplémentaires pour le suivi RGPD
  dataProcessingStatus: {
    type: String,
    enum: ['pending', 'active', 'completed', 'revoked'],
    default: 'active',
    index: true
  },
  revocationDate: {
    type: Date,
    default: null
  },
  lastDataAccess: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true,
  collection: 'consents'
});

// Index composé pour les recherches par IP et date
ConsentSchema.index({ ipAddress: 1, timestamp: -1 });
ConsentSchema.index({ profileUrl: 1, timestamp: -1 });

// TTL Index personnalisé pour supprimer automatiquement après 7 ans (recommandation CNIL)
ConsentSchema.index({ createdAt: 1 }, { expireAfterSeconds: 7 * 365 * 24 * 60 * 60, name: 'consent_ttl_index' });

// Méthode pour révoquer le consentement
ConsentSchema.methods.revoke = function() {
  this.dataProcessingStatus = 'revoked';
  this.revocationDate = new Date();
  return this.save();
};

// Méthode pour vérifier la validité du consentement
ConsentSchema.methods.isValid = function() {
  const now = new Date();
  const consentAge = now.getTime() - this.timestamp.getTime();
  const maxAge = 90 * 24 * 60 * 60 * 1000; // 90 jours en millisecondes
  
  return this.dataProcessingStatus === 'active' && consentAge < maxAge;
};

// Static method pour nettoyer les consentements expirés
ConsentSchema.statics.cleanupExpired = function() {
  const cutoffDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  return this.updateMany(
    { 
      timestamp: { $lt: cutoffDate },
      dataProcessingStatus: 'active'
    },
    { 
      dataProcessingStatus: 'completed',
      lastDataAccess: new Date()
    }
  );
};

export const ConsentModel = model<ConsentDocument>('Consent', ConsentSchema);