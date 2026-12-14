import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';

interface CameraModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onCapture: (file: File) => void;
}

export const CameraModal: React.FC<CameraModalProps> = ({
  open,
  title = 'Fotografiar Ticket / Documento',
  onClose,
  onCapture,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setReady(false);
  }, []);

  const startCamera = useCallback(
    async (facing: 'environment' | 'user') => {
      stopStream();
      setErrorMsg(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg(
          'Tu navegador no expone la cámara en directo en este contexto. Usa el botón "Cámara del sistema / Galería" de abajo.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any available camera (e.g. desktop webcam without environment facingMode)
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Permiso de cámara denegado. Concédelo en la barra del navegador o usa el botón de cámara nativa abajo.'
            : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No se detectó ninguna cámara conectada en este dispositivo. Puedes subir una foto o PDF desde tu galería.'
            : 'No se pudo iniciar la cámara en directo. Usa el botón de cámara del sistema / galería abajo.';
        setErrorMsg(msg);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (open) {
      void startCamera(facingMode);
    } else {
      stopStream();
    }
    return () => stopStream();
  }, [open, facingMode, startCamera, stopStream]);

  if (!open) return null;

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `ticket-${Date.now()}.jpg`, { type: 'image/jpeg' });
        stopStream();
        onCapture(file);
        onClose();
      },
      'image/jpeg',
      0.92
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-2xl rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-emerald-400" />
            <h3 className="font-bold text-sm text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-black flex-1 min-h-[280px] sm:min-h-[380px] flex items-center justify-center overflow-hidden">
          {errorMsg ? (
            <div className="p-6 text-center space-y-3 max-w-md">
              <p className="text-sm text-amber-300 font-medium">{errorMsg}</p>
              <p className="text-xs text-zinc-400">
                Puedes usar el botón nativo de abajo para abrir la cámara de tu móvil o elegir una imagen.
              </p>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                autoPlay
                muted
                className="w-full h-full max-h-[60vh] object-contain"
              />
              {/* Receipt alignment guide */}
              <div className="pointer-events-none absolute inset-6 sm:inset-10 border-2 border-dashed border-emerald-400/50 rounded-xl flex items-end justify-center pb-2">
                <span className="px-2.5 py-0.5 rounded-full bg-black/60 text-[11px] text-emerald-300 font-medium">
                  Encuadra el ticket con buena luz
                </span>
              </div>
            </>
          )}
        </div>

        {/* Footer Controls */}
        <div className="p-4 border-t border-zinc-800 bg-zinc-950 flex flex-wrap items-center justify-between gap-3">
          {/* Native OS camera / gallery fallback using <label> (never blocked on iOS/Android) */}
          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 cursor-pointer">
            <Upload className="w-4 h-4 text-emerald-400" />
            <span>Cámara nativa / Galería</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  stopStream();
                  onCapture(f);
                  onClose();
                }
                e.target.value = '';
              }}
            />
          </label>

          <div className="flex items-center gap-2">
            {!errorMsg && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-300 cursor-pointer"
                title="Cambiar cámara frontal / trasera"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Voltear</span>
              </button>
            )}

            <button
              type="button"
              disabled={!ready}
              onClick={handleCapturePhoto}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-extrabold text-sm transition cursor-pointer"
            >
              <Camera className="w-4 h-4 stroke-[2.3]" />
              <span>Capturar Foto</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
