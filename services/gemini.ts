import { GEMINI_MODEL_FAST } from "../constants";
import { AgentConfig } from "../types";

const GEMINI_PROXY_ENDPOINT = "/api/gemini";
const browserGeminiKey = import.meta.env.VITE_GEMINI_API_KEY as string | undefined;
const hasBrowserGeminiKey = typeof browserGeminiKey === "string" && browserGeminiKey.trim().length > 10;

type GeminiResponse = {
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: unknown;
};

const SCHEMA_TYPE = {
  OBJECT: "OBJECT",
  BOOLEAN: "BOOLEAN",
  STRING: "STRING",
  NUMBER: "NUMBER",
} as const;

const extractTextFromGeminiResponse = (result: GeminiResponse): string => {
  const parts = result?.candidates?.[0]?.content?.parts || [];
  return parts.map(part => part.text || "").join("").trim();
};

const callGeminiApi = async (payload: {
  model: string;
  contents: unknown;
  config?: Record<string, unknown>;
}): Promise<GeminiResponse> => {
  if (hasBrowserGeminiKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(payload.model)}:generateContent?key=${encodeURIComponent(browserGeminiKey)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: payload.contents,
        config: payload.config,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error: any = new Error(
        typeof data?.error === "string"
          ? data.error
          : data?.error?.message || `Gemini request failed with status ${response.status}`
      );
      error.status = response.status;
      error.response = { status: response.status, data };
      throw error;
    }

    return data as GeminiResponse;
  }

  // Optional backend proxy fallback for Blaze setups.
  const response = await fetch(GEMINI_PROXY_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error: any = new Error(
      typeof data?.error === "string"
        ? data.error
        : data?.error?.message || `Gemini proxy request failed with status ${response.status}`
    );
    error.status = response.status;
    error.response = { status: response.status, data };
    throw error;
  }

  return data as GeminiResponse;
};

/**
 * HELPER: Robust API Call Wrapper
 * Handles retries, safety blocks, and common error parsing.
 */
async function safeGeminiCall(
  callFn: () => Promise<any>,
  agentName: string,
  fallbackValue: any
): Promise<any> {
  const MAX_RETRIES = 2;
  let lastError: any = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await callFn();
      
      // Check for safety blocks or empty candidates
      if (!result || !result.candidates || result.candidates.length === 0) {
        console.warn(`[${agentName}] No candidates returned. Possible safety filter block.`);
        return { 
          ...fallbackValue, 
          error: "Response blocked by safety filters or empty response received.",
          isBlocked: true 
        };
      }

      // Check if candidate finish reason is safety
      const finishReason = result.candidates[0].finishReason;
      if (finishReason === "SAFETY") {
        return { 
          ...fallbackValue, 
          error: "Safety filter triggered.", 
          reasoning: "The system refused to process this content for safety reasons.",
          isBlocked: true 
        };
      }

      return result;
    } catch (error: any) {
      lastError = error;
      const status = error?.status || error?.response?.status;
      const message = error?.message || "";
      const rawError = typeof message === 'string' ? message : JSON.stringify(error);
      const apiKeyInvalid =
        typeof message === 'string' &&
        (message.includes('API key not valid') || message.includes('API_KEY_INVALID'));
      const missingServerKey =
        typeof message === 'string' &&
        (message.includes('GEMINI_API_KEY is not configured') || message.includes('proxy request failed'));
      const isRateLimited =
        status === 429 ||
        (typeof rawError === 'string' &&
          (rawError.includes('RESOURCE_EXHAUSTED') ||
            rawError.includes('"code":429') ||
            rawError.includes('quota')));

      const retryDelayMatch =
        rawError.match(/retry in\s*([0-9.]+)s/i) ||
        rawError.match(/"retryDelay":"([0-9.]+)s"/i);
      const retryAfterSec = retryDelayMatch ? Math.ceil(Number(retryDelayMatch[1])) : undefined;

      if (apiKeyInvalid) {
        return {
          ...fallbackValue,
          error: "Gemini API key is invalid on the server. Update Cloud Functions secret GEMINI_API_KEY.",
          isConfigError: true
        };
      }

      if (missingServerKey) {
        return {
          ...fallbackValue,
          error: "Gemini key missing. For free plan, set VITE_GEMINI_API_KEY in .env and restart dev server.",
          isConfigError: true
        };
      }

      if (isRateLimited) {
        return {
          ...fallbackValue,
          error: retryAfterSec
            ? `Gemini rate limit reached. Retry after about ${retryAfterSec}s.`
            : "Gemini rate limit reached. Please retry shortly.",
          isRateLimited: true,
          retryAfterSec,
        };
      }

      console.error(`[${agentName}] Attempt ${attempt} failed:`, message);

      // Don't retry on certain errors (400 Bad Request, 403 Forbidden, 404 Not Found)
      if (status === 400 || status === 403 || status === 404) break;
      
      // If it's a rate limit (429), wait a bit longer
      if (status === 429) {
        await new Promise(r => setTimeout(r, 2000 * attempt));
      } else {
        await new Promise(r => setTimeout(r, 500 * attempt));
      }
    }
  }

  // Final failure
  console.error(`[${agentName}] All attempts failed. Returning fallback.`);
  return { 
    ...fallbackValue, 
    error: lastError?.message || "Internal API Error",
    isNetworkError: true 
  };
}

