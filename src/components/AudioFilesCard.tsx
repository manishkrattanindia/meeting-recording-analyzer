import React, { useState, useRef, DragEvent, ChangeEvent } from 'react';
import { AudioFileItem } from '../types';
import {
  UploadCloud,
  FileAudio,
  Play,
  Pause,
  CheckCircle2,
  HardDrive,
  Clock,
  Sparkles,
  RefreshCw,
  Loader2,
  ChevronDown,
  ChevronUp,
  Music2,
  FolderOpen,
  Trash2
} from 'lucide-react';

interface UploadProgress {
  percent: number;
  loaded: number;
  total: number;
  speed: number;
}

interface AudioFilesCardProps {
  files: AudioFileItem[];
  selectedFile: AudioFileItem | null;
  onSelectFile: (file: AudioFileItem) => void;
  onFileUpload: (file: File) => Promise<void>;
  onDeleteAudioFile: (filePath: string) => Promise<void>;
  isUploading: boolean;
  uploadProgress?: UploadProgress | null;
  onStartAnalysis: () => void;
  isAnalyzing: boolean;
  onRefresh?: () => void;
  attachedContextCount?: number;
  attachedContextNames?: string[];
}

export const AudioFilesCard: React.FC<AudioFilesCardProps> = ({
  files,
  selectedFile,
  onSelectFile,
  onFileUpload,
  onDeleteAudioFile,
  isUploading,
  uploadProgress,
  onStartAnalysis,
  isAnalyzing,
  onRefresh,
  attachedContextCount = 0,
  attachedContextNames = [],
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showRecentFiles, setShowRecentFiles] = useState(false);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Format bytes to human readable
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const formatSpeed = (bytesPerSec: number): string => {
    if (bytesPerSec === 0) return '0 B/s';
    return `${formatBytes(bytesPerSec)}/s`;
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().catch((err) => console.error('Audio play error:', err));
      setIsPlaying(true);
    }
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      onFileUpload(file);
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
      const file = e.dataTransfer.files[0];
      onFileUpload(file);
    }
  };

  const handleTriggerBrowse = () => {
    if (!isUploading && !isAnalyzing && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  // Waveform heights for visual indicator
  const waveformHeights = [
    25, 45, 75, 95, 60, 85, 35, 55, 80, 50, 100, 65, 30, 45, 70, 90, 55, 25,
    40, 70, 85, 60, 90, 40, 65, 80, 50, 30, 75, 90, 60, 35
  ];

  return (
    <div className="space-y-5 w-full min-w-0">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.flac,.webm,.m4p"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Main Upload Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs w-full min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 truncate">
              Meeting Audio Recording
            </h2>
          </div>

          {files.length > 0 && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isUploading || isAnalyzing}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg transition-all disabled:opacity-40 cursor-pointer shrink-0"
              title="Refresh recordings"
            >
              <RefreshCw className="w-3 h-3 text-slate-500" />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {/* Drag and Drop Zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={handleTriggerBrowse}
          className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-7 text-center transition-all cursor-pointer select-none ${
            isDragOver
              ? 'border-indigo-500 bg-indigo-50/80 scale-[1.01] ring-4 ring-indigo-500/10'
              : 'border-slate-300 hover:border-indigo-400 bg-slate-50/60 hover:bg-indigo-50/20'
          } ${isUploading || isAnalyzing ? 'pointer-events-none opacity-60' : ''}`}
        >
          {isUploading ? (
            <div className="flex flex-col items-center justify-center py-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-600 mb-3 shadow-xs">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 mb-1">
                Uploading Recording...
              </h3>
              {uploadProgress ? (
                <div className="w-full max-w-xs space-y-2 mt-2">
                  {/* Progress bar */}
                  <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-2.5 rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${uploadProgress.percent}%` }}
                    />
                  </div>
                  {/* Progress details */}
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="font-semibold text-indigo-700">{uploadProgress.percent}%</span>
                    <span>{formatBytes(uploadProgress.loaded)} / {formatBytes(uploadProgress.total)}</span>
                  </div>
                  <p className="text-xs text-slate-500 text-center">
                    Speed: <span className="font-medium text-slate-700">{formatSpeed(uploadProgress.speed)}</span>
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Preparing upload...
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center">
              <div
                className={`w-13 h-13 rounded-2xl flex items-center justify-center mb-3 transition-colors shadow-xs ${
                  isDragOver
                    ? 'bg-indigo-600 text-white shadow-indigo-200'
                    : 'bg-indigo-50 border border-indigo-100 text-indigo-600'
                }`}
              >
                <UploadCloud className="w-6 h-6" />
              </div>

              <h3 className="text-sm font-bold text-slate-900 mb-1">
                {isDragOver ? 'Drop your audio recording here' : 'Click to upload or drag & drop'}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto mb-3 leading-relaxed">
                Upload your meeting audio file (<code className="text-indigo-600 font-semibold font-mono">.m4a</code>, <code className="text-indigo-600 font-semibold font-mono">.mp3</code>, <code className="text-indigo-600 font-semibold font-mono">.wav</code>, etc.)
              </p>

              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-indigo-600 shadow-xs hover:bg-slate-50 transition-colors">
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Browse Audio</span>
              </div>
            </div>
          )}
        </div>

        {/* Selected Audio Recording Card */}
        {selectedFile && (
          <div className="mt-4 space-y-3.5">
            <div className="p-3.5 rounded-xl border border-indigo-200 bg-indigo-50/40 shadow-xs">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <FileAudio className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate" title={selectedFile.name}>
                        {selectedFile.name}
                      </p>
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200 shrink-0">
                        {selectedFile.extension.replace('.', '') || 'AUDIO'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                      <span className="flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-slate-400" />
                        {selectedFile.sizeFormatted}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {new Date(selectedFile.modifiedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isAnalyzing && selectedFile) {
                        setDeletingPath(selectedFile.relativePath);
                        onDeleteAudioFile(selectedFile.relativePath).finally(() => setDeletingPath(null));
                      }
                    }}
                    disabled={isAnalyzing || deletingPath === selectedFile.relativePath}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2 py-0.5 rounded-md transition-colors disabled:opacity-40 cursor-pointer"
                    title="Delete recording"
                  >
                    {deletingPath === selectedFile.relativePath ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                    <span>Delete</span>
                  </button>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span>Selected</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Audio Waveform & Player Preview */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3 w-full min-w-0 overflow-hidden">
              {/* Visualizer Waveform Bar */}
              <div className="h-8 flex items-end justify-between gap-[2px] opacity-70 px-1 w-full overflow-hidden">
                {waveformHeights.map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${isPlaying ? Math.max(15, (h * (0.6 + Math.random() * 0.7))) : h}%` }}
                    className={`flex-1 min-w-[2px] rounded-xs transition-all duration-150 ${
                      isPlaying ? 'bg-indigo-600' : 'bg-indigo-300'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-0.5 w-full min-w-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="w-8 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center transition shrink-0 cursor-pointer shadow-xs"
                    title={isPlaying ? 'Pause Audio' : 'Play Audio Preview'}
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 truncate" title={selectedFile.name}>
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Audio Player Preview
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTriggerBrowse}
                  disabled={isUploading || isAnalyzing}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold px-2 py-1 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition cursor-pointer shrink-0"
                >
                  Upload New
                </button>
              </div>

              <audio
                ref={audioRef}
                src={`/api/audio-stream?path=${encodeURIComponent(selectedFile.relativePath)}&token=${encodeURIComponent(localStorage.getItem('meeting_analyzer_token') || '')}`}
                onEnded={handleAudioEnded}
                onPause={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                className="w-full h-8 block"
                controls
              />
            </div>
          </div>
        )}

        {/* Recent Uploads Toggle */}
        {files.length > 1 && (
          <div className="mt-4 pt-3.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowRecentFiles((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors py-1 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Music2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Uploaded Recordings ({files.length})</span>
              </span>
              {showRecentFiles ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showRecentFiles && (
              <div className="mt-2.5 space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                {files.map((file) => {
                  const isSelected = selectedFile?.relativePath === file.relativePath;
                  const isDeleting = deletingPath === file.relativePath;
                  return (
                    <div
                      key={file.relativePath}
                      onClick={() => {
                        if (!isAnalyzing && !isDeleting) {
                          onSelectFile(file);
                          setIsPlaying(false);
                        }
                      }}
                      className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50/60 font-semibold text-indigo-900'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <FileAudio className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-indigo-600' : 'text-slate-400'}`} />
                        <span className="text-xs truncate" title={file.name}>
                          {file.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] text-slate-400 font-mono">
                          {file.sizeFormatted}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isDeleting || isAnalyzing) return;
                            setDeletingPath(file.relativePath);
                            onDeleteAudioFile(file.relativePath).finally(() => setDeletingPath(null));
                          }}
                          disabled={isDeleting || isAnalyzing}
                          className="p-1 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40 cursor-pointer"
                          title="Delete recording"
                        >
                          {isDeleting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Analysis Prompt Card & Primary CTA */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs w-full min-w-0 overflow-hidden">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2.5">
          Analysis Instructions
        </h2>
        <p className="text-xs text-slate-700 leading-relaxed italic bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          {attachedContextCount > 0 ? (
            <>
              "Write a detailed summary of the meeting and action points for each person. Synthesize spoken audio with {attachedContextCount} attached context file(s)."
            </>
          ) : (
            <>
              "Write a detailed summary of the meeting and action points for each person."
            </>
          )}
        </p>

        {attachedContextCount > 0 && (
          <div className="mt-3 p-2.5 bg-indigo-50/60 border border-indigo-100 rounded-xl flex items-center gap-2 text-xs text-indigo-900">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="truncate">
              <strong>{attachedContextCount} context document(s)</strong> attached: {attachedContextNames.slice(0, 2).join(', ')}{attachedContextNames.length > 2 ? ` (+${attachedContextNames.length - 2} more)` : ''}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onStartAnalysis}
          disabled={isAnalyzing || isUploading || !selectedFile}
          className="w-full mt-4 py-3 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-sm font-semibold transition-all disabled:opacity-40 cursor-pointer shadow-xs flex items-center justify-center gap-2"
        >
          <Sparkles className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
          <span>
            {isAnalyzing
              ? 'Analyzing Recording...'
              : isUploading
              ? 'Uploading Recording...'
              : attachedContextCount > 0
              ? `Analyze Meeting with ${attachedContextCount} Context File(s)`
              : 'Analyze Meeting Recording'}
          </span>
        </button>
      </div>
    </div>
  );
};

