import React from 'react';
import { Sparkles, Loader2, FileAudio, Paperclip } from 'lucide-react';

interface AnalysisProgressProps {
  statusText: string;
  fileName: string;
  streamingLength: number;
  activeModel?: string;
  contextFiles?: string[];
}

export const AnalysisProgress: React.FC<AnalysisProgressProps> = ({
  statusText,
  fileName,
  streamingLength,
  activeModel = 'gemini-3.7-flash',
  contextFiles = [],
}) => {
  const isFallback = activeModel !== 'gemini-3.7-flash';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs relative overflow-hidden">
      <div className="flex flex-col items-center text-center max-w-lg mx-auto relative z-10">
        {/* Animated Icon Ring */}
        <div className="relative mb-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs">
            <FileAudio className="w-7 h-7 text-indigo-600" />
          </div>
          <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <Sparkles className="w-3 h-3" />
          </div>
        </div>

        <h3 className="text-xl font-bold text-slate-900 mb-1">
          Analyzing Meeting Recording
        </h3>
        <p className="text-xs text-slate-500 mb-2">
          Processing <span className="font-medium text-slate-700">{fileName}</span>
        </p>

        {contextFiles.length > 0 && (
          <div className="flex items-center gap-1.5 mb-4 px-3 py-1 bg-indigo-50/70 border border-indigo-100 rounded-full text-xs text-indigo-800 font-medium">
            <Paperclip className="w-3 h-3 text-indigo-600" />
            <span>Cross-referencing {contextFiles.length} context file(s): {contextFiles.join(', ')}</span>
          </div>
        )}

        {/* Status indicator */}
        <div className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3.5 mb-4 flex items-center gap-3">
          <Loader2 className="w-4 h-4 text-indigo-600 animate-spin shrink-0" />
          <p className="text-xs text-slate-700 font-medium text-left truncate">
            {statusText || 'Processing audio and generating summary...'}
          </p>
        </div>

        {/* Config pills */}
        <div className="flex items-center justify-center gap-2 flex-wrap text-xs">
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${
            isFallback
              ? 'bg-amber-50 text-amber-700 border-amber-200'
              : 'bg-indigo-50 text-indigo-700 border-indigo-100'
          }`}>
            <Sparkles className="w-3 h-3 text-indigo-600" /> {activeModel} {isFallback ? '(Fallback)' : ''}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 font-medium">
            High Thinking
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100 font-medium">
            High Audio Resolution
          </span>
        </div>

        {streamingLength > 0 && (
          <p className="text-xs text-slate-400 mt-3 font-mono">
            {streamingLength} characters generated
          </p>
        )}
      </div>
    </div>
  );
};