/**
 * UTILITY: Image Text Extraction
 */
export const extractTextFromImage = async (base64Data: string, mimeType: string): Promise<string> => {
  const cleanBase64 = base64Data.split(',')[1] || base64Data;
  const prompt = "Please transcribe all readable text from this image. Output ONLY the text content.";

  const result = await safeGeminiCall(
    () => callGeminiApi({
      model: GEMINI_MODEL_FAST,
      contents: {
        parts: [{ inlineData: { mimeType, data: cleanBase64 } }, { text: prompt }]
      },
      config: { temperature: 0.1 }
    }),
    "OCR_AGENT",
    { text: "" }
  );

  return extractTextFromGeminiResponse(result) || result.text || "";
};

/**
 * 1. RELEVANCE AGENT
 */
export const checkRelevance = async (chunk: string, query: string, config: AgentConfig): Promise<{ isRelevant: boolean; reasoning: string }> => {
  const responseSchema = {
    type: SCHEMA_TYPE.OBJECT,
    properties: {
      isRelevant: { type: SCHEMA_TYPE.BOOLEAN },
      reasoning: { type: SCHEMA_TYPE.STRING }
    },
    required: ["isRelevant", "reasoning"]
  };

  const defaultInstruction = "Determine if the following chunk is relevant to the query.";
  const instruction = config.systemInstruction || defaultInstruction;

  const result = await safeGeminiCall(
    () => callGeminiApi({
      model: GEMINI_MODEL_FAST,
      contents: `Query: "${query}"\n\nChunk: "${chunk}"\n\nReturn JSON.`,
      config: {
        systemInstruction: instruction,
        responseMimeType: "application/json",
        responseSchema: responseSchema,
        temperature: config.temperature,
        maxOutputTokens: config.maxOutputTokens,
      }
    }),
    "RELEVANCE_AGENT",
    { isRelevant: true, reasoning: "Fallback: Relevance agent unavailable. Defaulted to relevant." }
  );

  if (result.error) return result;
  
  try {
    const text = result.text || extractTextFromGeminiResponse(result);
    return JSON.parse(text);
  } catch (e) {
    return { isRelevant: true, reasoning: "JSON Parsing Error in Relevance Agent. Defaulting to true." };
  }
};

/**
 * 2. GENERATOR AGENT
 */
export const generateAnswer = async (context: string[], query: string, config: AgentConfig): Promise<string> => {
  const joinedContext = context.map((c, i) => `[Chunk ${i+1}]: ${c}`).join("\n\n");
  const defaultInstruction = "Using only the context, answer the user question. If the information is not present, clearly state that you do not have enough information.";
  const instruction = config.systemInstruction || defaultInstruction;

  const result = await safeGeminiCall(
    () => callGeminiApi({
      model: GEMINI_MODEL_FAST,
      contents: `CONTEXT:\n${joinedContext}\n\nUSER QUESTION: "${query}"`,
      config: { 
        systemInstruction: instruction,
        temperature: config.temperature,
        maxOutputTokens: config.maxOutputTokens,
      }
    }),
    "GENERATOR_AGENT",
    { text: "System Error: The Generator Agent encountered a problem and could not synthesize an answer." }
  );

  return extractTextFromGeminiResponse(result) || result.text || result.error || "Unexpected empty response from Generator.";
};

/**
 * 3. FACT-CHECK AGENT
 */
export const verifyFact = async (context: string[], query: string, answer: string, config: AgentConfig): Promise<{ score: number; reasoning: string; hallucinationDetected: boolean }> => {
  const joinedContext = context.map((c, i) => `[Chunk ${i+1}]: ${c}`).join("\n\n");
  const responseSchema = {
    type: SCHEMA_TYPE.OBJECT,
    properties: {
      score: { type: SCHEMA_TYPE.NUMBER },
      reasoning: { type: SCHEMA_TYPE.STRING },
      hallucinationDetected: { type: SCHEMA_TYPE.BOOLEAN }
    },
    required: ["score", "reasoning", "hallucinationDetected"]
  };

  const defaultInstruction = "You are a strict fact-checker. Compare the generated answer against the source context and output a JSON verification report.";
  const instruction = config.systemInstruction || defaultInstruction;

  const result = await safeGeminiCall(
    () => callGeminiApi({
      model: GEMINI_MODEL_FAST,
      contents: `CONTEXT:\n${joinedContext}\n\nGENERATED ANSWER: "${answer}"`,
      config: {
        systemInstruction: instruction,
        responseMimeType: "application/json",
        responseSchema: responseSchema,
        temperature: config.temperature,
        maxOutputTokens: config.maxOutputTokens,
      }
    }),
    "FACT_CHECK_AGENT",
    { 
      score: 0, 
      reasoning: "Critical: Fact-Check Agent failed. For security, this response is flagged as unverified.", 
      hallucinationDetected: true 
    }
  );

  if (result.error) return result;

  try {
    const text = result.text || extractTextFromGeminiResponse(result);
    return JSON.parse(text);
  } catch (e) {
    return { 
      score: 0, 
      reasoning: "JSON Parsing Error in Fact-Check Agent. System defaulting to safe state.", 
      hallucinationDetected: true 
    };
  }
};