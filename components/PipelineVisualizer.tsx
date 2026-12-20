import React from 'react';
import { PipelineStatus } from '../types';

interface Props {
  status: PipelineStatus;
}

const PipelineVisualizer: React.FC<Props> = ({ status }) => {
  const stages = [
    { id: PipelineStatus.RETRIEVING, label: 'Retrieval' },
    { id: PipelineStatus.FILTERING, label: 'Filtering' },
    { id: PipelineStatus.GENERATING, label: 'Generation' },
    { id: PipelineStatus.VERIFYING, label: 'Verification' },
  ];

  const getCurrentStepIndex = () => {
    if (status === PipelineStatus.COMPLETE) return 4;
    if (status === PipelineStatus.ERROR) return -1;
    return stages.findIndex(s => s.id === status);
  };

  const currentIndex = getCurrentStepIndex();

  return (
    <div className="w-full mb-8">
      <div className="relative flex items-center justify-between w-full">
        {/* Progress Bar Background */}
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-full h-1 bg-slate-800 rounded-full -z-0"></div>
        
        {/* Active Progress Bar */}
        <div 
          className="absolute left-0 top-1/2 -translate-y-1/2 h-1 bg-cyan-500 rounded-full transition-all duration-500 -z-0"
          style={{ width: `${Math.min(100, Math.max(0, (currentIndex / (stages.length - 1)) * 100))}%` }}
        ></div>

        {stages.map((stage, index) => {
          const isActive = index === currentIndex;
          const isCompleted = index < currentIndex;
          const isPending = index > currentIndex;

          return (
            <div key={stage.id} className="relative z-10 flex flex-col items-center group">
              <div 
                className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all duration-300 bg-slate-950
                  ${isActive ? 'border-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.5)] text-cyan-400 scale-110' : ''}
                  ${isCompleted ? 'border-cyan-600 bg-cyan-950/30 text-cyan-600' : ''}
                  ${isPending ? 'border-slate-700 text-slate-700' : ''}
                `}
              >
                {isCompleted ? (
                   <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                ) : (
                  <span className="text-xs font-mono font-bold">{index + 1}</span>
                )}
              </div>
              <span 
                className={`absolute top-10 text-[10px] uppercase font-bold tracking-wider transition-colors
                  ${isActive ? 'text-cyan-400' : ''}
                  ${isCompleted ? 'text-cyan-600' : ''}
                  ${isPending ? 'text-slate-700' : ''}
                `}
              >
                {stage.label}
              </span>
              
              {isActive && (
                <div className="absolute -top-8 bg-cyan-500/10 text-cyan-400 text-[10px] px-2 py-1 rounded border border-cyan-500/20 whitespace-nowrap animate-pulse">
                  Processing...
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default PipelineVisualizer;