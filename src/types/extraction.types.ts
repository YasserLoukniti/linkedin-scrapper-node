export interface ExtractionJob {
  id: string;
  url: string;
  userId?: string;
  consentHash: string;
  priority: 'normal' | 'high';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  result?: any;
  error?: string;
}

export interface ConsentRecord {
  consentId: string;
  profileUrl: string;
  ipAddress: string;
  userAgent: string;
  purpose: string;
  timestamp: Date;
  consentText: string;
  gdprBasis: string;
  dataCategories: string[];
  retentionPeriod: string;
  userRights: string[];
}

export interface ExtractionMetrics {
  totalExtractions: number;
  successfulExtractions: number;
  failedExtractions: number;
  averageExtractionTime: number;
  cacheHitRatio: number;
  dailyLimit: number;
  currentDayCount: number;
}

export interface BrowserConfig {
  headless: boolean;
  timeout: number;
  viewport: {
    width: number;
    height: number;
  };
  userAgent: string;
  locale: string;
  timezoneId: string;
}

export interface ExtractionError {
  code: string;
  message: string;
  details?: any;
  timestamp: Date;
  profileUrl?: string;
  retryable: boolean;
}

export enum ExtractionErrorCode {
  INVALID_URL = 'INVALID_URL',
  PROFILE_NOT_FOUND = 'PROFILE_NOT_FOUND',
  RATE_LIMIT_EXCEEDED = 'RATE_LIMIT_EXCEEDED',
  CONSENT_REQUIRED = 'CONSENT_REQUIRED',
  EXTRACTION_FAILED = 'EXTRACTION_FAILED',
  BROWSER_ERROR = 'BROWSER_ERROR',
  TIMEOUT_ERROR = 'TIMEOUT_ERROR',
  NETWORK_ERROR = 'NETWORK_ERROR'
}