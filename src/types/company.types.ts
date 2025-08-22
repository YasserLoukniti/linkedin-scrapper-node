export interface CompanyImage {
  logo: string;
  cover: string;
}

export interface CompanyLocation {
  countryCode: string;
  geographicArea: string;
  country: string;
  city: string;
  postalCode: string;
  description: string;
  headquarter: boolean;
  line1: string;
  line2: string;
}

export interface CompanyData {
  id: string;
  name: string;
  universalName: string;
  lonksinUrl: string;
  tagline: string;
  description: string;
  type: string;
  phone: string;
  images: CompanyImage;
  isClaimable: boolean;
  staffCount: number;
  headquarter: CompanyLocation;
  locations: CompanyLocation[];
  industries: string[];
  specialities: string[];
  website: string;
  founded: number | null;
  followerCount: number;
  staffCountRange: string;
  extractedAt?: Date;
  consentHash?: string;
}

export interface CompanyExtractionRequest {
  url: string;
  consent: boolean;
  purpose: 'company_research' | 'competitor_analysis' | 'data_portability';
}

export interface CompanyExtractionResponse {
  success: boolean;
  jobId?: string;
  message: string;
  estimatedTime?: number;
  error?: string;
}