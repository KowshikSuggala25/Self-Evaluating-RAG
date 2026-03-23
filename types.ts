export enum PipelineStatus {
  IDLE = 'IDLE',
  RETRIEVING = 'RETRIEVING',
  FILTERING = 'FILTERING',
  GENERATING = 'GENERATING',
  VERIFYING = 'VERIFYING',
  COMPLETE = 'COMPLETE',
  ERROR = 'ERROR'
}

export enum ConsistencyLevel {
  HIGH = 'HIGH',       // > 0.8
  MEDIUM = 'MEDIUM',   // 0.5 - 0.8
  LOW = 'LOW',         // < 0.5
  UNKNOWN = 'UNKNOWN'
}

export interface DocumentChunk {
  id: string;
  content: string;
  source: string;
  similarityScore?: number; // Simulated score
  isRelevant?: boolean;
  relevanceReasoning?: string;
}

export interface User {
  id: string;
  name: string;
  email?: string;
  mobile?: string;
  location?: string;
  username: string;
  password?: string; // Stored in plain text for this mock, would be hashed in production
}

export interface FactCheckResult {
  score: number;
  reasoning: string;
  consistencyLevel: ConsistencyLevel;
  hallucinationDetected: boolean;
}

export interface AgentConfig {
  temperature: number;
  maxOutputTokens?: number;
  systemInstruction?: string;
}

export interface PipelineConfig {
  minConsistencyScore: number;
  relevanceAgent: AgentConfig;
  generatorAgent: AgentConfig;
  factCheckAgent: AgentConfig;
}

export interface PipelineState {
  status: PipelineStatus;
  query: string;
  retrievedChunks: DocumentChunk[];
  filteredChunks: DocumentChunk[];
  generatedAnswer: string;
  factCheck: FactCheckResult | null;
  verificationStatus?: 'verified' | 'heuristic' | 'unavailable';
  verificationMessage?: string;
  logs: LogEntry[];
  error?: string;
}

export interface LogEntry {
  timestamp: number;
  stage: string;
  message: string;
  data?: unknown;
}

export interface MockKnowledgeBase {
  documents: DocumentChunk[];
}