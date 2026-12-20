import { useMutation } from "./useMutation";
import React, { useState } from "react";
import { DocumentChunk } from "../types";
import DocumentUploader from "./DocumentUploader";

interface Props {
  documents: DocumentChunk[]; // User docs
  inbuiltDocs: DocumentChunk[];
  onUpload: (chunks: DocumentChunk[]) => Promise<void>;
  onRemove: (id: string) => Promise<boolean>;
  onUpdate: (id: string, content: string, original: string) => Promise<void>;
  hidden: boolean;
  onClear: () => void;
  onOpenManage: () => void;
  isGuest: boolean;
}

const KnowledgeBaseViewer: React.FC<Props> = ({
  documents,
  inbuiltDocs,
  onUpload,
  onRemove,
  onUpdate,
  hidden,
  onClear,
  onOpenManage,
  isGuest,
}) => {
  const { pending, message, attempt } = useMutation();
  const [original, setOriginal] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");

  const startEditing = (doc: DocumentChunk) => {
    setOriginal(doc.content);
    setEditingId(doc.id);
    setEditContent(doc.content);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditContent("");
  };

  const saveEditing = (id: string) =>
    attempt(async () => {
      await onUpdate(id, editContent, original);
      cancelEditing();
    });
  const displayDocs = [...documents, ...inbuiltDocs].slice(0, 10);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 h-full overflow-hidden flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <button
          onClick={onOpenManage}
          className="group flex flex-col items-start transition-all hover:opacity-80"
        >
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2 group-hover:text-cyan-400">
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
                  d="M4 7v10c0 2.21 1.79 4 4 4h9a1 1 0 001-1V4a1 1 0 00-1-1H8a4 4 0 00-4 4z"
                />
              </svg>
              {isGuest ? "Static Knowledge" : "Active Repository"}
            </h2>
            <svg
              className="w-3 h-3 text-slate-600 group-hover:text-cyan-600 transition-colors"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
          </div>
          <span className="text-[10px] text-slate-600 font-bold uppercase tracking-tighter">
            {isGuest ? "Guest Access Mode" : "Orchestrate Database"}
          </span>
        </button>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">
            {inbuiltDocs.length + documents.length} Units
          </span>
          {!isGuest && documents.length > 0 && (
            <button
              onClick={onClear}
              className="text-[10px] text-red-400 hover:text-red-300 underline"
            >
              {hidden ? "Include personal" : "Hide personal"}
            </button>
          )}
        </div>
      </div>

      {message && (
        <p role="alert" className="text-red-300 text-xs">
          {message}
        </p>
      )}
      {!isGuest ? (
        <DocumentUploader onUpload={onUpload} />
      ) : (
        <div className="bg-slate-800/50 border border-slate-700/50 rounded p-3 mb-4 text-[10px] text-slate-400 leading-tight">
          Login to upload custom documentation and manage your persistent
          knowledge base.
        </div>
      )}

      <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
        {displayDocs.map((doc) => {
          const isInbuilt = inbuiltDocs.some((idoc) => idoc.id === doc.id);
          return (
            <div
              key={doc.id}
              className={`group bg-slate-800/50 hover:bg-slate-800 p-3 rounded border transition-all cursor-default relative
              ${isInbuilt ? "border-slate-700/50" : "border-cyan-900/30"}
            `}
            >
              <div className="flex justify-between items-center mb-1">
                <span
                  className={`text-xs font-mono truncate max-w-[120px] ${isInbuilt ? "text-slate-500" : "text-cyan-500"}`}
                  title={doc.id}
                >
                  {doc.id}
                </span>
                <div className="flex items-center gap-1">
                  <span
                    className="text-[10px] text-slate-500 uppercase truncate max-w-[60px]"
                    title={doc.source}
                  >
                    {doc.source}
                  </span>
                  {!isInbuilt && !isGuest && editingId !== doc.id && (
                    <>
                      <button
                        disabled={pending || editingId !== null}
                        onClick={() => startEditing(doc)}
                        className="opacity-80 group-hover:opacity-100 p-1 text-slate-500 hover:text-cyan-400 transition-all hover:bg-cyan-400/10 rounded"
                        title="Edit this chunk"
                      >
                        <svg
                          className="w-3.5 h-3.5"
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
                      </button>
                      <button
                        disabled={pending}
                        onClick={() =>
                          attempt(async () => {
                            await onRemove(doc.id);
                          })
                        }
                        className="opacity-80 group-hover:opacity-100 p-1 text-slate-500 hover:text-red-400 transition-all hover:bg-red-400/10 rounded"
                        title="Remove this chunk"
                      >
                        <svg
                          className="w-3.5 h-3.5"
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
                      </button>
                    </>
                  )}
                </div>
              </div>

              {editingId === doc.id ? (
                <div className="space-y-2">
                  <textarea
                    disabled={pending}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full h-32 bg-slate-950 border border-cyan-900/50 rounded p-2 text-xs text-slate-200 outline-none focus:border-cyan-500"
                    autoFocus
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={cancelEditing}
                      className="text-[10px] text-slate-500 hover:text-slate-300 font-bold uppercase"
                    >
                      Cancel
                    </button>
                    <button
                      disabled={pending}
                      onClick={() => saveEditing(doc.id)}
                      className="text-[10px] text-cyan-400 hover:text-cyan-300 font-bold uppercase"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <p
                  className={`text-xs leading-relaxed group-hover:text-slate-200 line-clamp-4 ${isInbuilt ? "text-slate-400" : "text-slate-300"}`}
                >
                  {doc.content}
                </p>
              )}
            </div>
          );
        })}
        {documents.length + inbuiltDocs.length > 10 && (
          <button
            onClick={onOpenManage}
            className="w-full py-3 border border-dashed border-slate-800 rounded text-[10px] text-slate-600 uppercase font-bold hover:bg-slate-800/50 hover:text-slate-400 transition-all"
          >
            + {documents.length + inbuiltDocs.length - 10} more units in
            repository
          </button>
        )}
      </div>
    </div>
  );
};

export default KnowledgeBaseViewer;
