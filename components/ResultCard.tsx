import React from "react";
import { PipelineState, PipelineStatus, ConsistencyLevel } from "../types";

interface Props {
  state: PipelineState;
}

const ResultCard: React.FC<Props> = ({ state }) => {
  if (
    state.status === PipelineStatus.IDLE ||
    state.status === PipelineStatus.RETRIEVING
  ) {
    return null;
  }

  if (state.status === PipelineStatus.ERROR)
    return (
      <div role="alert" className="text-red-300">
        {state.error || "Query failed. Please try again."}
      </div>
    );
  const isVerified = !!state.factCheck;
  const score = state.factCheck?.score || 0;
  const isHighRisk = !!state.factCheck?.hallucinationDetected;
  const showUnavailableFactCheck =
    !state.factCheck && state.verificationStatus === "unavailable";
  const showFallbackInfo = state.verificationStatus === "heuristic";

  return (
    <div className="mt-6 space-y-6">
      {/* Answer Section */}
      <div
        className={`p-6 rounded-lg border relative overflow-hidden transition-all duration-500
        ${
          isHighRisk
              ? "bg-orange-950/20 border-orange-900"
              : "bg-slate-800/40 border-slate-700"
        }
      `}
      >
        <div className="flex justify-between items-start mb-4">
          <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wider">
            {state.verificationStatus === "counted" ? "Roster result" : showFallbackInfo ? "Source excerpt" : "Generated Answer"}
          </h3>
          {state.status === PipelineStatus.GENERATING && (
            <span className="flex items-center gap-2 text-xs text-cyan-400 animate-pulse">
              <div className="w-2 h-2 bg-cyan-400 rounded-full"></div>
              Generating...
            </span>
          )}
        </div>

        {state.generatedAnswer ? (
          <p className="text-lg text-slate-100 leading-relaxed whitespace-pre-line">
            {state.generatedAnswer}
          </p>
        ) : (
          <div className="h-12 bg-slate-800/50 rounded animate-pulse w-3/4"></div>
        )}

        {!!state.evidence?.length && (
          <div className="mt-5 space-y-3 border-t border-slate-700 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400">
              Supporting evidence
            </h4>
            {state.evidence.map(({ id, source, text }, i) => (
              <div
                key={i}
                className="border-l-2 border-cyan-600 pl-3 break-words"
              >
                <div className="text-xs text-cyan-200">
                  {source} · {id}
                </div>
                {((state.evidence?.length ?? 0) > 1 ||
                  text !== state.generatedAnswer) && (
                  <blockquote className="mt-1 text-sm leading-relaxed text-slate-300">
                    {text}
                  </blockquote>
                )}
              </div>
            ))}
          </div>
        )}

        {state.verificationStatus === "counted" && (
          <p className="mt-4 text-sm text-cyan-200">{state.verificationMessage}</p>
        )}
        {(showFallbackInfo || state.verificationStatus === "grounded") && state.verificationMessage && (
          <div className="mt-4 bg-amber-950/30 border border-amber-800/70 rounded-lg px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
            <svg
              className="w-4 h-4 mt-0.5 shrink-0 text-amber-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20 10 10 0 000-20z"
              />
            </svg>
            <span>{state.verificationMessage} <a className="underline" href="https://huggingface.co/weakit-v/tinyroberta-squad2-onnx" target="_blank" rel="noreferrer">deepset TinyRoBERTa · weakit-v ONNX</a> · <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></span>
          </div>
        )}

        {/* Status Badge overlay */}
        {isHighRisk && isVerified && (
          <div className="absolute top-0 right-0 bg-orange-600 text-white text-xs font-bold px-3 py-1 rounded-bl shadow-lg">
            Risk: Potential Hallucination
          </div>
        )}
      </div>

      {/* Fact Check Section */}
      {(state.factCheck || showUnavailableFactCheck) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {state.factCheck ? (
            <>
              {/* Score Card */}
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-lg flex flex-col items-center justify-center text-center">
                <span className="text-xs text-slate-500 uppercase font-bold mb-2">
                  Consistency Score
                </span>
                <div className="relative">
                  <svg className="w-20 h-20 -rotate-90" viewBox="0 0 36 36">
                    <path
                      className="text-slate-800"
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                    />
                    <path
                      className={`${
                        score >= 0.8
                          ? "text-green-500"
                          : score >= 0.5
                            ? "text-yellow-500"
                            : "text-red-500"
                      } transition-all duration-1000 ease-out`}
                      strokeDasharray={`${score * 100}, 100`}
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                    />
                  </svg>
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-xl font-bold">
                    {(score * 100).toFixed(0)}%
                  </div>
                </div>
                <div
                  className={`mt-2 text-xs font-bold px-2 py-0.5 rounded
                   ${
                     state.factCheck.consistencyLevel === ConsistencyLevel.HIGH
                       ? "bg-green-900/30 text-green-400"
                       : state.factCheck.consistencyLevel ===
                           ConsistencyLevel.MEDIUM
                         ? "bg-yellow-900/30 text-yellow-400"
                         : "bg-red-900/30 text-red-400"
                   }
                `}
                >
                  {state.factCheck.consistencyLevel}
                </div>
              </div>

              {/* Reasoning Card */}
              <div className="md:col-span-2 bg-slate-900 border border-slate-800 p-4 rounded-lg flex flex-col">
                <h4 className="text-xs text-slate-500 uppercase font-bold mb-2 flex items-center gap-2">
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  Fact Check Verification
                </h4>
                {state.verificationStatus === "heuristic" && (
                  <div className="mb-3 inline-flex items-center gap-2 text-[10px] uppercase font-bold tracking-wider text-amber-400 bg-amber-950/30 border border-amber-800 rounded px-2 py-1 w-fit">
                    Heuristic Verification Mode
                  </div>
                )}
                <div className="flex-1 text-sm text-slate-300 leading-relaxed overflow-y-auto">
                  {state.factCheck.reasoning}
                </div>

                {/* Self Correction Indicator */}
                <div className="mt-4 pt-3 border-t border-slate-800">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500 font-bold uppercase">
                      System Decision:
                    </span>
                    {isHighRisk ? (
                      <span className="text-red-400 flex items-center gap-1">
                        <svg
                          className="w-3 h-3"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                          />
                        </svg>
                        Flagged for Review (Untrustworthy)
                      </span>
                    ) : (
                      <span className="text-green-400 flex items-center gap-1">
                        <svg
                          className="w-3 h-3"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                        Approved
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="md:col-span-3 bg-amber-950/20 border border-amber-900 p-4 rounded-lg">
              <h4 className="text-xs text-amber-400 uppercase font-bold mb-2 flex items-center gap-2">
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01M10.29 3.86l-7.57 13.2A1 1 0 003.58 19h16.84a1 1 0 00.86-1.94l-7.57-13.2a1 1 0 00-1.72 0z"
                  />
                </svg>
                Fact Check Verification
              </h4>
              <p className="text-sm text-amber-200 leading-relaxed">
                {state.verificationMessage ||
                  "Fact-check is currently unavailable. The answer shown is grounded extractive output from retrieved documents, but has not been formally verified by the fact-check agent."}
              </p>
              <div className="mt-3 text-xs text-amber-300/80 uppercase font-bold tracking-wide">
                System Decision: Manual Review Recommended
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ResultCard;
