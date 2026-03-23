import React, { useRef, useState, useEffect } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import mammoth from 'mammoth';
import { DocumentChunk } from '../types';
import { extractTextFromImage } from '../services/gemini';

// Initialize PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://esm.sh/pdfjs-dist@4.0.379/build/pdf.worker.min.mjs`;

interface Props {
  onUpload: (chunks: DocumentChunk[]) => void;
}

const DocumentUploader: React.FC<Props> = ({ onUpload }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState("");

  /**
   * Refactored Chunking Strategy:
   * Uses a sentence-aware sliding window with overlap.
   * This ensures chunks are roughly the same size while preserving semantic boundaries.
   */
  const chunkText = (text: string, source: string): DocumentChunk[] => {
    const MAX_CHUNK_SIZE = 800; // Characters
    const CHUNK_OVERLAP = 150;  // Characters
    
    // Normalize whitespace
    const cleanText = text.replace(/\s+/g, ' ').trim();
    
    // Split into sentences using regex (handles . ! ?)
    // We use a positive lookbehind/lookahead to keep the delimiter with the sentence
    const sentences = cleanText.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+(?:\s|$)/g) || [cleanText];
    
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
        const content = currentChunkSentences.join(' ');
        chunks.push({
          id: `UPLOAD-${source.substring(0, 5)}-${chunks.length}-${Date.now()}`,
          source: source,
          content: content,
          similarityScore: 0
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

    // Final safety filter for very small artifacts
    return chunks.filter(c => c.content.length > 30);
  };

  const readPdf = async (file: File): Promise<string> => {
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let fullText = "";
    
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item: any) => item.str).join(" ");
      fullText += `[Page ${i}] ${pageText}\n\n`;
    }
    return fullText;
  };

  const readDocx = async (file: File): Promise<string> => {
    const arrayBuffer = await file.arrayBuffer();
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
      reader.readAsDataURL(file);
    });
  };

  const readPlainText = async (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string || "");
      reader.readAsText(file);
    });
  };

  const processFile = async (file: File): Promise<DocumentChunk[]> => {
    let text = "";
    try {
      setProgress(`Processing ${file.name}...`);
      
      if (file.type === "application/pdf") {
        text = await readPdf(file);
      } else if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
        text = await readDocx(file);
      } else if (file.type.startsWith("image/")) {
        text = await readImage(file);
      } else {
        // Fallback to plain text for .txt, .md, .json, .csv
        text = await readPlainText(file);
      }

      if (!text.trim()) {
        console.warn(`No text extracted from ${file.name}`);
        return [];
      }

      return chunkText(text, file.name);

    } catch (error) {
      console.error(`Error processing ${file.name}:`, error);
      return [];
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setIsUploading(true);
      const files = Array.from(e.target.files);
      
      try {
        const chunksPromises = files.map(processFile);
        const allChunksArrays = await Promise.all(chunksPromises);
        const allChunks = allChunksArrays.flat();
        
        if (allChunks.length > 0) {
           onUpload(allChunks);
        }
      } catch (error) {
        console.error("Batch processing error", error);
      } finally {
        setIsUploading(false);
        setProgress("");
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="mb-4">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".txt,.md,.json,.csv,.pdf,.docx,.png,.jpg,.jpeg,.webp"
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
             <span className="text-xs animate-pulse text-cyan-500">{progress || 'Uploading...'}</span>
          </div>
        ) : (
          <>
            <svg className="w-6 h-6 group-hover:scale-110 transition-transform mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
            </svg>
            <div className="text-center">
              <span className="font-semibold text-sm block">Upload Documents</span>
              <span className="text-[10px] text-slate-500 block mt-1">
                PDF, Word, Images (OCR), Text, MD, JSON
              </span>
            </div>
          </>
        )}
      </button>
    </div>
  );
};

export default DocumentUploader;