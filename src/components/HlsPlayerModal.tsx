import Hls from 'hls.js';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Channel } from '../types';

export interface PlayerMediaItem {
  itemType: 'channel' | 'movie' | 'episode';
  itemId: string;
  title: string;
  subtitle: string;
  streamUrl: string;
  posterUrl?: string;
  seriesId?: string;
  seasonId?: string;
  episodeNumber?: number;
  resumeSeconds?: number;
  channelList?: Channel[];
  hasNextEpisode?: boolean;
  onNextEpisode?: () => void;
}

interface HlsPlayerModalProps {
  media: PlayerMediaItem;
  onClose: () => void;
  onSelectChannel?: (channel: Channel) => void;
  onSaveProgress: (
    itemType: 'channel' | 'movie' | 'episode',
    itemId: string,
    progressSeconds: number,
    durationSeconds: number,
    completed: boolean
  ) => void;
}

function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '00:00';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const HlsPlayerModal: React.FC<HlsPlayerModalProps> = ({
  media,
  onClose,
  onSelectChannel,
  onSaveProgress,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [buffering, setBuffering] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  const [useVlcProxy, setUseVlcProxy] = useState(true);
  const proxyFallbackTriedRef = useRef(false);

  const [levels, setLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [currentLevel, setCurrentLevel] = useState<number>(-1);
  const [subtitles, setSubtitles] = useState<Array<{ index: number; label: string }>>([]);
  const [currentSubtitle, setCurrentSubtitle] = useState<number>(-1);
  const [openMenu, setOpenMenu] = useState<'none' | 'quality' | 'subtitles'>('none');

  const isLive = media.itemType === 'channel';
  const canUseProxy = /^https?:\/\//i.test(media.streamUrl);
  const effectiveStreamUrl =
    useVlcProxy && canUseProxy
      ? `${window.location.origin}/api/stream/proxy?url=${encodeURIComponent(media.streamUrl)}`
      : media.streamUrl;

  const resetHideTimer = useCallback(() => {
    setShowControls(true);
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (isPlaying && openMenu === 'none') {
        setShowControls(false);
      }
    }, 4000);
  }, [isPlaying, openMenu]);

  const persistCurrentProgress = useCallback(
    (completedFlag = false) => {
      const video = videoRef.current;
      if (!video) return;
      const pos = Math.floor(video.currentTime || 0);
      const dur = Math.floor(video.duration || 0);
      onSaveProgress(media.itemType, media.itemId, pos, dur, completedFlag);
    },
    [media.itemId, media.itemType, onSaveProgress]
  );

  useEffect(() => {
    proxyFallbackTriedRef.current = false;
    setUseVlcProxy(true);
  }, [media.streamUrl, media.itemId, media.itemType]);

  // Initialize HLS.js or native HLS playback (with VLC/3.0.0-git LibVLC/3.0.0-git proxy support)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setErrorMsg(null);
    setBuffering(true);
    setLevels([]);
    setSubtitles([]);
    setCurrentLevel(-1);
    setCurrentSubtitle(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const startPlayback = () => {
      if (!isLive && media.resumeSeconds && media.resumeSeconds > 5) {
        video.currentTime = media.resumeSeconds;
      }
      video.volume = volume;
      video.muted = isMuted;
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    };

    const isProgressiveFile = /\.(mp4|m4v|webm|mov)(\?|$)/i.test(media.streamUrl);
    const shouldUseHlsJs =
      Hls.isSupported() && (media.streamUrl.toLowerCase().includes('.m3u8') || !isProgressiveFile);

    let removeLoadedMetadataListener: (() => void) | null = null;

    if (shouldUseHlsJs) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: isLive,
        backBufferLength: 60,
      });
      hlsRef.current = hls;

      hls.loadSource(effectiveStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        setBuffering(false);
        const mappedLevels = data.levels.map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `${Math.round((lvl.bitrate || 0) / 1000)} kbps`,
        }));
        setLevels(mappedLevels);
        startPlayback();
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_evt, data) => {
        const tracks = (data.subtitleTracks || []).map((t, idx) => ({
          index: idx,
          label: t.name || t.lang || `Legenda ${idx + 1}`,
        }));
        setSubtitles(tracks);
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (useVlcProxy && !proxyFallbackTriedRef.current && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            proxyFallbackTriedRef.current = true;
            setUseVlcProxy(false);
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setErrorMsg('Falha de conexão com o stream. Tentando reconectar...');
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            setErrorMsg('Erro na decodificação de mídia. Recuperando reprodução...');
            hls.recoverMediaError();
          } else {
            setErrorMsg('Não foi possível reproduzir esta transmissão no momento.');
            setBuffering(false);
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl') || isProgressiveFile) {
      video.src = effectiveStreamUrl;
      video.addEventListener('loadedmetadata', startPlayback, { once: true });
      removeLoadedMetadataListener = () => {
        video.removeEventListener('loadedmetadata', startPlayback);
      };
    } else {
      setErrorMsg('Este navegador não suporta reprodução HLS M3U8.');
      setBuffering(false);
    }

    return () => {
      if (removeLoadedMetadataListener) {
        removeLoadedMetadataListener();
      }
      persistCurrentProgress(false);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [effectiveStreamUrl, media.streamUrl, media.itemId, media.itemType, retrySeed, useVlcProxy]);

  // Periodic progress save every 10 seconds
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (isPlaying) {
        persistCurrentProgress(false);
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [isPlaying, persistCurrentProgress]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      video.pause();
      setIsPlaying(false);
      persistCurrentProgress(false);
    }
    resetHideTimer();
  }, [persistCurrentProgress, resetHideTimer]);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || isLive) return;
      video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
      resetHideTimer();
    },
    [isLive, resetHideTimer]
  );

  const switchChannelBy = useCallback(
    (offset: number) => {
      if (!isLive || !media.channelList || !onSelectChannel || media.channelList.length === 0) return;
      const idx = media.channelList.findIndex((c) => c.id === media.itemId);
      if (idx === -1) return;
      const nextIdx = (idx + offset + media.channelList.length) % media.channelList.length;
      onSelectChannel(media.channelList[nextIdx]);
    },
    [isLive, media.channelList, media.itemId, onSelectChannel]
  );

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  // TV Remote / Keyboard controls inside player
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        persistCurrentProgress(false);
        onClose();
        return;
      }
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'MediaPlayPause') {
        if (document.activeElement?.tagName !== 'BUTTON' && document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
          togglePlay();
        }
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === 'ArrowUp' && isLive) {
        e.preventDefault();
        switchChannelBy(-1);
      } else if (e.key === 'ArrowDown' && isLive) {
        e.preventDefault();
        switchChannelBy(1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setIsMuted((prev) => {
          const next = !prev;
          if (videoRef.current) videoRef.current.muted = next;
          return next;
        });
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isLive, onClose, persistCurrentProgress, seekBy, switchChannelBy, toggleFullscreen, togglePlay]);

  const handleQualitySelect = (levelIndex: number) => {
    setCurrentLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    setOpenMenu('none');
  };

  const handleSubtitleSelect = (trackIndex: number) => {
    setCurrentSubtitle(trackIndex);
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = trackIndex;
    }
    setOpenMenu('none');
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={resetHideTimer}
      onClick={resetHideTimer}
      className="fixed inset-0 z-50 flex flex-col bg-black select-none"
    >
      <video
        ref={videoRef}
        className="h-full w-full object-contain"
        playsInline
        onWaiting={() => setBuffering(true)}
        onPlaying={() => {
          setBuffering(false);
          setErrorMsg(null);
          setIsPlaying(true);
        }}
        onTimeUpdate={() => {
          if (videoRef.current) {
            setCurrentTime(videoRef.current.currentTime);
            setDuration(videoRef.current.duration || 0);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          persistCurrentProgress(true);
          if (media.hasNextEpisode && media.onNextEpisode) {
            media.onNextEpisode();
          }
        }}
        onError={() => {
          if (useVlcProxy && !proxyFallbackTriedRef.current) {
            proxyFallbackTriedRef.current = true;
            setUseVlcProxy(false);
            return;
          }
          setErrorMsg('Erro ao carregar o fluxo de vídeo. Verifique a conexão ou a URL M3U8.');
          setBuffering(false);
        }}
      />

      {/* Buffering indicator */}
      {buffering && !errorMsg && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-[#0A162B]/90 px-6 py-4 border border-[#1E3B68]">
            <RefreshCw className="h-7 w-7 animate-spin text-[#F97316]" />
            <span className="text-sm font-medium text-slate-200">Carregando transmissão HD...</span>
          </div>
        </div>
      )}

      {/* Connection error overlay */}
      {errorMsg && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#060D1A]/85 p-6">
          <div className="max-w-md rounded-2xl bg-[#0C1A32] border border-[#234375] p-6 text-center shadow-2xl">
            <AlertTriangle className="mx-auto mb-3 h-10 w-10 text-[#F97316]" />
            <h3 className="font-display text-lg font-bold text-white mb-2">Conexão Interrompida</h3>
            <p className="text-sm text-slate-300 mb-5">{errorMsg}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  proxyFallbackTriedRef.current = false;
                  setRetrySeed((s) => s + 1);
                }}
                className="flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#EA580C] transition-colors"
              >
                <RefreshCw className="h-4 w-4" />
                Tentar novamente
              </button>
              {canUseProxy && (
                <button
                  type="button"
                  onClick={() => setUseVlcProxy((v) => !v)}
                  className="rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-4 py-2.5 text-sm font-medium text-slate-200 hover:border-[#F97316] transition-colors"
                >
                  {useVlcProxy ? 'Tentar Modo Direto' : 'Usar UA VLC Proxy'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  persistCurrentProgress(false);
                  onClose();
                }}
                className="rounded-lg bg-[#162C4E] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-[#1E3A66] transition-colors"
              >
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Overlay Bar */}
      <div
        className={`absolute top-0 left-0 right-0 flex items-center justify-between gap-4 bg-gradient-to-b from-black/90 via-black/50 to-transparent px-6 py-5 transition-opacity duration-200 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => {
              persistCurrentProgress(false);
              onClose();
            }}
            className="flex items-center gap-2 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isLive ? 'Lista de canais' : 'Voltar'}</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {isLive && (
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F97316] shrink-0">
                  <span className="h-2 w-2 rounded-full bg-[#F97316]" />
                  AO VIVO
                </span>
              )}
              <h2 className="font-display text-lg font-bold text-white truncate">{media.title}</h2>
            </div>
            <p className="text-xs text-slate-300 truncate">{media.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canUseProxy && (
            <button
              type="button"
              onClick={() => setUseVlcProxy((v) => !v)}
              title="Alternar User-Agent VLC/3.0.0-git LibVLC/3.0.0-git via proxy ou reprodução direta"
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                useVlcProxy
                  ? 'bg-[#132C54]/90 border-[#F97316] text-white'
                  : 'bg-[#0D1E3A]/90 border-[#1E3B68] text-slate-300 hover:border-[#F97316]'
              }`}
            >
              {useVlcProxy ? 'UA: VLC/3.0.0' : 'Modo Direto'}
            </button>
          )}
          {isLive && media.channelList && media.channelList.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => switchChannelBy(-1)}
                title="Canal anterior (Seta Cima)"
                className="flex items-center gap-1.5 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[#F97316]"
              >
                <ChevronUp className="h-4 w-4 text-[#F97316]" />
                <span>Canal Ant.</span>
              </button>
              <button
                type="button"
                onClick={() => switchChannelBy(1)}
                title="Próximo canal (Seta Baixo)"
                className="flex items-center gap-1.5 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[#F97316]"
              >
                <ChevronDown className="h-4 w-4 text-[#F97316]" />
                <span>Próx. Canal</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div
        className={`absolute bottom-0 left-0 right-0 flex flex-col gap-3 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-6 py-5 transition-opacity duration-200 ${
          showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* VOD Progress Slider */}
        {!isLive && (
          <div className="flex items-center gap-3">
            <span className="font-mono-tabular text-xs text-slate-300 w-14 text-right">
              {formatTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              value={Math.min(currentTime, duration || 100)}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (videoRef.current) videoRef.current.currentTime = val;
                setCurrentTime(val);
              }}
              className="h-1.5 w-full cursor-pointer accent-[#F97316]"
            />
            <span className="font-mono-tabular text-xs text-slate-300 w-14">
              {formatTime(duration)}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#F97316] text-white hover:bg-[#EA580C] transition-colors"
              aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            >
              {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current ml-0.5" />}
            </button>

            {!isLive && (
              <>
                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  className="flex h-10 items-center gap-1 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3 text-xs font-medium text-slate-200 hover:border-[#F97316]"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>10s</span>
                </button>
                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  className="flex h-10 items-center gap-1 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3 text-xs font-medium text-slate-200 hover:border-[#F97316]"
                >
                  <RotateCw className="h-4 w-4" />
                  <span>10s</span>
                </button>
              </>
            )}

            {/* Volume */}
            <div className="flex items-center gap-2 ml-2">
              <button
                type="button"
                onClick={() => {
                  const next = !isMuted;
                  setIsMuted(next);
                  if (videoRef.current) videoRef.current.muted = next;
                }}
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] text-slate-200 hover:border-[#F97316]"
                aria-label="Mudo"
              >
                {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setIsMuted(v === 0);
                  if (videoRef.current) {
                    videoRef.current.volume = v;
                    videoRef.current.muted = v === 0;
                  }
                }}
                className="hidden sm:block w-24 h-1.5 cursor-pointer accent-[#F97316]"
              />
            </div>
          </div>

          <div className="relative flex items-center gap-2">
            {media.hasNextEpisode && media.onNextEpisode && (
              <button
                type="button"
                onClick={media.onNextEpisode}
                className="flex h-10 items-center gap-2 rounded-lg bg-[#1E3A66] border border-[#2F5899] px-3.5 text-xs font-semibold text-white hover:bg-[#274B85]"
              >
                <span>Próximo Episódio</span>
                <SkipForward className="h-4 w-4 text-[#F97316]" />
              </button>
            )}

            {/* Subtitle Track Selector */}
            {subtitles.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'subtitles' ? 'none' : 'subtitles')}
                  className="flex h-10 items-center gap-1.5 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3 text-xs font-medium text-slate-200 hover:border-[#F97316]"
                >
                  <Subtitles className="h-4 w-4" />
                  <span>Legendas</span>
                </button>
                {openMenu === 'subtitles' && (
                  <div className="absolute bottom-12 right-0 w-44 rounded-xl bg-[#0B172C] border border-[#1E3B68] p-1.5 shadow-xl">
                    <button
                      type="button"
                      onClick={() => handleSubtitleSelect(-1)}
                      className={`w-full text-left rounded-lg px-3 py-2 text-xs ${
                        currentSubtitle === -1 ? 'bg-[#F97316] text-white font-semibold' : 'text-slate-200 hover:bg-[#14284A]'
                      }`}
                    >
                      Desativadas
                    </button>
                    {subtitles.map((sub) => (
                      <button
                        key={sub.index}
                        type="button"
                        onClick={() => handleSubtitleSelect(sub.index)}
                        className={`w-full text-left rounded-lg px-3 py-2 text-xs ${
                          currentSubtitle === sub.index ? 'bg-[#F97316] text-white font-semibold' : 'text-slate-200 hover:bg-[#14284A]'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quality Selector */}
            {levels.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'quality' ? 'none' : 'quality')}
                  className="flex h-10 items-center gap-1.5 rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] px-3 text-xs font-medium text-slate-200 hover:border-[#F97316]"
                >
                  <Settings className="h-4 w-4" />
                  <span>{currentLevel === -1 ? 'Auto' : levels.find((l) => l.index === currentLevel)?.label || 'HD'}</span>
                </button>
                {openMenu === 'quality' && (
                  <div className="absolute bottom-12 right-0 w-36 rounded-xl bg-[#0B172C] border border-[#1E3B68] p-1.5 shadow-xl">
                    <button
                      type="button"
                      onClick={() => handleQualitySelect(-1)}
                      className={`w-full text-left rounded-lg px-3 py-2 text-xs ${
                        currentLevel === -1 ? 'bg-[#F97316] text-white font-semibold' : 'text-slate-200 hover:bg-[#14284A]'
                      }`}
                    >
                      Automática
                    </button>
                    {levels.map((lvl) => (
                      <button
                        key={lvl.index}
                        type="button"
                        onClick={() => handleQualitySelect(lvl.index)}
                        className={`w-full text-left rounded-lg px-3 py-2 text-xs ${
                          currentLevel === lvl.index ? 'bg-[#F97316] text-white font-semibold' : 'text-slate-200 hover:bg-[#14284A]'
                        }`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0D1E3A]/90 border border-[#1E3B68] text-slate-200 hover:border-[#F97316]"
              aria-label="Tela cheia"
            >
              {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
