import { ProfileModel, ProfileDocument } from '../models/Profile.model';
import { LonksinProfile } from '../../types/profile.types';
import { Logger } from '../../utils/Logger';

export class ProfileRepository {
  private logger: Logger;

  constructor() {
    this.logger = new Logger('ProfileRepository');
  }

  async save(profile: LonksinProfile): Promise<ProfileDocument> {
    try {
      // Vérifier si le profil existe déjà
      const existingProfile = await ProfileModel.findOne({ username: profile.username });
      
      if (existingProfile) {
        // Mettre à jour le profil existant
        Object.assign(existingProfile, profile);
        existingProfile.extractedAt = new Date();
        const updatedProfile = await existingProfile.save();
        this.logger.info(`Profil mis à jour: ${profile.username}`);
        return updatedProfile;
      } else {
        // Créer un nouveau profil
        const newProfile = new ProfileModel(profile);
        const savedProfile = await newProfile.save();
        this.logger.info(`Nouveau profil créé: ${profile.username}`);
        return savedProfile;
      }
    } catch (error) {
      this.logger.error(`Erreur lors de la sauvegarde du profil ${profile.username}:`, error);
      throw error;
    }
  }

  async findByUsername(username: string): Promise<ProfileDocument | null> {
    try {
      const profile = await ProfileModel.findOne({ username: username.toLowerCase() });
      if (profile) {
        this.logger.info(`Profil trouvé: ${username}`);
      }
      return profile;
    } catch (error) {
      this.logger.error(`Erreur lors de la recherche du profil ${username}:`, error);
      throw error;
    }
  }

  async findById(profileId: string): Promise<ProfileDocument | null> {
    try {
      const profile = await ProfileModel.findById(profileId);
      return profile;
    } catch (error) {
      this.logger.error(`Erreur lors de la recherche du profil par ID ${profileId}:`, error);
      throw error;
    }
  }

  async findByUrn(urn: string): Promise<ProfileDocument | null> {
    try {
      const profile = await ProfileModel.findOne({ urn });
      return profile;
    } catch (error) {
      this.logger.error(`Erreur lors de la recherche du profil par URN ${urn}:`, error);
      throw error;
    }
  }

  async findByConsentHash(consentHash: string): Promise<ProfileDocument | null> {
    try {
      const profile = await ProfileModel.findOne({ consentHash });
      return profile;
    } catch (error) {
      this.logger.error(`Erreur lors de la recherche du profil par hash de consentement:`, error);
      throw error;
    }
  }

  async searchProfiles(query: {
    name?: string;
    company?: string;
    school?: string;
    skill?: string;
    location?: string;
    limit?: number;
    skip?: number;
  }): Promise<ProfileDocument[]> {
    try {
      const searchQuery: any = {};
      
      if (query.name) {
        searchQuery.$text = { $search: query.name };
      }
      
      if (query.company) {
        searchQuery['experiences.companyName'] = new RegExp(query.company, 'i');
      }
      
      if (query.school) {
        searchQuery['education.schoolName'] = new RegExp(query.school, 'i');
      }
      
      if (query.skill) {
        searchQuery['skills.name'] = new RegExp(query.skill, 'i');
      }
      
      if (query.location) {
        searchQuery.$or = [
          { 'geo.city': new RegExp(query.location, 'i') },
          { 'geo.country': new RegExp(query.location, 'i') }
        ];
      }

      const profiles = await ProfileModel
        .find(searchQuery)
        .limit(query.limit || 20)
        .skip(query.skip || 0)
        .sort({ extractedAt: -1 });

      this.logger.info(`Recherche effectuée, ${profiles.length} profils trouvés`);
      return profiles;
    } catch (error) {
      this.logger.error('Erreur lors de la recherche de profils:', error);
      throw error;
    }
  }

  async getRecentProfiles(limit: number = 10): Promise<ProfileDocument[]> {
    try {
      const profiles = await ProfileModel
        .find({})
        .sort({ extractedAt: -1 })
        .limit(limit);
      
      return profiles;
    } catch (error) {
      this.logger.error('Erreur lors de la récupération des profils récents:', error);
      throw error;
    }
  }

  async deleteProfile(username: string): Promise<boolean> {
    try {
      const result = await ProfileModel.deleteOne({ username: username.toLowerCase() });
      const deleted = result.deletedCount > 0;
      
      if (deleted) {
        this.logger.info(`Profil supprimé: ${username}`);
      } else {
        this.logger.warn(`Aucun profil trouvé pour suppression: ${username}`);
      }
      
      return deleted;
    } catch (error) {
      this.logger.error(`Erreur lors de la suppression du profil ${username}:`, error);
      throw error;
    }
  }

  async anonymizeProfile(username: string): Promise<boolean> {
    try {
      const profile = await ProfileModel.findOne({ username: username.toLowerCase() });
      
      if (!profile) {
        this.logger.warn(`Profil non trouvé pour anonymisation: ${username}`);
        return false;
      }

      await profile.anonymize();
      this.logger.info(`Profil anonymisé: ${username}`);
      return true;
    } catch (error) {
      this.logger.error(`Erreur lors de l'anonymisation du profil ${username}:`, error);
      throw error;
    }
  }

  async getProfileStats(): Promise<{
    totalProfiles: number;
    profilesThisMonth: number;
    profilesThisWeek: number;
    averageExperienceCount: number;
    topCompanies: Array<{ name: string; count: number }>;
  }> {
    try {
      const now = new Date();
      const oneMonthAgo = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
      const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const [
        totalProfiles,
        profilesThisMonth,
        profilesThisWeek,
        experienceStats,
        topCompanies
      ] = await Promise.all([
        ProfileModel.countDocuments(),
        ProfileModel.countDocuments({ extractedAt: { $gte: oneMonthAgo } }),
        ProfileModel.countDocuments({ extractedAt: { $gte: oneWeekAgo } }),
        ProfileModel.aggregate([
          { $project: { experienceCount: { $size: '$experiences' } } },
          { $group: { _id: null, avgExperiences: { $avg: '$experienceCount' } } }
        ]),
        ProfileModel.aggregate([
          { $unwind: '$experiences' },
          { $group: { _id: '$experiences.companyName', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 10 },
          { $project: { name: '$_id', count: 1, _id: 0 } }
        ])
      ]);

      return {
        totalProfiles,
        profilesThisMonth,
        profilesThisWeek,
        averageExperienceCount: experienceStats[0]?.avgExperiences || 0,
        topCompanies
      };
    } catch (error) {
      this.logger.error('Erreur lors de la récupération des statistiques:', error);
      throw error;
    }
  }
}