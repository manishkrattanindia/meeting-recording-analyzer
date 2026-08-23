import React, { useState, useRef, DragEvent, ChangeEvent } from 'react';
import { ContextFileItem } from '../types';
import {
  UploadCloud,
  FileText,
  Trash2,
  CheckSquare,
  Square,
  Sparkles,
  Paperclip,
  Loader2,
  FolderOpen,
  HelpCircle,
  X
} from 'lucide-react';

interface ContextFilesCardProps {
  contextFiles: ContextFileItem[];
  selectedPaths: string[];
  onToggleSelect: (path: string) => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onUploadContext: (files: FileList | File[]) => Promise<void>;
  onDeleteContextFile: (filePath: string) => Promise<void>;
  isUploading: boolean;
  isAnalyzing: boolean;
}

export const ContextFilesCard: React.FC<ContextFilesCardProps> = ({
  contextFiles,
  selectedPaths,
  onToggleSelect,
  onSelectAll,
  onDeselectAll,
  onUploadContext,
  onDeleteContextFile,
  isUploading,
  isAnalyzing,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUploadContext(e.target.files);
      e.target.value = '';
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isUploading && !isAnalyzing) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (isUploading || isAnalyzing) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadContext(e.dataTransfer.files);
    }
  };

  const handleTriggerBrowse = () => {
    if (!isUploading && !isAnalyzing && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleDelete = async (e: React.MouseEvent, filePath: string) => {
    e.stopPropagation();
    if (isAnalyzing || deletingPath) return;
    setDeletingPath(filePath);
    try {
      await onDeleteContextFile(filePath);
    } finally {
      setDeletingPath(null);
    }
  };

  const selectedCount = selectedPaths.length;
  const allSelected = contextFiles.length > 0 && selectedCount === contextFiles.length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs w-full min-w-0 overflow-hidden space-y-4">
      {/* Hidden File Input for PDF context files */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 border border-indigo-100">
            <Paperclip className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate flex items-center gap-1.5">
              <span>Presentation / Context PDF</span>
              <span className="text-[10px] font-normal text-slate-500 lowercase px-1.5 py-0.2 bg-slate-100 rounded-full">
                optional
              </span>
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowInfo((prev) => !prev)}
          className="text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer p-1"
          title="How PDF context works"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>

      {/* Collapsible Info Note */}
      {showInfo && (
        <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3 text-xs text-indigo-900 leading-relaxed flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-indigo-950 mb-0.5">
              Native Multimodal PDF Understanding
            </p>
            <p className="text-indigo-800 text-[11px] leading-relaxed">
              Export your PowerPoint presentation as a <code className="text-indigo-900 font-semibold font-mono">.pdf</code> and upload it here. The raw PDF is sent directly to Gemini's multimodal engine without text-stripping, preserving all visual charts, diagrams, tables, and slide layouts for 100% accuracy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowInfo(false)}
            className="text-indigo-400 hover:text-indigo-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Drag and Drop Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleTriggerBrowse}
        className={`border-2 border-dashed rounded-xl p-4 sm:p-5 text-center transition-all cursor-pointer select-none ${
          isDragOver
            ? 'border-indigo-500 bg-indigo-50/80 scale-[1.01] ring-4 ring-indigo-500/10'
            : 'border-slate-300 hover:border-indigo-400 bg-slate-50/60 hover:bg-indigo-50/20'
        } ${isUploading || isAnalyzing ? 'pointer-events-none opacity-60' : ''}`}
      >
        {isUploading ? (
          <div className="flex flex-col items-center justify-center py-1">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600 mb-1.5" />
            <p className="text-xs font-semibold text-slate-800">
              Uploading PDF Context...
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center">
            <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-rose-600 flex items-center justify-center mb-2 shadow-2xs">
              <FileText className="w-4 h-4 text-rose-600" />
            </div>
            <p className="text-xs font-semibold text-slate-800 mb-0.5">
              {isDragOver ? 'Drop PDF presentation here' : 'Add Presentation Slide Deck (PDF)'}
            </p>
            <p className="text-[11px] text-slate-500 max-w-xs mb-2">
              Upload your PowerPoint slides exported as <span className="font-semibold text-rose-600">.pdf</span>
            </p>
            <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 bg-white border border-slate-200 px-2.5 py-1 rounded-md shadow-2xs hover:bg-slate-50 transition-colors">
              <FolderOpen className="w-3 h-3" />
              <span>Browse PDF Files</span>
            </div>
          </div>
        )}
      </div>

      {/* Context PDF Files List & Selection */}
      {contextFiles.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-700">Attached PDF(s):</span>
              <span className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                {selectedCount} of {contextFiles.length} selected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={allSelected ? onDeselectAll : onSelectAll}
                disabled={isAnalyzing}
                className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-40 cursor-pointer"
              >
                {allSelected ? 'Deselect All' : 'Select All'}
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar pr-0.5">
            {contextFiles.map((file) => {
              const isSelected = selectedPaths.includes(file.relativePath);
              const isDeleting = deletingPath === file.relativePath;

              return (
                <div
                  key={file.relativePath}
                  onClick={() => {
                    if (!isAnalyzing) onToggleSelect(file.relativePath);
                  }}
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                    isSelected
                      ? 'border-indigo-300 bg-indigo-50/40 text-slate-900 shadow-2xs'
                      : 'border-slate-200 bg-slate-50/40 hover:bg-slate-100/60 text-slate-600 opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div
                      className="shrink-0 text-indigo-600"
                      title={isSelected ? 'Included in analysis' : 'Excluded'}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400" />
                      )}
                    </div>

                    <div className="w-7 h-7 rounded-lg bg-rose-50 border border-rose-100 flex items-center justify-center shrink-0 shadow-2xs">
                      <FileText className="w-3.5 h-3.5 text-rose-600" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-xs font-semibold text-slate-800 truncate"
                          title={file.name}
                        >
                          {file.name}
                        </span>
                        <span className="text-[9px] uppercase font-extrabold px-1.5 py-0.2 rounded border shrink-0 bg-rose-50 text-rose-700 border-rose-200">
                          PDF
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {file.sizeFormatted}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleDelete(e, file.relativePath)}
                    disabled={isAnalyzing || isDeleting}
                    className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0 disabled:opacity-30"
                    title="Remove PDF"
                  >
                    {isDeleting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
