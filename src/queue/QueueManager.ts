import Bull from 'bull';
import { ProfileExtractor } from '../services/extractor/ProfileExtractor';
import { ProfileRepository } from '../database/repositories/ProfileRepository';
import { RedisCache } from '../database/connections/redis';
import Redis from 'ioredis';
import { Logger } from '../utils/Logger';
import { ExtractionJob } from '../types/extraction.types';

export class QueueManager {
  private profileQueue: Bull.Queue;
  private redisClient: Redis;
  private redisCache: RedisCache;
  private logger: Logger;
  private profileRepository: ProfileRepository;

  constructor() {
    this.logger = new Logger('QueueManager');
    this.profileRepository = new ProfileRepository();

    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 100,
      lazyConnect: true
    };

    try {
      this.redisClient = new Redis(redisConfig);
      this.redisCache = new RedisCache(this.redisClient);
    } catch (error) {
      this.logger.error('Erreur lors de l\'initialisation Redis:', error);
      throw error;
    }

    // Configuration de la queue Bull
    this.profileQueue = new Bull('profile-extraction', {
      redis: redisConfig,
      defaultJobOptions: {
        removeOnComplete: 10, // Garder les 10 derniers jobs complétés
        removeOnFail: 50, // Garder les 50 derniers jobs échoués
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000
        },
        delay: 1000 // Délai initial de 1 seconde
      },
      settings: {
        stalledInterval: 30 * 1000, // Vérifier les jobs bloqués toutes les 30s
        maxStalledCount: 3 // Maximum 3 tentatives pour les jobs bloqués
      }
    });

    this.setupEventHandlers();
  }

  async initialize(): Promise<void> {
    try {
      this.logger.info('Initialisation du Queue Manager...');

      // Nettoyer les jobs en cours au démarrage avec gestion d'erreur individuelle
      try {
        await this.profileQueue.clean(0, 'active');
        this.logger.info('Jobs actifs nettoyés');
      } catch (error) {
        this.logger.warn('Impossible de nettoyer les jobs actifs:', error);
      }

      try {
        await this.profileQueue.clean(0, 'delayed');
        this.logger.info('Jobs différés nettoyés');
      } catch (error) {
        this.logger.warn('Impossible de nettoyer les jobs différés:', error);
      }

      try {
        await this.profileQueue.clean(24 * 60 * 60 * 1000, 'completed');
        this.logger.info('Jobs complétés > 24h nettoyés');
      } catch (error) {
        this.logger.warn('Impossible de nettoyer les jobs complétés:', error);
      }

      try {
        await this.profileQueue.clean(7 * 24 * 60 * 60 * 1000, 'failed');
        this.logger.info('Jobs échoués > 7j nettoyés');
      } catch (error) {
        this.logger.warn('Impossible de nettoyer les jobs échoués:', error);
      }

      // Vider la queue des jobs en attente au démarrage pour éviter les conflits
      try {
        const waitingJobs = await this.profileQueue.getWaiting();
        if (waitingJobs.length > 0) {
          this.logger.info(`Suppression de ${waitingJobs.length} jobs en attente au démarrage`);
          await Promise.all(waitingJobs.map(job => job.remove().catch(err => {
            this.logger.warn(`Impossible de supprimer le job ${job.id}:`, err);
          })));
        }
      } catch (error) {
        this.logger.warn('Impossible de vider les jobs en attente:', error);
      }

      // Démarrer les workers
      this.startWorkers();

      this.logger.info('✅ Queue Manager initialisé avec succès');
    } catch (error) {
      this.logger.error('❌ Erreur lors de l\'initialisation du Queue Manager:', error);
      throw error;
    }
  }

  private setupEventHandlers(): void {
    this.profileQueue.on('completed', (job, result) => {
      this.logger.info(`✅ Job ${job.id} complété pour le profil: ${job.data.url}`);
      this.updateJobMetrics('completed');
    });

    this.profileQueue.on('failed', (job, err) => {
      this.logger.error(`❌ Job ${job.id} échoué pour le profil ${job.data.url}:`, err);
      this.updateJobMetrics('failed');
    });

    this.profileQueue.on('progress', (job, progress) => {
      this.logger.info(`🔄 Job ${job.id} progression: ${progress}%`);
    });

    this.profileQueue.on('stalled', (job) => {
      this.logger.warn(`⚠️ Job ${job.id} bloqué, redémarrage...`);
    });

    this.profileQueue.on('waiting', (jobId) => {
      this.logger.info(`⏳ Job ${jobId} en attente`);
    });

    this.profileQueue.on('active', (job, jobPromise) => {
      this.logger.info(`🚀 Job ${job.id} démarré pour: ${job.data.url}`);
    });

    // Gestionnaire d'erreurs global
    this.profileQueue.on('error', (error) => {
      this.logger.error('Erreur dans la queue:', error);
    });
  }

  private startWorkers(): void {
    const concurrency = parseInt(process.env.MAX_CONCURRENT_JOBS || '5');
    
    this.logger.info(`Démarrage des workers avec concurrence: ${concurrency}`);
    
    try {
      // Worker sans nom spécifique pour traiter tous les jobs
      this.profileQueue.process(concurrency, async (job) => {
        this.logger.info(`🚀 Traitement du job ${job.id} démarré pour: ${job.data.url}`);
      const { url, consentHash, priority } = job.data;
      
      try {
        // Vérifier le cache d'abord
        job.progress(10);
        const cachedProfile = await this.checkCache(url);
        if (cachedProfile) {
          this.logger.info(`Cache hit pour: ${url}`);
          job.progress(100);
          return cachedProfile;
        }

        // Initialiser l'extracteur
        job.progress(20);
        const extractor = new ProfileExtractor();
        
        try {
          // Extraction du profil
          job.progress(30);
          this.logger.info(`Démarrage extraction pour: ${url}`);
          
          const profile = await extractor.extract(url);
          job.progress(70);

          // Ajouter les métadonnées
          profile.consentHash = consentHash;
          profile.extractedAt = new Date();

          // Sauvegarder en base
          job.progress(85);
          await this.profileRepository.save(profile);

          // Mettre en cache (24h)
          job.progress(95);
          await this.setCache(url, profile, 24 * 60 * 60); // 24h TTL

          job.progress(100);
          this.logger.info(`Extraction complétée avec succès pour: ${url}`);
          
          return profile;
        } finally {
          await extractor.cleanup();
        }
      } catch (error) {
        this.logger.error(`Erreur lors de l'extraction de ${url}:`, error);
        throw error;
      }
      });
      
      this.logger.info(`✅ Worker configuré avec succès (concurrence: ${concurrency})`);
    } catch (error) {
      this.logger.error('❌ Erreur lors de la configuration du worker:', error);
      throw error;
    }
  }

  async addExtractionJob(data: {
    url: string;
    consentHash: string;
    priority?: 'normal' | 'high';
    userId?: string;
  }): Promise<Bull.Job> {
    try {
      // Vérifier s'il n'y a pas déjà un job en cours pour cette URL
      const existingJobs = await this.profileQueue.getJobs(['waiting', 'active'], 0, -1);
      const duplicateJob = existingJobs.find(job => job.data.url === data.url);
      
      if (duplicateJob) {
        this.logger.info(`Job existant trouvé pour ${data.url}, retour du job existant`);
        return duplicateJob;
      }

      const jobOptions: Bull.JobOptions = {
        priority: data.priority === 'high' ? 1 : 10,
        delay: data.priority === 'high' ? 0 : 1000,
        jobId: `profile-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        removeOnComplete: true,
        removeOnFail: false
      };

      const job = await this.profileQueue.add(data, jobOptions);
      
      this.logger.info(`Job ajouté à la queue: ${job.id} pour ${data.url}`);
      this.updateJobMetrics('created');
      
      return job;
    } catch (error) {
      this.logger.error('Erreur lors de l\'ajout du job:', error);
      throw error;
    }
  }

  async getJobStatus(jobId: string): Promise<any> {
    try {
      const job = await this.profileQueue.getJob(jobId);
      if (!job) {
        return null;
      }

      const state = await job.getState();
      const progress = job.progress();

      return {
        id: job.id,
        state,
        progress,
        data: job.data,
        result: job.returnvalue,
        failedReason: job.failedReason,
        createdAt: new Date(job.timestamp),
        processedAt: job.processedOn ? new Date(job.processedOn) : null,
        finishedAt: job.finishedOn ? new Date(job.finishedOn) : null,
        attempts: job.attemptsMade,
        delay: job.opts.delay
      };
    } catch (error) {
      this.logger.error(`Erreur lors de la récupération du statut du job ${jobId}:`, error);
      throw error;
    }
  }

  async getQueueStats(): Promise<{
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
    isPaused: boolean;
  }> {
    try {
      const [waiting, active, completed, failed, delayed, isPaused] = await Promise.all([
        this.profileQueue.getWaiting().then(jobs => jobs.length),
        this.profileQueue.getActive().then(jobs => jobs.length),
        this.profileQueue.getCompleted().then(jobs => jobs.length),
        this.profileQueue.getFailed().then(jobs => jobs.length),
        this.profileQueue.getDelayed().then(jobs => jobs.length),
        this.profileQueue.isPaused()
      ]);

      return { waiting, active, completed, failed, delayed, isPaused };
    } catch (error) {
      this.logger.error('Erreur lors de la récupération des stats de queue:', error);
      throw error;
    }
  }

  private async checkCache(url: string): Promise<any> {
    try {
      const cacheKey = `profile:${Buffer.from(url).toString('base64')}`;
      return await this.redisCache.get(cacheKey);
    } catch (error) {
      this.logger.error('Erreur lors de la vérification du cache:', error);
      return null;
    }
  }

  private async setCache(url: string, data: any, ttl: number): Promise<void> {
    try {
      const cacheKey = `profile:${Buffer.from(url).toString('base64')}`;
      await this.redisCache.set(cacheKey, data, ttl);
    } catch (error) {
      this.logger.error('Erreur lors de la mise en cache:', error);
    }
  }

  private async updateJobMetrics(event: 'created' | 'completed' | 'failed'): Promise<void> {
    try {
      const today = new Date().toISOString().split('T')[0];
      const metricKey = `metrics:${today}:${event}`;
      await this.redisCache.incrementCounter(metricKey, 24 * 60 * 60); // TTL de 24h
    } catch (error) {
      this.logger.error('Erreur lors de la mise à jour des métriques:', error);
    }
  }

  async pauseQueue(): Promise<void> {
    await this.profileQueue.pause();
    this.logger.info('Queue mise en pause');
  }

  async resumeQueue(): Promise<void> {
    await this.profileQueue.resume();
    this.logger.info('Queue reprise');
  }

  async cleanOldJobs(): Promise<void> {
    try {
      // Nettoyer les jobs complétés > 24h
      const completedCleaned = await this.profileQueue.clean(24 * 60 * 60 * 1000, 'completed');
      
      // Nettoyer les jobs échoués > 7 jours
      const failedCleaned = await this.profileQueue.clean(7 * 24 * 60 * 60 * 1000, 'failed');
      
      // Nettoyer les jobs actifs bloqués > 1h
      const activeCleaned = await this.profileQueue.clean(60 * 60 * 1000, 'active');
      
      this.logger.info(`Nettoyage effectué: ${completedCleaned.length} jobs complétés, ${failedCleaned.length} jobs échoués, ${activeCleaned.length} jobs actifs bloqués supprimés`);
    } catch (error) {
      this.logger.error('Erreur lors du nettoyage des anciens jobs:', error);
    }
  }

  async shutdown(): Promise<void> {
    try {
      await this.profileQueue.close();
      await this.redisClient.quit();
      this.logger.info('Queue Manager fermé proprement');
    } catch (error) {
      this.logger.error('Erreur lors de la fermeture du Queue Manager:', error);
    }
  }
}