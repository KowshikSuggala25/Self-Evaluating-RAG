import React, { useState, useCallback, useEffect, useMemo } from "react";
import {
  PipelineState,
  PipelineStatus,
  DocumentChunk,
  PipelineConfig,
  AgentConfig,
  User,
} from "./types";
import { INITIAL_SUGGESTIONS, KNOWLEDGE_BASE } from "./constants";
import { runRAGPipeline } from "./services/ragEngine";
import { logout, getStoredSession } from "./services/auth";
import {
  saveUserDocs,
  getUserDocs,
  removeUserDoc,
  updateUserDoc,
} from "./services/db";
import PipelineVisualizer from "./components/PipelineVisualizer";
import KnowledgeBaseViewer from "./components/KnowledgeBaseViewer";
import LogPanel from "./components/LogPanel";
import ResultCard from "./components/ResultCard";
import ContextViewer from "./components/ContextViewer";
import KnowledgeBaseModal from "./components/KnowledgeBaseModal";
import AuthModal from "./components/AuthModal";

const CONFIG_STORAGE_KEY = "rag_pipeline_config";

const DEFAULT_CONFIG: PipelineConfig = {
  minConsistencyScore: 0.5,
  relevanceAgent: {
    temperature: 0.1,
    maxOutputTokens: 256,
    systemInstruction: "",
  },
  generatorAgent: {
    temperature: 0.3,
    maxOutputTokens: 512,
    systemInstruction: "",
  },
  factCheckAgent: {
    temperature: 0.0,
    maxOutputTokens: 512,
    systemInstruction: "",
  },
};

