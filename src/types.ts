export interface AudioFileItem {
  name: string;
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  sizeFormatted: string;
  modifiedAt: string;
  extension: string;
  isM4a: boolean;
}

export interface ContextFileItem {
  name: string;
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  sizeFormatted: string;
  modifiedAt: string;
  extension: string;
}

export interface AnalysisResponse {
  success: boolean;
  fileName: string;
  fileSize: string;
  contextFiles?: string[];
  analyzedAt: string;
  model: string;
  thinkingLevel: string;
  mediaResolution: string;
  prompt: string;
  content: string;
  error?: string;
}

export interface UploadResponse {
  success: boolean;
  file?: AudioFileItem;
  message?: string;
  error?: string;
}

export interface ContextUploadResponse {
  success: boolean;
  file?: ContextFileItem;
  files?: ContextFileItem[];
  message?: string;
  error?: string;
}


