import { useMutation } from "./useMutation";
import React, { useState, useMemo } from "react";
import { DocumentChunk } from "../types";
import DocumentUploader from "./DocumentUploader";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  documents: DocumentChunk[]; // User docs (for manage)
  onUpload: (chunks: DocumentChunk[]) => Promise<void>;
  onRemove: (id: string) => Promise<boolean>;
  onUpdate: (id: string, content: string, original: string) => Promise<void>;
  onAddManual: (doc: DocumentChunk) => Promise<void>;
  isGuest: boolean;
}

const KnowledgeBaseModal: React.FC<Props> = ({
  isOpen,
  onClose,
  documents,
  onUpload,
  onRemove,
  onUpdate,
  onAddManual,
  isGuest,
}) => {
  const { pending, message, attempt } = useMutation();
  const [original, setOriginal] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editBuffer, setEditBuffer] = useState("");
  const [isAddingNew, setIsAddingNew] = useState(false);

  const [newDoc, setNewDoc] = useState({ source: "Manual Entry", content: "" });

  const filteredDocs = useMemo(() => {
    return documents.filter(
      (doc) =>
        doc.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
        doc.source.toLowerCase().includes(searchTerm.toLowerCase()) ||
        doc.id.toLowerCase().includes(searchTerm.toLowerCase()),
    );
  }, [documents, searchTerm]);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedId),
    [documents, selectedId],
  );

  if (!isOpen) return null;

  const handleStartEdit = () => {
    if (selectedDoc && !isGuest) {
      setOriginal(selectedDoc.content);
      setEditBuffer(selectedDoc.content);
      setIsEditing(true);
    }
  };

  const handleSaveEdit = () =>
    attempt(async () => {
      if (!selectedId || isGuest) return;
      await onUpdate(selectedId, editBuffer, original);
      setIsEditing(false);
    });
  const handleCreateNew = () =>
    attempt(async () => {
      if (isGuest) return;
      const id = crypto.randomUUID();
      await onAddManual({ ...newDoc, id });
      setNewDoc({ source: "Manual Entry", content: "" });
      setIsAddingNew(false);
      setSelectedId(id);
      setSearchTerm("");
    });
  const leave = () =>
    !pending &&
    (!(
      (isEditing && editBuffer !== original) ||
      (isAddingNew && newDoc.content.trim())
    ) ||
      window.confirm("Discard unsaved changes?"));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-8 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl w-full max-w-6xl h-full flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded bg-cyan-500/10 flex items-center justify-center text-cyan-400">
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
                  d="M4 7v10c0 2.21 1.79 4 4 4h9a1 1 0 001-1V4a1 1 0 00-1-1H8a4 4 0 00-4 4z"
                />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                {isGuest ? "Static Library" : "Personal Knowledge Engine"}
              </h2>
              <p className="text-xs text-slate-500 uppercase tracking-tighter">
                {isGuest
                  ? "Browse inbuilt documents only"
                  : "Modify and Manage Persistent Units"}
              </p>
            </div>
          </div>
          <button
            aria-label="Close library"
            onClick={() => {
              if (leave()) {
                setIsAddingNew(false);
                setIsEditing(false);
                setNewDoc({ source: "Manual Entry", content: "" });
                onClose();
              }
            }}
            className="p-2 text-slate-500 hover:text-white hover:bg-slate-800 rounded-full transition-all"
          >
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {message && (
          <p role="alert" className="p-2 text-red-300">
            {message}
          </p>
        )}
        {pending && <p role="status">Saving…</p>}
        <div
          inert={pending}
          className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden"
        >
          {/* Left Panel: Search & List */}
          <div className="h-2/5 md:h-auto overflow-y-auto w-full md:w-80 lg:w-96 border-r border-slate-800 flex flex-col bg-slate-900/30">
            {isGuest ? (
              <div className="p-6 text-center">
                <p className="text-xs text-slate-500 italic">
                  Management is restricted to logged-in users. Authenticate to
                  unlock persistent storage.
                </p>
              </div>
            ) : (
              <div className="p-4 space-y-4 border-b border-slate-800">
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Search repository..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2 pl-9 pr-4 text-xs text-slate-200 focus:border-cyan-500 outline-none transition-all"
                  />
                  <svg
                    className="w-4 h-4 text-slate-600 absolute left-3 top-2.5"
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
                <button
                  onClick={() => {
                    if (!leave()) return;
                    setIsEditing(false);
                    setIsAddingNew(true);
                    setSelectedId(null);
                  }}
                  className="w-full py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold rounded shadow-lg shadow-cyan-900/20 transition-all flex items-center justify-center gap-2"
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
                      d="M12 4v16m8-8H4"
                    />
                  </svg>
                  Create Manual Entry
                </button>
                <DocumentUploader onUpload={onUpload} />
              </div>
            )}

            <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
              {filteredDocs.map((doc) => (
                <button
                  key={doc.id}
                  onClick={() => {
                    if (!leave()) return;
                    setNewDoc({ source: "Manual Entry", content: "" });
                    setSelectedId(doc.id);
                    setIsAddingNew(false);
                    setIsEditing(false);
                  }}
                  className={`w-full text-left p-3 rounded-lg border transition-all flex flex-col gap-1
                    ${
                      selectedId === doc.id
                        ? "bg-cyan-500/10 border-cyan-500/50 ring-1 ring-cyan-500/20"
                        : "bg-slate-800/20 border-slate-800/50 hover:bg-slate-800/40 hover:border-slate-700"
                    }
                  `}
                >
                  <div className="flex justify-between items-center">
                    <span
                      className={`text-[10px] font-mono tracking-tighter ${selectedId === doc.id ? "text-cyan-400" : "text-slate-500"}`}
                    >
                      {doc.id}
                    </span>
                    <span className="text-[9px] uppercase font-bold text-slate-600 truncate max-w-[100px]">
                      {doc.source}
                    </span>
                  </div>
                  <p
                    className={`text-xs line-clamp-2 ${selectedId === doc.id ? "text-slate-200" : "text-slate-400"}`}
                  >
                    {doc.content}
                  </p>
                </button>
              ))}
              {filteredDocs.length === 0 && !isGuest && (
                <div className="text-center py-12 text-slate-600 italic text-xs">
                  {searchTerm
                    ? `No matches found for "${searchTerm}"`
                    : "Your database is empty."}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Preview/Edit */}
          <div className="flex-1 min-w-0 overflow-auto flex flex-col bg-slate-950/20 relative">
            {isAddingNew && !isGuest ? (
              <div className="flex-1 p-8 max-w-3xl mx-auto w-full space-y-6 animate-in slide-in-from-right-4 duration-300">
                <div className="border-b border-slate-800 pb-4">
                  <h3 className="text-xl font-bold text-cyan-400">
                    New Knowledge Unit
                  </h3>
                  <p className="text-sm text-slate-500">
                    Manually append a new fact or documentation string to the
                    repository.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                      Document Source
                    </label>
                    <input
                      type="text"
                      value={newDoc.source}
                      onChange={(e) =>
                        setNewDoc((prev) => ({
                          ...prev,
                          source: e.target.value,
                        }))
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-3 text-slate-200 focus:border-cyan-500 outline-none"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                      Content Body
                    </label>
                    <textarea
                      value={newDoc.content}
                      onChange={(e) =>
                        setNewDoc((prev) => ({
                          ...prev,
                          content: e.target.value,
                        }))
                      }
                      className="w-full h-64 bg-slate-900 border border-slate-800 rounded-lg p-4 text-slate-200 focus:border-cyan-500 outline-none resize-none font-serif leading-relaxed"
                      placeholder="Enter semantic content here..."
                    />
                  </div>
                  <div className="flex justify-end gap-3 pt-4">
                    <button
                      onClick={() => {
                        setNewDoc({ source: "Manual Entry", content: "" });
                        setIsAddingNew(false);
                      }}
                      className="px-6 py-2 text-slate-400 hover:text-white font-bold text-xs uppercase"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleCreateNew}
                      className="px-8 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs uppercase rounded"
                    >
                      Store in Database
                    </button>
                  </div>
                </div>
              </div>
            ) : selectedDoc ? (
              <div className="flex-1 flex flex-col p-8 animate-in fade-in duration-500">
                <div className="flex justify-between items-start mb-8">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="bg-cyan-500/10 text-cyan-400 text-[10px] font-mono px-2 py-0.5 rounded border border-cyan-500/20">
                        {selectedDoc.id}
                      </span>
                      <span className="text-slate-500 text-xs font-bold uppercase tracking-widest">
                        {selectedDoc.source}
                      </span>
                    </div>
                    <h3 className="text-2xl font-bold text-slate-100">
                      Document Preview
                    </h3>
                  </div>

                  {!isGuest && (
                    <div className="flex gap-2">
                      {!isEditing ? (
                        <>
                          <button
                            onClick={handleStartEdit}
                            className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded border border-slate-700 transition-all"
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
                                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                              />
                            </svg>
                            Edit
                          </button>
                          <button
                            onClick={() =>
                              attempt(async () => {
                                if (await onRemove(selectedDoc.id))
                                  setSelectedId(null);
                              })
                            }
                            className="flex items-center gap-2 px-4 py-2 bg-red-900/10 hover:bg-red-900/20 text-red-400 text-xs font-bold rounded border border-red-900/30 transition-all"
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
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                              />
                            </svg>
                            Delete
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => setIsEditing(false)}
                            className="px-4 py-2 text-slate-500 hover:text-white text-xs font-bold uppercase"
                          >
                            Discard
                          </button>
                          <button
                            onClick={handleSaveEdit}
                            className="px-6 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold rounded uppercase"
                          >
                            Commit
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex-1 bg-slate-900/50 border border-slate-800 rounded-xl p-8 shadow-inner overflow-hidden">
                  {isEditing ? (
                    <textarea
                      value={editBuffer}
                      onChange={(e) => setEditBuffer(e.target.value)}
                      className="w-full h-full bg-transparent text-slate-200 font-serif text-lg leading-relaxed outline-none resize-none"
                      autoFocus
                    />
                  ) : (
                    <div className="h-full overflow-y-auto custom-scrollbar prose prose-invert max-w-none">
                      <p className="text-slate-300 font-serif text-xl leading-relaxed whitespace-pre-wrap">
                        {selectedDoc.content}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-12 opacity-30">
                <div className="w-24 h-24 rounded-full border-2 border-dashed border-slate-700 flex items-center justify-center mb-6">
                  <svg
                    className="w-12 h-12 text-slate-700"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18 18.246 18.523 16.5 18.523c-1.746 0-3.332-.477-4.5-1.253"
                    />
                  </svg>
                </div>
                <h3 className="text-xl font-bold text-slate-500 mb-2">
                  No Document Selected
                </h3>
                <p className="text-sm max-w-xs">
                  {isGuest
                    ? "Login to view and manage your own documents."
                    : "Select a document from the list to view its contents."}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default KnowledgeBaseModal;
