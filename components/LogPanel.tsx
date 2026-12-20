import React, { useEffect, useRef } from 'react';
import { LogEntry } from '../types';

interface Props {
  logs: LogEntry[];
}

const LogPanel: React.FC<Props> = ({ logs }) => {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = endRef.current?.parentElement; if (list) list.scrollTop = list.scrollHeight;
  }, [logs]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-lg p-4 h-64 md:h-full overflow-hidden flex flex-col">
       <div className="flex justify-between items-center mb-4">
        <h2 className="text-sm font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
          System Logs
        </h2>
      </div>
      <div className="flex-1 overflow-y-auto font-mono text-xs space-y-3 pr-2">
        {logs.length === 0 && (
          <div className="text-slate-600 italic text-center mt-10">System idle. Waiting for input...</div>
        )}
        {logs.map((log, i) => (
          <div key={i} className="border-l-2 border-slate-700 pl-3 py-1">
            <div className="flex items-center gap-2 mb-1">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold
                ${log.stage === 'ERROR' ? 'bg-red-900/30 text-red-400' : 
                  log.stage === 'DECISION' ? 'bg-purple-900/30 text-purple-400' :
                  log.stage === 'FILTERING' ? 'bg-orange-900/30 text-orange-400' :
                  log.stage === 'VERIFICATION' ? 'bg-green-900/30 text-green-400' :
                  'bg-blue-900/30 text-blue-400'}
              `}>
                {log.stage}
              </span>
              <span className="text-slate-500 text-[10px]">
                {new Date(log.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute:'2-digit', second:'2-digit' })}
              </span>
            </div>
            <p className="text-slate-300">{log.message}</p>
            {log.data && (
              <details className="mt-1">
                <summary className="cursor-pointer text-slate-500 hover:text-slate-400 transition-colors select-none">Data payload</summary>
                <pre className="mt-2 p-2 bg-slate-950 rounded border border-slate-800 text-slate-400 overflow-x-auto">
                  {JSON.stringify(log.data, null, 2)}
                </pre>
              </details>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>
    </div>
  );
};

export default LogPanel;