import React, {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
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
import { logout, observeSession } from "./services/auth";
import { saveUserDocs, watchDocs, changeDoc } from "./services/db";
import { auth, configured } from "./services/firebase";
import PipelineVisualizer from "./components/PipelineVisualizer";
import KnowledgeBaseViewer from "./components/KnowledgeBaseViewer";
import LogPanel from "./components/LogPanel";
import ResultCard from "./components/ResultCard";
import ContextViewer from "./components/ContextViewer";
import KnowledgeBaseModal from "./components/KnowledgeBaseModal";
import AuthModal from "./components/AuthModal";

const CONFIG_STORAGE_KEY = "rag_pipeline_config";

const DEFAULT_CONFIG: PipelineConfig = {
  minConsistencyScore: 0.8,
  relevanceAgent: {
    temperature: 0.1,
    maxOutputTokens: 256,
    systemInstruction: "",
  },
  generatorAgent: {
    temperature: 0.1,
    maxOutputTokens: 512,
    systemInstruction: "",
  },
  factCheckAgent: {
    temperature: 0.0,
    maxOutputTokens: 512,
    systemInstruction: "",
  },
};

function loadStoredConfig(key: string): PipelineConfig {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "{}");
    const number = (n: unknown, min: number, max: number, fallback: number) =>
      typeof n === "number" && Number.isFinite(n) && n >= min && n <= max
        ? n
        : fallback;
    function agent(
      name: "generatorAgent" | "factCheckAgent" | "relevanceAgent",
    ) {
      const x = parsed[name] || {},
        base = DEFAULT_CONFIG[name];
      return {
        temperature: number(x.temperature, 0, 1, base.temperature),
        maxOutputTokens: Math.round(
          number(x.maxOutputTokens, 1, 2048, base.maxOutputTokens!),
        ),
        systemInstruction:
          typeof x.systemInstruction === "string"
            ? x.systemInstruction.slice(0, 4000)
            : "",
      };
    }
    return {
      minConsistencyScore: number(
        parsed.minConsistencyScore,
        0.1,
        1,
        DEFAULT_CONFIG.minConsistencyScore,
      ),
      generatorAgent: agent("generatorAgent"),
      factCheckAgent: agent("factCheckAgent"),
      relevanceAgent: agent("relevanceAgent"),
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

const App: React.FC = () => {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [login, setLogin] = useState(false);
  useEffect(() => observeSession(setUser), []);
  if (user === undefined)
    return (
      <p role="status" className="p-8">
        Restoring session…
      </p>
    );
  return (
    <>
      {login && <AuthModal isOpen onClose={() => setLogin(false)} />}
      <Workspace
        key={user ? "user:" + user.id : "guest"}
        currentUser={user}
        openLogin={() => setLogin(true)}
      />
    </>
  );
};

function Workspace({
  currentUser,
  openLogin,
}: {
  currentUser: User | null;
  openLogin: () => void;
}) {
  const configKey =
    CONFIG_STORAGE_KEY + (currentUser ? ":user:" + currentUser.id : ":guest");
  const [error, setError] = useState("");
  const [sync, setSync] = useState(currentUser ? "Loading" : "Guest");
  const [retry, setRetry] = useState(0);
  const [hidden, setHidden] = useState(false);
  const version = useRef(0);
  const busy = useRef(false);
  const [userDocuments, setUserDocuments] = useState<DocumentChunk[]>([]);
  const [isKBModalOpen, setIsKBModalOpen] = useState(false);

  const [config, setConfig] = useState<PipelineConfig>(() =>
    loadStoredConfig(configKey),
  );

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

  const allDocuments = useMemo(
    () =>
      currentUser ? (hidden ? [] : userDocuments) : KNOWLEDGE_BASE.documents,
    [currentUser, userDocuments, hidden],
  );
  const invalidate = useCallback(() => {
    version.current++;
    setPipelineState({
      status: PipelineStatus.IDLE,
      query: "",
      retrievedChunks: [],
      filteredChunks: [],
      generatedAnswer: "",
      factCheck: null,
      logs: [],
    });
  }, []);
  useEffect(() => {
    let alive = true;
    const stop =
      currentUser &&
      watchDocs(
        currentUser.id,
        (docs, cached) => {
          if (!alive) return;
          setUserDocuments((old) =>
            old.length === docs.length &&
            old.every(
              (d, i) =>
                d.id === docs[i].id &&
                d.source === docs[i].source &&
                d.content === docs[i].content,
            )
              ? old
              : docs,
          );
          setSync(cached ? "Cached" : "Synced");
        },
        () => {
          if (!alive) return;
          setUserDocuments([]);
          setSync("Sync failed");
        },
      );
    return () => {
      alive = false;
      version.current++;
      stop?.();
    };
  }, [currentUser?.id, retry]);
  useEffect(() => {
    invalidate();
  }, [allDocuments, invalidate]);
  useEffect(() => {
    try {
      localStorage.setItem(configKey, JSON.stringify(config));
    } catch {
      setError("Settings cannot be saved on this device.");
    }
  }, [config, configKey]);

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

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      setError("Sign out failed. Please retry.");
    }
  };
  async function write(action: (uid: string) => Promise<void>) {
    if (!currentUser) throw new Error("Please sign in.");
    if (busy.current)
      throw new Error("A save is already pending. Please wait.");
    if (sync !== "Synced" || !navigator.onLine)
      throw new Error("Wait for cloud sync before changing documents.");
    busy.current = true;
    try {
      await action(currentUser.id);
    } finally {
      busy.current = false;
    }
  }
  const handleUpload = async (chunks: DocumentChunk[]) => {
    const keys = new Set(
      userDocuments.map((d) => JSON.stringify([d.source, d.content])),
    );
    const unique = chunks.filter((d) => {
      const key = JSON.stringify([d.source, d.content]);
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    });
    if (!unique.length) throw new Error("These entries already exist.");
    await write((uid) => saveUserDocs(uid, unique));
    setHidden(false);
  };
  const handleRemoveDoc = async (id: string) => {
    const doc = userDocuments.find((d) => d.id === id);
    if (!doc) throw new Error("Entry no longer exists.");
    if (
      !window.confirm("Permanently delete this entry from " + doc.source + "?")
    )
      return false;
    await write((uid) => changeDoc(uid, id, doc.content, null));
    return true;
  };
  const handleUpdateDoc = (id: string, content: string, original: string) =>
    write((uid) => changeDoc(uid, id, original, content));
  const handleAddManual = (doc: DocumentChunk) => handleUpload([doc]);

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

    const run = ++version.current;
    await runRAGPipeline(
      input.trim(),
      allDocuments,
      config,
      (partial) => {
        if (version.current === run) updateState(partial);
      },
      (...args) => {
        if (version.current === run) addLog(...args);
      },
      () =>
        version.current === run && auth?.currentUser?.uid === currentUser?.id,
    );
  };

  const isProcessing =
    sync === "Loading" ||
    (pipelineState.status !== PipelineStatus.IDLE &&
      pipelineState.status !== PipelineStatus.COMPLETE &&
      pipelineState.status !== PipelineStatus.ERROR);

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
        documents={currentUser ? userDocuments : KNOWLEDGE_BASE.documents}
        onUpload={handleUpload}
        onRemove={handleRemoveDoc}
        onUpdate={handleUpdateDoc}
        onAddManual={handleAddManual}
        isGuest={!currentUser}
      />

      {error && (
        <div role="alert">
          {error} <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      {sync === "Sync failed" && (
        <div role="alert">
          Could not load your documents. Retry before searching.{" "}
          <button
            className="underline"
            onClick={() => {
              setSync("Loading");
              setRetry((r) => r + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {hidden && (
        <p role="status">
          Personal documents are excluded from search.{" "}
          <button className="underline" onClick={() => setHidden(false)}>
            Include them
          </button>
        </p>
      )}
      <header className="max-w-7xl mx-auto mb-10 flex flex-col md:flex-row justify-between items-end border-b border-slate-800 pb-6 gap-6">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <div className="bg-cyan-500 w-2 h-8 rounded-full shadow-[0_0_10px_rgba(34,211,238,0.5)]"></div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-blue-600">
              RAG Architect Cloud
            </h1>
          </div>
          <p className="text-slate-500 text-sm max-w-2xl leading-relaxed">
            {currentUser
              ? import.meta.env.VITE_LOCAL_EXCERPTS === "true" ? "Answers come only from your files and their filenames. The first search downloads roughly 200 MB of language models to your browser." : "Personal documents sync with Firebase. Queries and relevant passages may be sent to Gemini."
              : "Ask a question about the sample documents. Guest searches use a local model and sample files only."}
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
                    Signed in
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
                onClick={openLogin}
                disabled={!configured}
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
                {configured
                  ? "Authorize Access"
                  : "Guest mode • Firebase unavailable"}
              </button>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div
                className={`w-1.5 h-1.5 rounded-full ${isProcessing ? "bg-cyan-500 animate-pulse shadow-[0_0_5px_cyan]" : "bg-green-500 shadow-[0_0_5px_green]"}`}
              ></div>
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                {sync}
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
                      maxLength={4000}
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
                aria-label="Ask a question"
                maxLength={4000}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Submit inquiry to the knowledge engine..."
                className="min-w-0 w-full bg-transparent text-slate-100 px-4 py-4 focus:outline-none placeholder-slate-700 font-medium text-lg"
                disabled={isProcessing}
              />
              <button
                type="submit"
                disabled={isProcessing || !input.trim()}
                className={`mr-2 px-3 md:px-8 py-3 rounded-xl font-bold text-xs uppercase tracking-widest transition-all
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

          {!currentUser && pipelineState.status === PipelineStatus.IDLE && (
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

        <div className="lg:col-span-4 flex flex-col gap-8 h-[52rem] lg:h-[max(38rem,calc(100vh-14rem))] lg:sticky top-8">
          <div className="flex-1 min-h-0 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <KnowledgeBaseViewer
              documents={currentUser ? userDocuments : []}
              inbuiltDocs={currentUser ? [] : KNOWLEDGE_BASE.documents}
              onUpload={handleUpload}
              onRemove={handleRemoveDoc}
              onUpdate={handleUpdateDoc}
              onClear={() => setHidden((v) => !v)}
              hidden={hidden}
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
}

export default App;
