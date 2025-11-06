'use client';

import React, { useState } from 'react';

type Status = 'idle' | 'uploading' | 'processing' | 'done' | 'error';

interface TranscriptResponse {
  taskId: string;
  statusText: string;
  transcript: string;
  rawResult?: string;
}

interface UploadResponse {
  objectKey: string;
  fileURL: string;
  taskId: string;
  statusText: string;
}

type ToastType = 'success' | 'error' | 'info';

interface ToastState {
  open: boolean;
  message: string;
  type: ToastType;
}

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:8080';

export default function VoiceTranscriber() {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [statusText, setStatusText] = useState<string>('');
  const [taskId, setTaskId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<string>('');
  const [isPolling, setIsPolling] = useState(false);
  const [toast, setToast] = useState<ToastState>({
    open: false,
    message: '',
    type: 'info',
  });

  function showToast(message: string, type: ToastType = 'info') {
    setToast({ open: true, message, type });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, open: false }));
    }, 3000);
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('audio/')) {
      showToast('File harus audio (mp3/wav).', 'error');
      return;
    }
    setFile(f);
    setTranscript('');
    setTaskId(null);
    setStatus('idle');
    setStatusText('');
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      showToast('Pilih file audio dulu ya.', 'error');
      return;
    }

    try {
      setStatus('uploading');
      setStatusText('Mengupload audio ke server...');
      setTranscript('');

      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${API_BASE_URL}/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        console.error('Upload error', await res.text());
        throw new Error('UPLOAD_FAILED');
      }

      const data = (await res.json()) as UploadResponse;
      setTaskId(data.taskId);
      setStatus('processing');
      setStatusText('Audio diterima. Sedang diproses AI...');

      showToast('Upload berhasil, lagi dianalisis 🎧', 'success');

      // mulai polling
      await pollTranscript(data.taskId);
    } catch (err) {
      console.error(err);
      setStatus('error');
      setStatusText('Terjadi kesalahan saat upload atau submit ke AI.');
      showToast(
        'Gagal memproses audio. Coba lagi sebentar lagi ya.',
        'error'
      );
    }
  }

  async function pollTranscript(taskId: string) {
    setIsPolling(true);
    try {
      const maxAttempts = 40; // misal ~2 menit (40 * 3 detik)
      const delayMs = 3000;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const res = await fetch(
          `${API_BASE_URL}/transcript?taskId=${encodeURIComponent(taskId)}`
        );

        if (!res.ok) {
          console.error('Transcript fetch error', await res.text());
          throw new Error('TRANSCRIPT_REQUEST_FAILED');
        }

        const data = (await res.json()) as TranscriptResponse;
        setStatusText(data.statusText);

        if (data.statusText === 'QUEUEING' || data.statusText === 'RUNNING') {
          // masih proses, lanjut polling
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }

        if (data.statusText === 'SUCCESS') {
          setTranscript(data.transcript || '');
          setStatus('done');

          if (!data.transcript) {
            showToast(
              'Proses berhasil, tapi tidak ada teks yang terdeteksi dari audio.',
              'info'
            );
          } else {
            showToast('Transkrip siap! 🎉', 'success');
          }
          setIsPolling(false);
          return;
        }

        // status lain = error dari sisi AI
        console.warn('Unexpected statusText from ISI:', data.statusText);
        setStatus('error');
        showToast(
          'AI tidak bisa memproses audio ini. Coba rekaman lain atau format lain.',
          'error'
        );
        setIsPolling(false);
        return;
      }

      // timeout polling
      setStatus('error');
      showToast(
        'Proses terlalu lama. Coba lagi dengan audio yang lebih pendek.',
        'error'
      );
    } catch (err) {
      console.error(err);
      setStatus('error');
      showToast(
        'Gagal mengambil hasil transkrip. Coba lagi beberapa saat lagi.',
        'error'
      );
    } finally {
      setIsPolling(false);
    }
  }

  const disabled =
    status === 'uploading' || status === 'processing' || isPolling;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50 flex items-center justify-center px-4">
      {/* Card utama */}
      <div className="w-full max-w-2xl rounded-3xl bg-slate-900/70 border border-slate-800 shadow-2xl shadow-slate-900/60 backdrop-blur-xl p-6 md:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight">
              Voice to Text Studio
            </h1>
            <p className="text-sm md:text-base text-slate-400 mt-1">
              Upload audio (MP3/WAV) → dianalisis oleh Alibaba Cloud ISI →{' '}
              <span className="text-sky-400">langsung jadi teks.</span>
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            Live · Connected
          </span>
        </div>

        {/* Form upload */}
        <form
          onSubmit={handleUpload}
          className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-4"
        >
          <label
            htmlFor="audio"
            className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700 bg-slate-900/60 px-4 py-6 cursor-pointer hover:border-sky-500/70 hover:bg-slate-900 transition-all"
          >
            <span className="text-sm font-medium text-slate-200">
              {file ? 'Ganti file audio' : 'Pilih file audio untuk di-upload'}
            </span>
            <span className="text-xs text-slate-400">
              Format disarankan: <span className="font-semibold">WAV 16kHz</span> atau{' '}
              <span className="font-semibold">MP3</span> berdurasi pendek.
            </span>
            <span className="mt-1 text-[11px] text-slate-500">
              Drag & drop juga boleh (kalau browser support).
            </span>
            <input
              id="audio"
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={onFileChange}
            />
          </label>

          {file && (
            <div className="flex items-center justify-between rounded-xl bg-slate-900 px-3 py-2 text-xs text-slate-300 border border-slate-800">
              <div className="truncate">
                <span className="font-medium text-sky-300">
                  {file.name}
                </span>
                <span className="ml-2 text-slate-500">
                  ({(file.size / 1024 / 1024).toFixed(2)} MB)
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setTranscript('');
                  setTaskId(null);
                  setStatus('idle');
                  setStatusText('');
                }}
                className="text-[11px] text-slate-400 hover:text-rose-300 transition-colors"
              >
                Hapus
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={disabled || !file}
            className={`w-full inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium transition-all
              ${
                disabled || !file
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  : 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/30'
              }`}
          >
            {status === 'uploading'
              ? 'Mengupload...'
              : status === 'processing'
              ? 'Sedang dianalisis...'
              : 'Upload & Transcribe'}
          </button>

          {/* Status kecil */}
          <div className="flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === 'processing' || isPolling
                    ? 'bg-amber-400 animate-pulse'
                    : status === 'done'
                    ? 'bg-emerald-400'
                    : status === 'error'
                    ? 'bg-rose-400'
                    : 'bg-slate-500'
                }`}
              />
              <span>
                {status === 'idle' && 'Siap menerima file audio.'}
                {status === 'uploading' && 'Mengupload audio ke server...'}
                {status === 'processing' &&
                  'Menunggu hasil transkripsi dari AI...'}
                {status === 'done' && 'Selesai diproses.'}
                {status === 'error' &&
                  'Terjadi kesalahan. Coba ulangi beberapa saat lagi.'}
              </span>
            </div>
            {taskId && (
              <span className="text-[11px] text-slate-500">
                Task ID: <span className="font-mono">{taskId}</span>
              </span>
            )}
          </div>

          {statusText && (
            <div className="mt-1 text-[11px] text-slate-500">
              Status engine: <span className="font-mono">{statusText}</span>
            </div>
          )}
        </form>

        {/* Hasil transkrip */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Hasil Transkrip
            </h2>
            <span className="text-[11px] text-slate-500">
              {transcript
                ? 'Kamu bisa copy teks ini.'
                : 'Belum ada transkrip. Upload audio dulu.'}
            </span>
          </div>

          <div className="min-h-[120px] max-h-56 overflow-auto rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-2 text-sm leading-relaxed text-slate-100">
            {transcript ? (
              <p className="whitespace-pre-wrap">{transcript}</p>
            ) : (
              <p className="text-slate-500 text-sm">
                Teks transkrip akan muncul di sini setelah proses selesai.
              </p>
            )}
          </div>

          {transcript && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    .writeText(transcript)
                    .then(() => showToast('Transkrip disalin ke clipboard.', 'success'))
                    .catch(() => showToast('Gagal menyalin teks.', 'error'));
                }}
                className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors"
              >
                Copy teks
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Toast */}
      <Toast open={toast.open} message={toast.message} type={toast.type} />
    </div>
  );
}

function Toast({ open, message, type }: ToastState) {
  if (!open) return null;

  const base =
    'fixed top-4 right-4 z-50 rounded-xl px-4 py-2 text-sm shadow-lg backdrop-blur bg-slate-900/90 border flex items-center gap-2';

  const variant =
    type === 'success'
      ? 'border-emerald-500/60 text-emerald-200'
      : type === 'error'
      ? 'border-rose-500/60 text-rose-200'
      : 'border-sky-500/60 text-sky-200';

  return (
    <div className={`${base} ${variant} animate-[fadeIn_0.2s_ease-out]`}>
      <span className="text-lg">
        {type === 'success' ? '✓' : type === 'error' ? '!' : 'ℹ'}
      </span>
      <span>{message}</span>
      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(-6px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );
}
