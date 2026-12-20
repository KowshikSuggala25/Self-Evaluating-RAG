import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { splitText } from "../services/evidence";
import React, { useRef, useState } from "react";

import { DocumentChunk } from "../types";
import { extractTextFromImage } from "../services/gemini";

interface Props {
  onUpload: (chunks: DocumentChunk[]) => Promise<void>;
}

const DocumentUploader: React.FC<Props> = ({ onUpload }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");

  /**
   * Refactored Chunking Strategy:
   * Uses a sentence-aware sliding window with overlap.
   * This ensures chunks are roughly the same size while preserving semantic boundaries.
   */
  const chunkText = (text: string, source: string): DocumentChunk[] => {
    const MAX_CHUNK_SIZE = 800; // Characters
    const CHUNK_OVERLAP = 150; // Characters

    // Keep line boundaries and decimals intact for source matching.
    const sentences = splitText(text).flatMap(
      (line) => line.match(/.{1,800}/gu) ?? [],
    );

    const chunks: DocumentChunk[] = [];
    let currentChunkSentences: string[] = [];
    let currentChunkLength = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i].trim();
      if (!sentence) continue;

      currentChunkSentences.push(sentence);
      currentChunkLength += sentence.length + 1; // +1 for space

      if (currentChunkLength >= MAX_CHUNK_SIZE || i === sentences.length - 1) {
        // Create chunk
        const content = currentChunkSentences.join("\n");
        chunks.push({
          id: crypto.randomUUID(),
          source: source,
          content: content,
          similarityScore: 0,
        });

        // Handle overlap for next chunk
        // We find how many sentences from the end of current chunk fit into CHUNK_OVERLAP
        let overlapBuffer: string[] = [];
        let overlapLength = 0;

        for (let j = currentChunkSentences.length - 1; j >= 0; j--) {
          const s = currentChunkSentences[j];
          if (overlapLength + s.length <= CHUNK_OVERLAP) {
            overlapBuffer.unshift(s);
            overlapLength += s.length + 1;
          } else {
            break;
          }
        }

        // Reset for next iteration
        currentChunkSentences = overlapBuffer;
        currentChunkLength = overlapLength;
      }
    }

    return chunks;
  };

  const readPdf = async (file: File): Promise<string> => {
    const arrayBuffer = await file.arrayBuffer();
    const pdfjsLib = await import("pdfjs-dist");
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    try {
      let fullText = "";

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item: any) => item.str)
          .join(" ");
        if (pageText.trim()) fullText += `[Page ${i}] ${pageText}\n\n`;
      }
      return fullText;
    } finally {
      await pdf.destroy();
    }
  };

  const readDocx = async (file: File): Promise<string> => {
    const arrayBuffer = await file.arrayBuffer();
    const { default: mammoth } = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer });
    return result.value;
  };

  const readImage = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const base64 = e.target?.result as string;
          const text = await extractTextFromImage(base64, file.type);
          resolve(text);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error("Image read failed."));
      reader.onabort = () => reject(new Error("Image read cancelled."));
      reader.readAsDataURL(file);
    });
  };

  async function processFile(file: File) {
    setProgress("Reading " + file.name);
    let text: string;
    if (/\.pdf$/i.test(file.name)) text = await readPdf(file);
    else if (/\.docx$/i.test(file.name)) text = await readDocx(file);
    else if (/\.(jpe?g|png|webp)$/i.test(file.name))
      text = await readImage(file);
    else if (/\.(txt|md|json|csv)$/i.test(file.name)) text = await file.text();
    else throw new Error("Unsupported format.");
    if (!text.trim())
      throw new Error("No readable text. Scans and images may require OCR.");
    return chunkText(text, file.name);
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length || isUploading) return;
    setIsUploading(true);
    setError("");
    let current = "";
    try {
      const chunks: DocumentChunk[] = [];
      for (const file of files) {
        current = file.name + " — ";
        for (const chunk of await processFile(file)) chunks.push(chunk);
      }
      current = "";
      setProgress("Saving…");
      await onUpload(chunks);
    } catch (err) {
      setError(
        current + (err instanceof Error ? err.message : "Upload failed."),
      );
    } finally {
      setIsUploading(false);
      setProgress("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="mb-4">
      {error && (
        <p role="alert" className="text-xs text-red-300">
          {error}
        </p>
      )}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept={import.meta.env.VITE_LOCAL_EXCERPTS === "true" ? ".txt,.md,.json,.csv,.pdf,.docx" : ".txt,.md,.json,.csv,.pdf,.docx,.png,.jpg,.jpeg,.webp"}
        multiple
        className="hidden"
      />
      <button
        onClick={() => fileInputRef.current?.click()}
        disabled={isUploading}
        className="w-full py-4 px-4 border-2 border-dashed border-slate-700 rounded-lg text-slate-400 hover:text-cyan-400 hover:border-cyan-500/50 hover:bg-slate-800/50 transition-all flex flex-col items-center justify-center gap-2 group relative overflow-hidden"
      >
        {isUploading ? (
          <div className="flex flex-col items-center">
            <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin mb-2"></div>
            <span className="text-xs animate-pulse text-cyan-500">
              {progress || "Uploading..."}
            </span>
          </div>
        ) : (
          <>
            <svg
              className="w-6 h-6 group-hover:scale-110 transition-transform mb-1"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
              />
            </svg>
            <div className="text-center">
              <span className="font-semibold text-sm block">
                Upload Documents
              </span>
              <span className="text-[10px] text-slate-500 block mt-1">
                {import.meta.env.VITE_LOCAL_EXCERPTS === "true" ? "PDF, DOCX, TXT, MD, CSV, JSON" : "PDF, DOCX, Images (OCR), TXT, MD, CSV, JSON"}
              </span>
            </div>
          </>
        )}
      </button>
    </div>
  );
};

export default DocumentUploader;
