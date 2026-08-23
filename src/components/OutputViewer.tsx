import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Copy,
  Check,
  Download,
  FileText,
  Code2,
  Search,
  Sparkles,
  Clock,
  Layers,
  FileAudio
} from 'lucide-react';
import { AnalysisResponse } from '../types';

interface OutputViewerProps {
  data: AnalysisResponse;
  onReAnalyze?: () => void;
  isStreaming?: boolean;
}

export const OutputViewer: React.FC<OutputViewerProps> = ({
  data,
  isStreaming = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'formatted' | 'raw'>('formatted');
  const [searchQuery, setSearchQuery] = useState('');

  const wordCount = data.content ? data.content.trim().split(/\s+/).length : 0;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(data.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  const handleDownload = () => {
    const element = document.createElement('a');
    const file = new Blob([data.content], { type: 'text/markdown;charset=utf-8' });
    element.href = URL.createObjectURL(file);
    const cleanName = (data.fileName || 'meeting-summary').replace(/\.[^/.]+$/, '');
    element.download = `${cleanName}-summary.md`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl flex flex-col relative overflow-hidden shadow-xs">
      {/* Top Header bar with Copy and Tab controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-5 sm:px-6 sm:py-5 border-b border-slate-200 bg-white gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center font-bold">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                Meeting Summary & Action Items
              </h2>
              {isStreaming && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
                  Streaming
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
              <span>Audio: <strong className="text-slate-700 font-medium">{data.fileName}</strong> ({data.fileSize})</span>
              {data.contextFiles && data.contextFiles.length > 0 && (
                <>
                  <span className="text-slate-300">•</span>
                  <span className="text-indigo-600 font-medium bg-indigo-50 border border-indigo-100 px-2 py-0.2 rounded-md">
                    📎 {data.contextFiles.length} Context File(s): {data.contextFiles.join(', ')}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center flex-wrap gap-2">
          {/* Primary Copy Button */}
          <button
            type="button"
            id="copy-output-button"
            onClick={handleCopy}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all cursor-pointer shadow-xs ${
              copied
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
            title="Copy summary to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[2.5]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy Summary</span>
              </>
            )}
          </button>

          {/* Download Markdown */}
          <button
            type="button"
            onClick={handleDownload}
            className="px-3 py-2 rounded-lg text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Download as Markdown file"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Download .md</span>
          </button>

          {/* Tab Switcher */}
          <div className="flex items-center bg-slate-100 border border-slate-200 p-0.5 rounded-lg text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('formatted')}
              className={`px-2.5 py-1.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'formatted'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-indigo-600" />
              <span>Formatted</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('raw')}
              className={`px-2.5 py-1.5 rounded-md transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'raw'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>Raw Text</span>
            </button>
          </div>
        </div>
      </div>

      {/* Metadata strip */}
      <div className="px-5 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-y-2 text-xs text-slate-600 font-medium">
        <div className="flex items-center flex-wrap gap-x-4 gap-y-1">
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            <span>Model: <strong className="text-slate-800">{data.model || 'gemini-3.7-flash'}</strong></span>
            {data.model && data.model !== 'gemini-3.7-flash' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">
                Fallback
              </span>
            )}
          </span>
          <span className="flex items-center gap-1.5 text-slate-500">
            <span>Thinking: <strong className="text-slate-700">{data.thinkingLevel || 'HIGH'}</strong></span>
          </span>
          <span className="flex items-center gap-1.5 text-slate-500">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>Words: <strong className="text-slate-700">{wordCount}</strong></span>
          </span>
          <span className="flex items-center gap-1.5 text-slate-500">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>{new Date(data.analyzedAt || Date.now()).toLocaleTimeString()}</span>
          </span>
        </div>

        {/* Quick Search */}
        <div className="relative w-full sm:w-48">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
          <input
            type="text"
            placeholder="Search within report..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-2.5 py-1 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 text-slate-800 placeholder-slate-400"
          />
        </div>
      </div>

      {/* Content Area */}
      <div className="p-6 sm:p-8 overflow-y-auto custom-scrollbar space-y-6">
        {activeTab === 'formatted' ? (
          <div className="markdown-body max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {data.content}
            </ReactMarkdown>
          </div>
        ) : (
          <pre className="p-5 bg-slate-900 border border-slate-800 text-slate-100 rounded-xl text-xs font-mono whitespace-pre-wrap overflow-x-auto leading-relaxed max-h-[600px] overflow-y-auto">
            {data.content}
          </pre>
        )}
      </div>

      {/* Footer bar */}
      <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <span className="font-medium text-slate-600">Prompt:</span>
          <span className="text-slate-600 italic">
            "Write a detailed summary of the meeting and action points for each person."
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="text-indigo-600 hover:text-indigo-700 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy Full Summary'}</span>
        </button>
      </div>
    </section>
  );
};