const loadStoredConfig = (): PipelineConfig => {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;

    const parsed = JSON.parse(raw) as Partial<PipelineConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      relevanceAgent: {
        ...DEFAULT_CONFIG.relevanceAgent,
        ...(parsed.relevanceAgent || {}),
      },
      generatorAgent: {
        ...DEFAULT_CONFIG.generatorAgent,
        ...(parsed.generatorAgent || {}),
      },
      factCheckAgent: {
        ...DEFAULT_CONFIG.factCheckAgent,
        ...(parsed.factCheckAgent || {}),
      },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
};

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<User | null>(
    getStoredSession(),
  );
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [userDocuments, setUserDocuments] = useState<DocumentChunk[]>([]);
  const [isKBModalOpen, setIsKBModalOpen] = useState(false);

  const [config, setConfig] = useState<PipelineConfig>(loadStoredConfig);

  const [showSettings, setShowSettings] = useState(false);
  const [pipelineState, setPipelineState] = useState<PipelineState>({
    status: PipelineStatus.IDLE,
    query: "",
    retrievedChunks: [],
    filteredChunks: [],
    generatedAnswer: "",
    factCheck: null,
    logs: [],
  });

  const [input, setInput] = useState("");

  const allDocuments = useMemo(() => {
    return [...KNOWLEDGE_BASE.documents, ...userDocuments];
  }, [userDocuments]);

  useEffect(() => {
    const loadDocs = async () => {
      if (currentUser) {
        const docs = await getUserDocs(currentUser.id);
        setUserDocuments(docs);
      } else {
        setUserDocuments([]);
      }
    };
    loadDocs();
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  }, [config]);

  const updateState = useCallback((partial: Partial<PipelineState>) => {
    setPipelineState((prev) => ({ ...prev, ...partial }));
  }, []);

  const addLog = useCallback(
    (message: string, stage: string, data?: unknown) => {
      setPipelineState((prev) => ({
        ...prev,
        logs: [...prev.logs, { timestamp: Date.now(), message, stage, data }],
      }));
    },
    [],
  );

  const handleAuthSuccess = (user: User) => {
    setCurrentUser(user);
    addLog(
      `Identity verified for researcher: ${user.name}. Cloud workspace synced.`,
      "AUTH",
    );
  };

  const handleLogout = async () => {
    await logout();
    setCurrentUser(null);
    addLog("Session terminated. Switched to guest mode.", "AUTH");
  };

  const handleUpload = async (newChunks: DocumentChunk[]) => {
    if (!currentUser) {
      setIsAuthModalOpen(true);
      return;
    }
    await saveUserDocs(currentUser.id, newChunks);
    setUserDocuments((prev) => [...newChunks, ...prev]);
    addLog(
      `Synchronized ${newChunks.length} documents to Firebase cloud vault.`,
      "SYSTEM",
    );
  };

  const handleRemoveDoc = async (id: string) => {
    if (!currentUser) return;
    try {
      await removeUserDoc(id, currentUser.id);
      setUserDocuments((prev) => prev.filter((doc) => doc.id !== id));
      addLog(
        `Document ${id.substring(0, 8)} removed from cloud storage.`,
        "SYSTEM",
      );
    } catch (err: any) {
      addLog(`Failed to remove document: ${err.message}`, "ERROR");
    }
  };

  const handleUpdateDoc = async (id: string, content: string) => {
    if (!currentUser) return;
    try {
      await updateUserDoc(id, content, currentUser.id);
      setUserDocuments((prev) =>
        prev.map((doc) => (doc.id === id ? { ...doc, content } : doc)),
      );
      addLog(
        `Document ${id.substring(0, 8)} updated in cloud storage.`,
        "SYSTEM",
      );
    } catch (err: any) {
      addLog(`Failed to update document: ${err.message}`, "ERROR");
    }
  };

  const handleAddManual = async (doc: DocumentChunk) => {
    if (!currentUser) return;
    await saveUserDocs(currentUser.id, [doc]);
    setUserDocuments((prev) => [doc, ...prev]);
  };

  const handleClearDocs = () => {
    // In a real app, you'd batch delete from Firestore
    setUserDocuments([]);
    addLog(
      "Database view cleared (Cloud data persists unless deleted manually).",
      "SYSTEM",
    );
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isProcessing) return;

    setPipelineState((prev) => ({
      ...prev,
      status: PipelineStatus.IDLE,
      query: input,
      retrievedChunks: [],
      filteredChunks: [],
      generatedAnswer: "",
      factCheck: null,
      logs: [],
    }));

    await runRAGPipeline(input, allDocuments, config, updateState, addLog);
  };

  const isProcessing =
    pipelineState.status !== PipelineStatus.IDLE &&
    pipelineState.status !== PipelineStatus.COMPLETE &&
    pipelineState.status !== PipelineStatus.ERROR;

  const updateAgentConfig = (
    agentKey: keyof Omit<PipelineConfig, "minConsistencyScore">,
    field: keyof AgentConfig,
    value: any,
  ) => {
    setConfig((prev) => ({
      ...prev,
      [agentKey]: {
        ...prev[agentKey],
        [field]: value,
      },
    }));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8">
      <KnowledgeBaseModal
        isOpen={isKBModalOpen}
        onClose={() => setIsKBModalOpen(false)}
        documents={currentUser ? userDocuments : []}
        onUpload={handleUpload}
        onRemove={handleRemoveDoc}
        onUpdate={handleUpdateDoc}
        onAddManual={handleAddManual}
        isGuest={!currentUser}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      <header className="max-w-7xl mx-auto mb-10 flex flex-col md:flex-row justify-between items-end border-b border-slate-800 pb-6 gap-6">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <div className="bg-cyan-500 w-2 h-8 rounded-full shadow-[0_0_10px_rgba(34,211,238,0.5)]"></div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-600">
              RAG Architect Cloud
            </h1>
          </div>
          <p className="text-slate-500 text-sm max-w-2xl leading-relaxed">
            Multi-agent RAG engine with Firebase-backed cloud persistence.
            Authenticate to sync your knowledge assets across the temporal
            containment zone.
          </p>
        </div>

        <div className="flex flex-col items-end gap-3 shrink-0">
          <div className="flex items-center gap-3">
            {currentUser ? (
              <div className="group flex items-center gap-4 bg-slate-900 border border-slate-800 rounded-full pl-2 pr-2 py-1.5 shadow-lg ring-1 ring-cyan-500/20">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-[10px] font-bold text-white shadow-inner">
                  {currentUser.name
                    .split(" ")
                    .map((n) => n[0])
                    .join("")}
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-slate-200">
                    {currentUser.name}
                  </span>
                  <span className="text-[9px] text-cyan-500 uppercase tracking-tighter">
                    Verified Identity
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-1.5 bg-slate-800 hover:bg-red-500/20 text-slate-500 hover:text-red-400 rounded-full transition-all"
                  title="Terminate Cloud Session"
                >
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
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"
                    />
                  </svg>
                </button>
              </div>
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="bg-slate-900 border border-slate-800 hover:border-cyan-500/50 text-slate-300 hover:text-cyan-400 px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest transition-all shadow-xl flex items-center gap-3 group"
              >
                <svg
                  className="w-4 h-4 text-slate-600 group-hover:text-cyan-500 transition-colors"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 11c0 2.21-1.79 4-4 4s-4-1.79-4-4 1.79-4 4-4 4 1.79 4 4zM16 7a2 2 0 110-4 2 2 0 010 4zM20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"
                  />
                </svg>
                Authorize Access
              </button>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div
                className={`w-1.5 h-1.5 rounded-full ${isProcessing ? "bg-cyan-500 animate-pulse shadow-[0_0_5px_cyan]" : "bg-green-500 shadow-[0_0_5px_green]"}`}
              ></div>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Cloud {isProcessing ? "Active" : "Standby"}
              </span>
            </div>

            <button
              onClick={() => setShowSettings(!showSettings)}
              className="text-[10px] font-bold uppercase tracking-widest text-slate-500 hover:text-cyan-400 transition-colors"
            >
              System Config
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-6">
          {showSettings && (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 animate-in slide-in-from-top-4 duration-500 backdrop-blur-sm shadow-2xl">
              <div className="flex justify-between items-center mb-8 border-b border-slate-800/50 pb-4">
                <h2 className="text-sm font-bold text-cyan-400 uppercase tracking-widest">
                  Orchestration Parameters
                </h2>
                <div className="flex items-center gap-4">
                  <div className="flex flex-col items-end">
                    <span className="text-[10px] text-slate-500 uppercase font-bold tracking-tighter mb-1">
                      Consistency Threshold
                    </span>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="0.1"
                        max="1.0"
                        step="0.05"
                        value={config.minConsistencyScore}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            minConsistencyScore: parseFloat(e.target.value),
                          }))
                        }
                        className="w-40 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                      />
                      <span className="text-xs font-mono text-cyan-400">
                        {config.minConsistencyScore.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {[
                  {
                    key: "relevanceAgent",
                    label: "Relevance Filter",
                    hint: "Filter irrelevant context chunks...",
                  },
                  {
                    key: "generatorAgent",
                    label: "Synthesizer",
                    hint: "Craft grounded responses...",
                  },
                  {
                    key: "factCheckAgent",
                    label: "Audit Agent",
                    hint: "Verify against source documents...",
                  },
                ].map((agent) => (
                  <div key={agent.key} className="space-y-4">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      {agent.label}
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[9px] text-slate-600 uppercase block font-bold">
                          Temperature
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="1"
                          step="0.1"
                          value={(config as any)[agent.key].temperature}
                          onChange={(e) =>
                            updateAgentConfig(
                              agent.key as any,
                              "temperature",
                              parseFloat(e.target.value),
                            )
                          }
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-xs text-white focus:border-cyan-500 outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] text-slate-600 uppercase block font-bold">
                          Max Tokens
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="2048"
                          step="1"
                          value={(config as any)[agent.key].maxOutputTokens}
                          onChange={(e) =>
                            updateAgentConfig(
                              agent.key as any,
                              "maxOutputTokens",
                              parseInt(e.target.value),
                            )
                          }
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-xs text-white focus:border-cyan-500 outline-none"
                        />
                      </div>
                    </div>
                    <textarea
                      placeholder={`Custom Instructions: ${agent.hint}`}
                      value={(config as any)[agent.key].systemInstruction}
                      onChange={(e) =>
                        updateAgentConfig(
                          agent.key as any,
                          "systemInstruction",
                          e.target.value,
                        )
                      }
                      className="w-full h-24 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-[10px] text-slate-400 focus:border-cyan-500 outline-none resize-none leading-relaxed"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-slate-900 border border-slate-800 p-1.5 rounded-2xl shadow-2xl focus-within:ring-2 ring-cyan-500/20 transition-all">
            <form
              onSubmit={handleSearch}
              className="relative flex items-center"
            >
              <div className="pl-5 text-slate-600">
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
              </div>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Submit inquiry to the knowledge engine..."
                className="w-full bg-transparent text-slate-100 px-4 py-4 focus:outline-none placeholder-slate-700 font-medium text-lg"
                disabled={isProcessing}
              />
              <button
                type="submit"
                disabled={isProcessing || !input.trim()}
                className={`mr-2 px-8 py-3 rounded-xl font-bold text-xs uppercase tracking-widest transition-all
                  ${
                    isProcessing || !input.trim()
                      ? "bg-slate-800 text-slate-600 cursor-not-allowed"
                      : "bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg shadow-cyan-900/30"
                  }
                `}
              >
                {isProcessing ? "Analyzing..." : "Execute"}
              </button>
            </form>
          </div>

          {pipelineState.status === PipelineStatus.IDLE && (
            <div className="flex flex-wrap gap-3">
              {INITIAL_SUGGESTIONS.map((s, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setInput(s);
                  }}
                  className="text-[11px] font-bold bg-slate-900/50 hover:bg-slate-800 text-slate-500 hover:text-cyan-400 px-4 py-2 rounded-full border border-slate-800 transition-all uppercase tracking-tighter"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-8 backdrop-blur-sm">
            <PipelineVisualizer status={pipelineState.status} />
            <ResultCard state={pipelineState} />
            <ContextViewer
              chunks={pipelineState.retrievedChunks}
              status={pipelineState.status}
            />
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col gap-8 h-[calc(100vh-14rem)] sticky top-8">
          <div className="flex-1 min-h-0 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <KnowledgeBaseViewer
              documents={currentUser ? userDocuments : []}
              inbuiltDocs={KNOWLEDGE_BASE.documents}
              onUpload={handleUpload}
              onRemove={handleRemoveDoc}
              onUpdate={handleUpdateDoc}
              onClear={handleClearDocs}
              onOpenManage={() => setIsKBModalOpen(true)}
              isGuest={!currentUser}
            />
          </div>
          <div className="flex-1 min-h-0 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <LogPanel logs={pipelineState.logs} />
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
