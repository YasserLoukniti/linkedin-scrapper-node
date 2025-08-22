export interface DateInfo {
  year: number;
  month: number;
  day: number;
}

export interface ProfileImage {
  url: string;
  width: number;
  height: number;
}

export interface GeoLocation {
  country: string;
  city: string;
  full: string;
  countryCode: string;
}

export interface Experience {
  companyId: number;
  companyName: string;
  companyUsername: string;
  companyURL: string;
  companyLogo: string;
  companyIndustry: string;
  companyStaffCountRange: string;
  title: string;
  multiLocaleTitle: Record<string, string>;
  location: string;
  description: string;
  employmentType: string;
  start: DateInfo;
  end: DateInfo;
}

export interface Education {
  start: DateInfo;
  end: DateInfo;
  fieldOfStudy: string;
  degree: string;
  schoolName: string;
  description: string;
  activities: string;
  url: string;
  schoolId: string;
  logo: ProfileImage[] | null;
}

export interface Skill {
  name: string;
  endorsements?: number;
  validated: boolean;
}

export interface Language {
  name: string;
  proficiency: string;
}

export interface Certification {
  name: string;
  authority: string;
  startDate: DateInfo;
  endDate?: DateInfo;
}

export interface LonksinProfile {
  id: number;
  urn: string;
  username: string;
  firstName: string;
  lastName: string;
  headline: string;
  summary: string;
  profilePicture: string;
  profilePictures: ProfileImage[];
  geo: GeoLocation;
  experiences: Experience[];
  education: Education[];
  skills: Skill[];
  languages: Language[];
  certifications: Certification[];
  extractedAt?: Date;
  consentHash?: string;
}

export interface ProfileExtractionRequest {
  url: string;
  consent: boolean;
  purpose: 'job_application' | 'profile_import' | 'data_portability';
  userId?: string;
}

export interface ProfileExtractionResponse {
  success: boolean;
  jobId?: string;
  message: string;
  estimatedTime?: number;
  error?: string;
}