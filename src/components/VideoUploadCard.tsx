import React, { useState, useRef, DragEvent, ChangeEvent } from 'react';
import { AudioFileItem } from '../types';
import {
  Video,
  UploadCloud,
  Loader2,
  Download,
  CheckCircle2,
  FileAudio,
  HardDrive,
  FolderOpen,
} from 'lucide-react';

const CHUNK_SIZE = 10 * 1024 * 1024; // 10MB per chunk

interface VideoUploadCardProps {
  onExtractedAudio: (file: AudioFileItem) => void;
  isAnalyzing: boolean;
}

export const VideoUploadCard: React.FC<VideoUploadCardProps> = ({
  onExtractedAudio,
  isAnalyzing,
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ percent: number; loaded: number; total: number; currentChunk: number; totalChunks: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [extractedFile, setExtractedFile] = useState<AudioFileItem | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const getAuthToken = (): string => {
    return localStorage.getItem('meeting_analyzer_token') || '';
  };

  const handleVideoUpload = async (file: File) => {
    setIsUploading(true);
    setErrorMessage(null);
    setExtractedFile(null);

    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    setUploadProgress({ percent: 0, loaded: 0, total: file.size, currentChunk: 0, totalChunks });

    try {
      // Step 1: Initialize chunked upload
      const initRes = await fetch('/api/chunked-upload/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getAuthToken()}`,
        },
        body: JSON.stringify({
          fileName: file.name,
          fileSize: file.size,
          totalChunks,
          fileType: 'video',
        }),
      });

      const initData = await initRes.json();
      if (!initRes.ok || !initData.success) {
        throw new Error(initData.error || 'Failed to initialize upload.');
      }

      const { uploadId } = initData;

      // Step 2: Upload chunks sequentially
      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);
        const chunk = file.slice(start, end);

        const formData = new FormData();
        formData.append('chunk', chunk, `chunk_${i}`);

        const chunkRes = await fetch(`/api/chunked-upload/chunk?uploadId=${encodeURIComponent(uploadId)}&chunkIndex=${i}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${getAuthToken()}`,
          },
          body: formData,
        });

        const chunkData = await chunkRes.json();
        if (!chunkRes.ok || !chunkData.success) {
          throw new Error(chunkData.error || `Failed to upload chunk ${i + 1}/${totalChunks}.`);
        }

        const loaded = end;
        const percent = Math.round((loaded / file.size) * 100);
        setUploadProgress({ percent, loaded, total: file.size, currentChunk: i + 1, totalChunks });
      }

      // Step 3: Complete upload - trigger reassembly and extraction
      setIsUploading(false);
      setUploadProgress(null);
      setIsExtracting(true);

      const completeRes = await fetch('/api/chunked-upload/complete-video', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getAuthToken()}`,
        },
        body: JSON.stringify({ uploadId }),
      });

      const completeData = await completeRes.json();
      if (!completeRes.ok || !completeData.success) {
        throw new Error(completeData.error || 'Failed to extract audio from video.');
      }

      if (completeData.file) {
        setExtractedFile(completeData.file);
        onExtractedAudio(completeData.file);
      }
    } catch (err: any) {
      console.error('Video upload error:', err);
      setErrorMessage(err.message || 'An error occurred while processing the video.');
    } finally {
      setIsUploading(false);
      setIsExtracting(false);
      setUploadProgress(null);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleVideoUpload(e.target.files[0]);
      e.target.value = '';
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isUploading && !isExtracting && !isAnalyzing) {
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

    if (isUploading || isExtracting || isAnalyzing) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleVideoUpload(e.dataTransfer.files[0]);
    }
  };

  const handleTriggerBrowse = () => {
    if (!isUploading && !isExtracting && !isAnalyzing && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleDownload = () => {
    if (!extractedFile) return;
    const token = getAuthToken();
    const url = `/api/download-audio?path=${encodeURIComponent(extractedFile.relativePath)}&token=${encodeURIComponent(token)}`;
    const a = document.createElement('a');
    a.href = url;
    a.download = extractedFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const isBusy = isUploading || isExtracting;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs w-full min-w-0 overflow-hidden">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.mov,.webm,.mkv,.avi,.flv,.wmv,.m4v"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex items-center gap-2 mb-3.5">
        <div className="w-7 h-7 rounded-lg bg-purple-100 border border-purple-200 flex items-center justify-center">
          <Video className="w-4 h-4 text-purple-600" />
        </div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Video to Audio Extractor
        </h2>
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div className="mb-3 p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          {errorMessage}
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="ml-2 text-red-500 hover:text-red-700 font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Upload / Extracting State */}
      {isUploading && uploadProgress ? (
        <div className="flex flex-col items-center justify-center py-6">
          <div className="w-12 h-12 rounded-2xl bg-purple-100 border border-purple-200 flex items-center justify-center mb-3">
            <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1">Uploading Video...</h3>
          <div className="w-full max-w-xs space-y-2 mt-2">
            <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-purple-600 h-2.5 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${uploadProgress.percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span className="font-semibold text-purple-700">{uploadProgress.percent}%</span>
              <span>{formatBytes(uploadProgress.loaded)} / {formatBytes(uploadProgress.total)}</span>
            </div>
            <p className="text-xs text-slate-500 text-center">
              Chunk {uploadProgress.currentChunk}/{uploadProgress.totalChunks} uploading
            </p>
          </div>
        </div>
      ) : isExtracting ? (
        <div className="flex flex-col items-center justify-center py-6">
          <div className="w-12 h-12 rounded-2xl bg-purple-100 border border-purple-200 flex items-center justify-center mb-3">
            <Loader2 className="w-6 h-6 animate-spin text-purple-600" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 mb-1">Extracting Audio...</h3>
          <p className="text-xs text-slate-500">Reassembling video and converting to MP3 using FFmpeg</p>
        </div>
      ) : (
        <>
          {/* Drag and Drop Zone */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={handleTriggerBrowse}
            className={`relative border-2 border-dashed rounded-2xl p-5 sm:p-6 text-center transition-all cursor-pointer select-none ${
              isDragOver
                ? 'border-purple-500 bg-purple-50/80 scale-[1.01] ring-4 ring-purple-500/10'
                : 'border-slate-300 hover:border-purple-400 bg-slate-50/60 hover:bg-purple-50/20'
            } ${isAnalyzing ? 'pointer-events-none opacity-60' : ''}`}
          >
            <div className="flex flex-col items-center justify-center">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 transition-colors shadow-xs ${
                  isDragOver
                    ? 'bg-purple-600 text-white'
                    : 'bg-purple-50 border border-purple-100 text-purple-600'
                }`}
              >
                <UploadCloud className="w-6 h-6" />
              </div>

              <h3 className="text-sm font-bold text-slate-900 mb-1">
                {isDragOver ? 'Drop your video here' : 'Upload video to extract audio'}
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mx-auto mb-3 leading-relaxed">
                Upload a meeting video (<code className="text-purple-600 font-semibold font-mono">.mp4</code>, <code className="text-purple-600 font-semibold font-mono">.mov</code>, <code className="text-purple-600 font-semibold font-mono">.webm</code>, etc.) and we'll extract the audio as MP3. Supports large files via chunked upload.
              </p>

              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-purple-600 shadow-xs hover:bg-slate-50 transition-colors">
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Browse Video</span>
              </div>
            </div>
          </div>

          {/* Extracted Audio Result */}
          {extractedFile && (
            <div className="mt-4 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 shadow-xs space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <FileAudio className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate" title={extractedFile.name}>
                      {extractedFile.name}
                    </p>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                    <span className="flex items-center gap-1">
                      <HardDrive className="w-3 h-3 text-slate-400" />
                      {extractedFile.sizeFormatted}
                    </span>
                    <span className="text-emerald-600 font-medium">Audio extracted successfully</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Audio</span>
                </button>
                <span className="text-xs text-emerald-700 font-medium px-2">
                  Added to recordings
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
