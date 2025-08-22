import Redis from 'ioredis';
import { Logger } from '../../utils/Logger';

const logger = new Logger('Redis');

let redisClient: Redis | null = null;

export const connectRedis = async (): Promise<Redis> => {
  try {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      retryDelayOnFailover: 100,
      enableReadyCheck: true,
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      keepAlive: 30000,
      connectTimeout: 10000,
      commandTimeout: 5000,
      retryPolicy: (times: number) => {
        const delay = Math.min(times * 50, 2000);
        return delay;
      }
    };

    redisClient = new Redis(redisConfig);

    // Event listeners
    redisClient.on('connect', () => {
      logger.info('✅ Connected to Redis successfully');
    });

    redisClient.on('ready', () => {
      logger.info('✅ Redis is ready to receive commands');
    });

    redisClient.on('error', (error) => {
      logger.error('❌ Redis connection error:', error);
    });

    redisClient.on('close', () => {
      logger.warn('⚠️ Redis connection closed');
    });

    redisClient.on('reconnecting', (ms) => {
      logger.info(`🔄 Redis reconnecting in ${ms}ms`);
    });

    redisClient.on('end', () => {
      logger.info('Redis connection ended');
    });

    // Connect to Redis
    await redisClient.connect();

    // Test connection
    const pong = await redisClient.ping();
    if (pong === 'PONG') {
      logger.info('✅ Redis connection test passed');
    }

    // Graceful shutdown
    process.on('SIGINT', async () => {
      if (redisClient) {
        await redisClient.quit();
        logger.info('Redis connection closed through app termination');
      }
    });

    return redisClient;

  } catch (error) {
    logger.error('❌ Failed to connect to Redis:', error);
    throw error;
  }
};

export const getRedisClient = (): Redis => {
  if (!redisClient) {
    throw new Error('Redis client not initialized. Call connectRedis() first.');
  }
  return redisClient;
};

export class RedisCache {
  private client: Redis;

  constructor(client: Redis) {
    this.client = client;
  }

  async set(key: string, value: any, ttl?: number): Promise<void> {
    const serializedValue = JSON.stringify(value);
    if (ttl) {
      await this.client.setex(key, ttl, serializedValue);
    } else {
      await this.client.set(key, serializedValue);
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const value = await this.client.get(key);
    return value ? JSON.parse(value) : null;
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async exists(key: string): Promise<boolean> {
    const result = await this.client.exists(key);
    return result === 1;
  }

  async setHash(key: string, field: string, value: any): Promise<void> {
    await this.client.hset(key, field, JSON.stringify(value));
  }

  async getHash<T>(key: string, field: string): Promise<T | null> {
    const value = await this.client.hget(key, field);
    return value ? JSON.parse(value) : null;
  }

  async incrementCounter(key: string, ttl?: number): Promise<number> {
    const count = await this.client.incr(key);
    if (ttl && count === 1) {
      await this.client.expire(key, ttl);
    }
    return count;
  }

  async resetCounter(key: string): Promise<void> {
    await this.client.del(key);
  }
}