/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Header } from './components/Header';
import { AudioFilesCard } from './components/AudioFilesCard';
import { ContextFilesCard } from './components/ContextFilesCard';
import { VideoUploadCard } from './components/VideoUploadCard';
import { OutputViewer } from './components/OutputViewer';
import { AnalysisProgress } from './components/AnalysisProgress';
import { LoginPage } from './components/LoginPage';
import { useAuth, getAuthHeader } from './hooks/useAuth';
import { AudioFileItem, ContextFileItem, AnalysisResponse } from './types';
import { AlertCircle, FileAudio, LogOut } from 'lucide-react';

export default function App() {
  const { isAuthenticated, isLoading: authLoading, username, login, logout } = useAuth();

  const [files, setFiles] = useState<AudioFileItem[]>([]);
  const [selectedFile, setSelectedFile] = useState<AudioFileItem | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ percent: number; loaded: number; total: number; speed: number } | null>(null);

  // Context files state
  const [contextFiles, setContextFiles] = useState<ContextFileItem[]>([]);
  const [selectedContextPaths, setSelectedContextPaths] = useState<string[]>([]);
  const [isUploadingContext, setIsUploadingContext] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [activeModel, setActiveModel] = useState('gemini-3.7-flash');
  const [analysisResult, setAnalysisResult] = useState<AnalysisResponse | null>(null);
  const [streamingContent, setStreamingContent] = useState('');
  const [activeContextFiles, setActiveContextFiles] = useState<string[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Helper for authenticated fetch
  const authFetch = useCallback(async (url: string, options: RequestInit = {}) => {
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> || {}),
      Authorization: getAuthHeader(),
    };
    const res = await fetch(url, { ...options, headers });

    // If we get 401, force logout
    if (res.status === 401) {
      logout();
      throw new Error('Session expired. Please login again.');
    }

    return res;
  }, [logout]);

  // Fetch audio files from backend
  const fetchAudioFiles = useCallback(async () => {
    try {
      const res = await authFetch('/api/audio-files');
      const data = await res.json();
      if (data.success && Array.isArray(data.files)) {
        setFiles(data.files);
        // Auto-select first file if none selected or if previous selection no longer exists
        setSelectedFile((prev) => {
          if (!prev && data.files.length > 0) return data.files[0];
          const exists = data.files.find((f: AudioFileItem) => f.relativePath === prev?.relativePath);
          return exists || (data.files.length > 0 ? data.files[0] : null);
        });
      }
    } catch (err: any) {
      console.error('Error fetching audio files:', err);
    }
  }, [authFetch]);

  // Fetch context files from backend
  const fetchContextFiles = useCallback(async () => {
    try {
      const res = await authFetch('/api/context-files');
      const data = await res.json();
      if (data.success && Array.isArray(data.files)) {
        setContextFiles(data.files);
        // Default select all newly discovered context files if none selected yet
        setSelectedContextPaths((prev) => {
          if (prev.length === 0 && data.files.length > 0) {
            return data.files.map((f: ContextFileItem) => f.relativePath);
          }
          // Filter to only retain existing paths
          const valid = prev.filter((p) => data.files.some((f: ContextFileItem) => f.relativePath === p));
          return valid.length > 0 ? valid : data.files.map((f: ContextFileItem) => f.relativePath);
        });
      }
    } catch (err: any) {
      console.error('Error fetching context files:', err);
    }
  }, [authFetch]);

  // Initial load - only fetch when authenticated
  useEffect(() => {
    if (isAuthenticated) {
      fetchAudioFiles();
      fetchContextFiles();
    }
  }, [isAuthenticated, fetchAudioFiles, fetchContextFiles]);

  // Handle direct audio file upload with chunked upload
  const handleFileUpload = async (file: File) => {
    const CHUNK_SIZE = 10 * 1024 * 1024; // 10MB per chunk
    setIsUploading(true);
    setUploadProgress({ percent: 0, loaded: 0, total: file.size, speed: 0 });
    setErrorMessage(null);

    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    const startTime = Date.now();

    try {
      // Step 1: Initialize chunked upload
      const initRes = await authFetch('/api/chunked-upload/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileSize: file.size,
          totalChunks,
          fileType: 'audio',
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

        const chunkRes = await authFetch(`/api/chunked-upload/chunk?uploadId=${encodeURIComponent(uploadId)}&chunkIndex=${i}`, {
          method: 'POST',
          body: formData,
        });

        const chunkData = await chunkRes.json();
        if (!chunkRes.ok || !chunkData.success) {
          throw new Error(chunkData.error || `Failed to upload chunk ${i + 1}/${totalChunks}.`);
        }

        const loaded = end;
        const percent = Math.round((loaded / file.size) * 100);
        const elapsed = (Date.now() - startTime) / 1000;
        const speed = elapsed > 0 ? loaded / elapsed : 0;
        setUploadProgress({ percent, loaded, total: file.size, speed });
      }

      // Step 3: Complete - reassemble into recordings/
      const completeRes = await authFetch('/api/chunked-upload/complete-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId }),
      });

      const completeData = await completeRes.json();
      if (!completeRes.ok || !completeData.success) {
        throw new Error(completeData.error || 'Failed to complete audio upload.');
      }

      await fetchAudioFiles();
      if (completeData.file) {
        setSelectedFile(completeData.file);
      }
    } catch (err: any) {
      console.error('File upload error:', err);
      setErrorMessage(err.message || 'An error occurred while uploading the audio recording.');
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  // Handle context file upload
  const handleUploadContext = async (incomingFiles: FileList | File[]) => {
    setIsUploadingContext(true);
    setErrorMessage(null);
    const formData = new FormData();
    const fileArray = Array.from(incomingFiles);

    for (const file of fileArray) {
      formData.append('files', file);
    }

    try {
      const res = await authFetch('/api/upload-context', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to upload context files.');
      }

      await fetchContextFiles();

      // Automatically select newly uploaded context files
      if (Array.isArray(data.files)) {
        const newPaths = data.files.map((f: ContextFileItem) => f.relativePath);
        setSelectedContextPaths((prev) => Array.from(new Set([...prev, ...newPaths])));
      }
    } catch (err: any) {
      console.error('Context upload error:', err);
      setErrorMessage(err.message || 'Failed to upload context file(s).');
    } finally {
      setIsUploadingContext(false);
    }
  };

  // Handle delete context file
  const handleDeleteContextFile = async (filePath: string) => {
    try {
      const res = await authFetch('/api/delete-context-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete context file.');
      }
      setSelectedContextPaths((prev) => prev.filter((p) => p !== filePath));
      await fetchContextFiles();
    } catch (err: any) {
      console.error('Delete context error:', err);
      setErrorMessage(err.message || 'Failed to delete context file.');
    }
  };

  // Handle delete audio recording file
  const handleDeleteAudioFile = async (filePath: string) => {
    try {
      const res = await authFetch('/api/delete-recording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete audio file.');
      }
      // If the deleted file was selected, clear selection
      if (selectedFile?.relativePath === filePath) {
        setSelectedFile(null);
      }
      await fetchAudioFiles();
    } catch (err: any) {
      console.error('Delete audio error:', err);
      setErrorMessage(err.message || 'Failed to delete audio file.');
    }
  };

  const handleToggleContext = (path: string) => {
    setSelectedContextPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleSelectAllContext = () => {
    setSelectedContextPaths(contextFiles.map((f) => f.relativePath));
  };

  const handleDeselectAllContext = () => {
    setSelectedContextPaths([]);
  };

  // Names of selected context files
  const selectedContextNames = contextFiles
    .filter((f) => selectedContextPaths.includes(f.relativePath))
    .map((f) => f.name);

  // Execute Analysis with Server-Sent Events (SSE) Streaming
  const handleStartAnalysis = async () => {
    if (!selectedFile) return;

    setIsAnalyzing(true);
    setErrorMessage(null);
    setStatusText(`Preparing ${selectedFile.name} for analysis...`);
    setActiveModel('gemini-3.7-flash');
    setStreamingContent('');
    setAnalysisResult(null);
    setActiveContextFiles(selectedContextNames);

    try {
      const response = await authFetch('/api/analyze-recording/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          filePath: selectedFile.relativePath,
          contextFilePaths: selectedContextPaths,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || 'Failed to start meeting analysis stream');
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('No response body reader available');
      }

      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accumulated = '';
      let currentModelName = 'gemini-3.7-flash';
      let eventContextFiles = selectedContextNames;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              if (event.type === 'model') {
                currentModelName = event.model;
                setActiveModel(event.model);
              } else if (event.type === 'status') {
                setStatusText(event.status);
                if (Array.isArray(event.contextFiles)) {
                  eventContextFiles = event.contextFiles;
                  setActiveContextFiles(event.contextFiles);
                }
              } else if (event.type === 'chunk') {
                accumulated = event.accumulated;
                setStreamingContent(accumulated);
                // Temporary live result update
                setAnalysisResult({
                  success: true,
                  fileName: selectedFile.name,
                  fileSize: selectedFile.sizeFormatted,
                  contextFiles: eventContextFiles,
                  analyzedAt: new Date().toISOString(),
                  model: currentModelName,
                  thinkingLevel: 'HIGH',
                  mediaResolution: 'HIGH',
                  prompt: 'Write a detailed summary of the meeting and action points for each person.',
                  content: accumulated,
                });
              } else if (event.type === 'done') {
                setActiveModel(event.model);
                setAnalysisResult({
                  success: true,
                  fileName: event.fileName,
                  fileSize: event.fileSize,
                  contextFiles: event.contextFiles || eventContextFiles,
                  analyzedAt: event.analyzedAt,
                  model: event.model,
                  thinkingLevel: event.thinkingLevel,
                  mediaResolution: event.mediaResolution,
                  prompt: event.prompt,
                  content: event.fullText,
                });
              } else if (event.type === 'error') {
                throw new Error(event.error);
              }
            } catch (jsonErr) {
              console.error('Error parsing SSE event chunk:', jsonErr);
            }
          }
        }
      }
    } catch (err: any) {
      console.error('Analysis failed:', err);
      setErrorMessage(err.message || 'An unexpected error occurred during audio analysis.');
    } finally {
      setIsAnalyzing(false);
      setStatusText('');
    }
  };

  // Show loading spinner while checking auth
  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <svg className="animate-spin w-8 h-8 text-indigo-600" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <p className="text-sm text-slate-500">Checking authentication...</p>
        </div>
      </div>
    );
  }

  // Show login page if not authenticated
  if (!isAuthenticated) {
    return <LoginPage onLoginSuccess={login} />;
  }

  // Authenticated - show dashboard
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      <Header />

      {/* User bar with logout */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-end py-2 gap-3">
          <span className="text-xs text-slate-500">
            Signed in as <span className="font-semibold text-slate-700">{username}</span>
          </span>
          <button
            onClick={logout}
            className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-600 font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 min-w-0">
        {/* Error Alert */}
        {errorMessage && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex items-start gap-3 text-red-800 text-sm shadow-xs">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h4 className="font-semibold text-red-900 mb-0.5 text-xs uppercase tracking-wider">Error</h4>
              <p className="text-xs text-red-700 leading-relaxed">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs text-red-600 hover:text-red-800 font-semibold px-2 py-1 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Dynamic Multi-column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start w-full min-w-0">
          {/* Left Column: Upload Recording, Context Files & Action Trigger */}
          <aside className="lg:col-span-5 xl:col-span-4 space-y-5 w-full min-w-0">
            <AudioFilesCard
              files={files}
              selectedFile={selectedFile}
              onSelectFile={setSelectedFile}
              onFileUpload={handleFileUpload}
              onDeleteAudioFile={handleDeleteAudioFile}
              isUploading={isUploading}
              uploadProgress={uploadProgress}
              onRefresh={fetchAudioFiles}
              onStartAnalysis={handleStartAnalysis}
              isAnalyzing={isAnalyzing}
              attachedContextCount={selectedContextPaths.length}
              attachedContextNames={selectedContextNames}
            />

            <ContextFilesCard
              contextFiles={contextFiles}
              selectedPaths={selectedContextPaths}
              onToggleSelect={handleToggleContext}
              onSelectAll={handleSelectAllContext}
              onDeselectAll={handleDeselectAllContext}
              onUploadContext={handleUploadContext}
              onDeleteContextFile={handleDeleteContextFile}
              isUploading={isUploadingContext}
              isAnalyzing={isAnalyzing}
            />

            <VideoUploadCard
              onExtractedAudio={(file) => {
                fetchAudioFiles();
                setSelectedFile(file);
              }}
              isAnalyzing={isAnalyzing}
            />
          </aside>

          {/* Right Column: Active Progress or Meeting Report */}
          <section className="lg:col-span-7 xl:col-span-8 space-y-6 w-full min-w-0">
            {isAnalyzing && (
              <AnalysisProgress
                statusText={statusText}
                fileName={selectedFile?.name || 'audio recording'}
                streamingLength={streamingContent.length}
                activeModel={activeModel}
                contextFiles={activeContextFiles}
              />
            )}

            {analysisResult ? (
              <OutputViewer
                data={analysisResult}
                onReAnalyze={handleStartAnalysis}
                isStreaming={isAnalyzing}
              />
            ) : !isAnalyzing ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 sm:p-14 text-center shadow-xs flex flex-col items-center justify-center min-h-[420px] relative overflow-hidden">
                <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mb-4 text-indigo-600 shadow-xs">
                  <FileAudio className="w-7 h-7" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2">
                  Ready to Analyze Meeting
                </h3>
                <p className="text-xs text-slate-500 max-w-md leading-relaxed mb-6 font-sans">
                  {selectedFile ? (
                    <>
                      Recording <span className="font-medium text-slate-700">{selectedFile.name}</span> ready.
                      {selectedContextPaths.length > 0 && (
                        <> With <span className="font-semibold text-indigo-600">{selectedContextPaths.length} context file(s)</span> attached.</>
                      )} Click <span className="font-semibold text-indigo-600">"Analyze Meeting Recording"</span> to synthesize audio and presentation slides into action items.
                    </>
                  ) : (
                    <>
                      Upload an audio recording (<span className="text-indigo-600 font-medium">.m4a</span>, <span className="text-indigo-600 font-medium">.mp3</span>, <span className="text-indigo-600 font-medium">.wav</span>) and optionally attach your presentation slide deck (<span className="text-rose-600 font-medium">.pdf</span>) to start analyzing.
                    </>
                  )}
                </p>
                <div className="flex items-center gap-3 text-xs font-medium text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-indigo-500"></span> Gemini 3.7 Flash
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span> High Thinking Enabled
                  </span>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      </main>

      {/* Clean Light Footer */}
      <footer className="px-6 sm:px-8 py-3.5 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 font-medium mt-auto">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-1.5">
            <span>Model:</span>
            <span className="text-indigo-600 font-semibold">Gemini 3.7 Flash</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span>Thinking:</span>
            <span className="text-slate-700 font-medium">High</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span>Audio Resolution:</span>
            <span className="text-slate-700 font-medium">High</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span>Workspace Connected</span>
        </div>
      </footer>
    </div>
  );
}
