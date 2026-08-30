/**
 * Adaptador histórico para el analizador pedagógico local.
 *
 * El nombre de la clase se conserva porque forma parte de la API interna del
 * panel. El análisis no se presenta como una llamada a Hugging Face: la lógica
 * real y reproducible reside en HuggingFaceMCPService.
 */
import { Injectable } from '@nestjs/common';
import { HuggingFaceMCPService } from './ai/huggingface-mcp.service';
import type { AIAnalysisRequest, CompetencySuggestion } from './ai/huggingface-mcp.service';

export type { AIAnalysisRequest, CompetencySuggestion };

@Injectable()
export class HuggingFaceAIService {
  constructor(private readonly pedagogicalAnalyzer: HuggingFaceMCPService) {}

  analyzeActivity(request: AIAnalysisRequest): Promise<CompetencySuggestion[]> {
    return this.pedagogicalAnalyzer.analyzeActivity(request);
  }
}
