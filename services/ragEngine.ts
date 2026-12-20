import {
  PipelineState,
  PipelineStatus,
  ConsistencyLevel,
  PipelineConfig,
  DocumentChunk,
} from "../types";
import { checkRelevance, generateAnswer, verifyFact } from "./gemini";
import { extract, numbersSupported, passages, retrieve } from "./evidence";

export async function runRAGPipeline(
  query: string,
  documents: DocumentChunk[],
  config: PipelineConfig,
  updateState: (partial: Partial<PipelineState>) => void,
  addLog: (msg: string, stage: string, data?: unknown) => void,
  active: () => boolean = () => true,
) {
  const abstain = (reason: string) => {
    addLog(reason, "DECISION");
    updateState({
      status: PipelineStatus.COMPLETE,
      verificationStatus: "unavailable",
      verificationMessage: reason,
      generatedAnswer:
        "I couldn’t confirm an answer from the available documents.",
      evidence: [],
      factCheck: null,
    });
  };
  try {
    updateState({
      status: PipelineStatus.RETRIEVING,
      query,
      error: undefined,
      generatedAnswer: "",
      evidence: [],
      factCheck: null,
      verificationMessage: undefined,
      verificationStatus: undefined,
      retrievedChunks: [],
      filteredChunks: [],
    });
    const candidates = retrieve(query, documents);
    addLog(`Retrieved ${candidates.length} matching chunks.`, "RETRIEVAL");
    updateState({
      status: PipelineStatus.FILTERING,
      retrievedChunks: candidates,
    });
    if (!candidates.length) return abstain("No matching passages were found.");

    const local = (failure: {
      error: string;
      isBlocked?: boolean;
      isRateLimited?: boolean;
      retryAfterSec?: number;
    }) => {
      if (failure.isBlocked)
        return abstain("The model returned no usable content.");
      const docs = candidates.filter((c) => c.isRelevant);
      updateState({
        retrievedChunks: candidates,
        filteredChunks: docs,
        status: PipelineStatus.VERIFYING,
      });
      const match = extract(query, docs);
      if (!match)
        return abstain(
          "Local search found no unambiguous passage covering the question.",
        );
      // The excerpt and adjacent context must collectively cover the search terms.
      // This measures lexical coverage, never a probability of correctness.
      const coverage = match.coverage;
      if (coverage < config.minConsistencyScore)
        return abstain("Excerpt coverage fell below the configured threshold.");
      const reason = failure.isRateLimited
        ? "Gemini quota reached." +
          (failure.retryAfterSec ? ` Retry in ${failure.retryAfterSec}s.` : "")
        : "Model verification unavailable.";
      addLog("Showing original source text only.", "DECISION");
      updateState({
        status: PipelineStatus.COMPLETE,
        verificationStatus: "heuristic",
        verificationMessage:
          reason + " This is a direct excerpt. Check the source for context.",
        generatedAnswer: match.evidence.at(-1)!.text,
        evidence: match.evidence,
      });
    };

    const reviewed: DocumentChunk[] = [];
    for (const doc of candidates) {
      if (!active()) return;
      const result = await checkRelevance(
        JSON.stringify({ source: doc.source, text: doc.content }),
        query,
        config.relevanceAgent,
      );
      if ("error" in result) return local(result);
      reviewed.push({
        ...doc,
        isRelevant: result.isRelevant,
        relevanceReasoning: result.reasoning,
      });
      addLog(
        `${doc.source} — ${result.isRelevant ? "kept" : "skipped"}`,
        "FILTERING",
      );
    }
    const relevant = reviewed.filter((d) => d.isRelevant);
    updateState({ retrievedChunks: reviewed, filteredChunks: relevant });
    if (!relevant.length)
      return abstain("No passage directly addresses this question.");

    updateState({ status: PipelineStatus.GENERATING });
    const pool = passages(relevant);
    if (!active()) return;
    const draft = await generateAnswer(pool, query, config.generatorAgent);
    if ("error" in draft) return local(draft);
    const evidence = [...new Set(draft.citations)].map((n) => pool[n - 1]);
    if (
      !draft.answer.trim() ||
      !evidence.length ||
      evidence.some((p) => !p) ||
      !numbersSupported(draft.answer, evidence)
    )
      return abstain(
        "The draft lacked valid citations or contained unsupported numbers.",
      );

    updateState({ status: PipelineStatus.VERIFYING });
    addLog(
      "Checking the answer against the question and cited passages.",
      "VERIFICATION",
    );
    if (!active()) return;
    const result = await verifyFact(
      candidates.map((c) => c.content),
      query,
      draft.answer,
      evidence,
      config.factCheckAgent,
    );
    if ("error" in result) return local(result);
    const { score, hallucinationDetected, reasoning } = result;
    if (hallucinationDetected || score < config.minConsistencyScore)
      return abstain(
        hallucinationDetected
          ? "The verifier flagged unsupported claims."
          : "The answer fell below the configured consistency threshold.",
      );
    addLog("Citations and verification passed.", "DECISION");
    updateState({
      status: PipelineStatus.COMPLETE,
      generatedAnswer: draft.answer,
      evidence,
      verificationStatus: "verified",
      factCheck: {
        score,
        hallucinationDetected,
        reasoning,
        consistencyLevel:
          score >= 0.8
            ? ConsistencyLevel.HIGH
            : score >= 0.5
              ? ConsistencyLevel.MEDIUM
              : ConsistencyLevel.LOW,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    addLog(message, "ERROR");
    updateState({ status: PipelineStatus.ERROR, error: message });
  }
}
