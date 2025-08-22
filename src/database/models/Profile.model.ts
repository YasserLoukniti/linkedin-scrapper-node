import { Schema, model, Document } from 'mongoose';
import { LonksinProfile } from '../../types/profile.types';

export interface ProfileDocument extends LonksinProfile, Document {
  _id: string;
  createdAt: Date;
  updatedAt: Date;
}

const DateInfoSchema = new Schema({
  year: { type: Number, default: 0 },
  month: { type: Number, default: 0 },
  day: { type: Number, default: 0 }
}, { _id: false });

const ProfileImageSchema = new Schema({
  url: { type: String, required: true },
  width: { type: Number, required: true },
  height: { type: Number, required: true }
}, { _id: false });

const GeoLocationSchema = new Schema({
  country: { type: String, default: '' },
  city: { type: String, default: '' },
  full: { type: String, default: '' },
  countryCode: { type: String, default: '' }
}, { _id: false });

const ExperienceSchema = new Schema({
  companyId: { type: Number, required: true },
  companyName: { type: String, required: true },
  companyUsername: { type: String, default: '' },
  companyURL: { type: String, default: '' },
  companyLogo: { type: String, default: '' },
  companyIndustry: { type: String, default: '' },
  companyStaffCountRange: { type: String, default: '' },
  title: { type: String, required: true },
  multiLocaleTitle: { type: Map, of: String, default: {} },
  location: { type: String, default: '' },
  description: { type: String, default: '' },
  employmentType: { type: String, default: 'Permanent' },
  start: { type: DateInfoSchema, required: true },
  end: { type: DateInfoSchema, required: true }
}, { _id: false });

const EducationSchema = new Schema({
  start: { type: DateInfoSchema, required: true },
  end: { type: DateInfoSchema, required: true },
  fieldOfStudy: { type: String, default: '' },
  degree: { type: String, default: '' },
  schoolName: { type: String, required: true },
  description: { type: String, default: '' },
  activities: { type: String, default: '' },
  url: { type: String, default: '' },
  schoolId: { type: String, default: '' },
  logo: { type: [ProfileImageSchema], default: null }
}, { _id: false });

const SkillSchema = new Schema({
  name: { type: String, required: true },
  endorsements: { type: Number, default: 0 },
  validated: { type: Boolean, default: false }
}, { _id: false });

const LanguageSchema = new Schema({
  name: { type: String, required: true },
  proficiency: { type: String, required: true }
}, { _id: false });

const CertificationSchema = new Schema({
  name: { type: String, required: true },
  authority: { type: String, required: true },
  startDate: { type: DateInfoSchema, required: true },
  endDate: { type: DateInfoSchema, default: null }
}, { _id: false });

const ProfileSchema = new Schema<ProfileDocument>({
  id: { 
    type: Number, 
    required: true,
    unique: true,
    index: true
  },
  urn: { 
    type: String, 
    required: true,
    unique: true,
    index: true
  },
  username: { 
    type: String, 
    required: true,
    unique: true,
    index: true,
    lowercase: true,
    trim: true
  },
  firstName: { 
    type: String, 
    required: true,
    trim: true
  },
  lastName: { 
    type: String, 
    required: true,
    trim: true
  },
  headline: { 
    type: String, 
    default: '',
    trim: true
  },
  summary: { 
    type: String, 
    default: '',
    trim: true
  },
  profilePicture: { 
    type: String, 
    default: '' 
  },
  profilePictures: [ProfileImageSchema],
  geo: { 
    type: GeoLocationSchema, 
    required: true 
  },
  experiences: [ExperienceSchema],
  education: [EducationSchema],
  skills: [SkillSchema],
  languages: [LanguageSchema],
  certifications: [CertificationSchema],
  extractedAt: { 
    type: Date, 
    default: Date.now,
    index: true
  },
  consentHash: { 
    type: String, 
    required: true,
    index: true
  }
}, {
  timestamps: true,
  collection: 'profiles'
});

// Index pour les recherches
ProfileSchema.index({ firstName: 'text', lastName: 'text', headline: 'text' });
ProfileSchema.index({ 'experiences.companyName': 1 });
ProfileSchema.index({ 'education.schoolName': 1 });
ProfileSchema.index({ extractedAt: -1 });

// TTL Index personnalisé pour supprimer automatiquement après 90 jours (RGPD)
ProfileSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60, name: 'rgpd_ttl_index' });

// Virtual pour le nom complet
ProfileSchema.virtual('fullName').get(function() {
  return `${this.firstName} ${this.lastName}`.trim();
});

// Méthode pour anonymiser les données sensibles
ProfileSchema.methods.anonymize = function() {
  this.firstName = 'Anonymized';
  this.lastName = 'User';
  this.profilePicture = '';
  this.profilePictures = [];
  this.summary = '[Données anonymisées conformément au RGPD]';
  return this.save();
};

export const ProfileModel = model<ProfileDocument>('Profile', ProfileSchema);