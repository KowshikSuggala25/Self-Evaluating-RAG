import React from 'react';
import { DocumentChunk, PipelineStatus } from '../types';

interface Props {
  chunks: DocumentChunk[];
  status: PipelineStatus;
}

const ContextViewer: React.FC<Props> = ({ chunks, status }) => {
  if (chunks.length === 0 && status === PipelineStatus.IDLE) return null;

  return (
    <div className="mt-6 border-t border-slate-800 pt-6">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
          </svg>
          Retrieved Context Chunks
        </h3>
        <span className="text-[10px] text-slate-600 font-mono">
          {chunks.filter(c => c.isRelevant).length} / {chunks.length} Relevant
        </span>
      </div>

      <div className="space-y-3">
        {chunks.length === 0 && status === PipelineStatus.RETRIEVING && (
          <div className="flex items-center justify-center py-8 text-slate-600 animate-pulse">
            <span className="text-xs">Searching Knowledge Base...</span>
          </div>
        )}

        {chunks.map((chunk, idx) => {
          const isPending = chunk.isRelevant === undefined;
          const isRelevant = chunk.isRelevant === true;
          const isIrrelevant = chunk.isRelevant === false;

          return (
            <div 
              key={chunk.id + idx}
              className={`p-3 rounded border transition-all duration-500 flex flex-col gap-2
                ${isPending ? 'bg-slate-900/50 border-slate-800 opacity-60' : 
                  isRelevant ? 'bg-cyan-950/10 border-cyan-900/50' : 
                  'bg-slate-900/30 border-slate-800/50 grayscale opacity-40'}
              `}
            >
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-slate-500">#{idx + 1}</span>
                  <span className="text-[10px] text-slate-500 uppercase truncate max-w-[120px]">{chunk.source}</span>
                </div>
                
                {/* Status Badge */}
                <div className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-tighter
                  ${isPending ? 'bg-slate-800 text-slate-500 animate-pulse' : 
                    isRelevant ? 'bg-cyan-900/40 text-cyan-400' : 
                    'bg-slate-800 text-slate-600'}
                `}>
                  {isPending ? 'Analyzing' : isRelevant ? 'Relevant' : 'Filtered Out'}
                </div>
              </div>

              <p className={`text-xs leading-relaxed transition-colors
                ${isRelevant ? 'text-slate-300' : 'text-slate-500'}
              `}>
                {chunk.content}
              </p>

              {!isPending && (
                <div className="pt-2 border-t border-slate-800/50 flex gap-2 items-start">
                  <span className="text-[9px] font-bold text-slate-600 uppercase mt-0.5 shrink-0">Reasoning:</span>
                  <span className="text-[10px] text-slate-400 italic leading-tight">
                    {chunk.relevanceReasoning || 'Processed by Relevance Agent'}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ContextViewer;