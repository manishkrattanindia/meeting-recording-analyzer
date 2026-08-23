import React from 'react';
import { Mic, FileAudio, CheckCircle2 } from 'lucide-react';

export const Header: React.FC = () => {
  return (
    <header className="flex items-center justify-between px-6 sm:px-8 py-4 border-b border-slate-200 bg-white sticky top-0 z-30 shadow-xs">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-xs">
          <FileAudio className="w-5 h-5" />
        </div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Meeting Analyzer
          </h1>
        </div>
      </div>

      {/* Model & Status Badges */}
      <div className="flex items-center gap-4 sm:gap-5 text-xs text-slate-600">
        <div className="hidden sm:flex items-center gap-1.5 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span>Gemini 3.7 Flash</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-500 font-medium border-l border-slate-200 pl-4">
          <span>High Thinking</span>
        </div>
      </div>
    </header>
  );
};
