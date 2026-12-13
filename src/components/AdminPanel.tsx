import JSZip from 'jszip';
import {
  Activity,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileText,
  Film,
  KeyRound,
  LayoutDashboard,
  Link2Off,
  Lock,
  LogOut,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  Tv,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  adminAddSeason,
  adminClearAllChannels,
  adminDeleteChannel,
  adminDeleteEpisode,
  adminDeleteMovie,
  adminDeleteSeries,
  adminDeleteUser,
  adminSaveChannel,
  adminSaveEpisode,
  adminSaveMovie,
  adminSaveSeries,
  adminSaveUser,
  adminUserQuickAction,
  fetchAdminChannels,
  fetchAdminDashboard,
  fetchAdminLogs,
  fetchAdminMovies,
  fetchAdminSeries,
  fetchAdminUsers,
  seedInitialCatalogOnce,
  setupAdminSecurityConfig,
} from '../lib/firestoreRepo';
import type {
  ActivityLog,
  AdminDashboardStats,
  Channel,
  Episode,
  Movie,
  Series,
  SubscriberUser,
} from '../types';
import { BrandMark } from './BrandMark';
import { useFirebase } from './FirebaseProvider';

type AdminTab = 'dashboard' | 'users' | 'channels' | 'movies' | 'series' | 'logs' | 'roku' | 'android';

interface AdminPanelProps {
  adminUsername: string;
  onLogout: () => void;
  onGoToTvApp: () => void;
}

const STATUS_LABELS: Record<string, { label: string; colorClass: string }> = {
  active: { label: 'Ativo', colorClass: 'text-emerald-400' },
  blocked: { label: 'Bloqueado', colorClass: 'text-red-400' },
  expired: { label: 'Expirado', colorClass: 'text-amber-400' },
  inactive: { label: 'Inativo', colorClass: 'text-slate-400' },
};

export const AdminPanel: React.FC<AdminPanelProps> = ({
  adminUsername,
  onLogout,
  onGoToTvApp,
}) => {
  const { getIdToken } = useFirebase();
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [users, setUsers] = useState<SubscriberUser[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [seriesList, setSeriesList] = useState<Series[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('all');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // User Modal
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SubscriberUser | null>(null);
  const [userForm, setUserForm] = useState({
    name: '',
    username: '',
    password: '',
    expires_at: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    status: 'active',
    device_limit: 2,
    notes: '',
  });

  // Channel Modal & Stream Testing
  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<Channel | null>(null);
  const [channelForm, setChannelForm] = useState({
    name: '',
    logo_url: '',
    stream_url: '',
    category: 'Geral',
    description: '',
    status: 'active' as 'active' | 'inactive',
    sort_order: 1,
    is_adult: false,
    password: '',
    remove_password: false,
  });
  const [testingChannelId, setTestingChannelId] = useState<string | null>(null);
  const [channelTestResults, setChannelTestResults] = useState<Record<string, string>>({});

  // Movie Modal
  const [movieModalOpen, setMovieModalOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);
  const [movieForm, setMovieForm] = useState({
    title: '',
    poster_url: '',
    banner_url: '',
    description: '',
    genre: 'Ação',
    release_year: 2026,
    rating: '14+',
    duration_minutes: 110,
    stream_url: '',
    trailer_url: '',
    featured: false,
    status: 'active' as 'active' | 'inactive',
  });

  // Series & Episode Modals
  const [seriesModalOpen, setSeriesModalOpen] = useState(false);
  const [editingSeries, setEditingSeries] = useState<Series | null>(null);
  const [seriesForm, setSeriesForm] = useState({
    title: '',
    poster_url: '',
    banner_url: '',
    description: '',
    genre: 'Drama',
    release_year: 2026,
    rating: '14+',
    featured: false,
    status: 'active' as 'active' | 'inactive',
  });
  const [episodeTarget, setEpisodeTarget] = useState<{ seriesId: string; seasonId: string } | null>(null);
  const [editingEpisode, setEditingEpisode] = useState<Episode | null>(null);
  const [episodeForm, setEpisodeForm] = useState({
    episode_number: 1,
    title: '',
    description: '',
    duration_minutes: 45,
    stream_url: '',
    status: 'active' as 'active' | 'inactive',
  });

  const [downloadingAndroid, setDownloadingAndroid] = useState(false);
  const [downloadingRoku, setDownloadingRoku] = useState(false);
  const [copiedM3u, setCopiedM3u] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [securityForm, setSecurityForm] = useState({
    username: adminUsername,
    password: '',
    confirmPassword: '',
  });
  const [savingSecurity, setSavingSecurity] = useState(false);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 4500);
  };

  const apiFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      const idToken = await getIdToken();
      if (!idToken) {
        onLogout();
        throw new Error('Autenticação Firebase expirada.');
      }
      const res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(init?.headers || {}),
        },
      });
      if (res.status === 401 || res.status === 403) {
        onLogout();
        throw new Error('Sessão administrativa expirada.');
      }
      return res;
    },
    [getIdToken, onLogout]
  );

  const loadDashboard = useCallback(async () => {
    try {
      const data = await fetchAdminDashboard(adminUsername);
      setStats(data);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao carregar dashboard.');
    }
  }, [adminUsername]);

  const loadUsers = useCallback(async () => {
    try {
      const list = await fetchAdminUsers(userSearch, userStatusFilter);
      setUsers(list);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao carregar assinantes.');
    }
  }, [userSearch, userStatusFilter]);

  const loadChannels = useCallback(async () => {
    try {
      setChannels(await fetchAdminChannels());
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao carregar canais.');
    }
  }, []);

  const loadMovies = useCallback(async () => {
    try {
      setMovies(await fetchAdminMovies());
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao carregar filmes.');
    }
  }, []);

  const loadSeries = useCallback(async () => {
    try {
      setSeriesList(await fetchAdminSeries());
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao carregar séries.');
    }
  }, []);

  const loadLogs = useCallback(async () => {
    try {
      setLogs(await fetchAdminLogs());
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao carregar logs.');
    }
  }, []);

  useEffect(() => {
    if (tab === 'dashboard') loadDashboard();
    if (tab === 'users') loadUsers();
    if (tab === 'channels') loadChannels();
    if (tab === 'movies') loadMovies();
    if (tab === 'series') loadSeries();
    if (tab === 'logs') loadLogs();
  }, [tab, loadDashboard, loadUsers, loadChannels, loadMovies, loadSeries, loadLogs]);

  // User Actions
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveUser(editingUser, userForm, adminUsername);
      setUserModalOpen(false);
      showToast('ok', editingUser ? 'Usuário atualizado no Firestore.' : 'Usuário criado e liberado.');
      loadUsers();
      loadDashboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar usuário.');
    }
  };

  const handleUserQuickAction = async (
    user: SubscriberUser,
    action: 'block' | 'unblock' | 'activate' | 'deactivate' | 'renew' | 'revoke_sessions' | 'reset_claim',
    days = 30
  ) => {
    try {
      await adminUserQuickAction(user, action, adminUsername, days);
      showToast(
        'ok',
        action === 'reset_claim'
          ? 'Vínculo de acesso liberado para novo dispositivo.'
          : 'Ação de acesso aplicada.'
      );
      loadUsers();
      loadDashboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao aplicar ação.');
    }
  };

  const handleDeleteUser = async (user: SubscriberUser) => {
    try {
      await adminDeleteUser(user, adminUsername);
      showToast('ok', 'Usuário excluído.');
      loadUsers();
      loadDashboard();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao excluir usuário.');
    }
  };

  // Channel Actions
  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveChannel(editingChannel, channelForm, adminUsername);
      setChannelModalOpen(false);
      showToast('ok', editingChannel ? 'Canal atualizado.' : 'Canal cadastrado.');
      loadChannels();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar canal.');
    }
  };

  const handleTestChannel = async (ch: Channel) => {
    setTestingChannelId(ch.id);
    try {
      const res = await apiFetch('/api/admin/channels/test', {
        method: 'POST',
        body: JSON.stringify({ stream_url: ch.stream_url }),
      });
      const data = await res.json();
      setChannelTestResults((prev) => ({
        ...prev,
        [ch.id]: data.ok
          ? data.isHlsManifest
            ? `OK (HTTP ${data.status} · Manifesto #EXTM3U válido)`
            : `Online (HTTP ${data.status})`
          : `Falha: ${data.error || `HTTP ${data.status}`}`,
      }));
    } catch {
      setChannelTestResults((prev) => ({ ...prev, [ch.id]: 'Erro ao testar URL' }));
    } finally {
      setTestingChannelId(null);
    }
  };

  const handleDeleteChannel = async (ch: Channel) => {
    try {
      await adminDeleteChannel(ch, adminUsername);
      showToast('ok', 'Canal removido.');
      loadChannels();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao remover canal.');
    }
  };

  // Movie Actions
  const handleSaveMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveMovie(editingMovie, movieForm, adminUsername);
      setMovieModalOpen(false);
      showToast('ok', editingMovie ? 'Filme atualizado.' : 'Filme cadastrado.');
      loadMovies();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar filme.');
    }
  };

  const handleDeleteMovie = async (movie: Movie) => {
    try {
      await adminDeleteMovie(movie, adminUsername);
      showToast('ok', 'Filme excluído.');
      loadMovies();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao excluir filme.');
    }
  };

  // Series Actions
  const handleSaveSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveSeries(editingSeries, seriesForm, adminUsername);
      setSeriesModalOpen(false);
      showToast('ok', editingSeries ? 'Série atualizada.' : 'Série criada com Temporada 1.');
      loadSeries();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar série.');
    }
  };

  const handleAddSeason = async (seriesItem: Series) => {
    try {
      await adminAddSeason(seriesItem.id, (seriesItem.seasons || []).length);
      showToast('ok', 'Nova temporada adicionada.');
      loadSeries();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao adicionar temporada.');
    }
  };

  const handleSaveEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!episodeTarget && !editingEpisode) return;
    const seriesId = editingEpisode ? editingEpisode.series_id : episodeTarget!.seriesId;
    const seasonId = editingEpisode ? editingEpisode.season_id : episodeTarget!.seasonId;
    try {
      await adminSaveEpisode(seriesId, seasonId, editingEpisode, episodeForm, adminUsername);
      setEpisodeTarget(null);
      setEditingEpisode(null);
      showToast('ok', editingEpisode ? 'Episódio atualizado.' : 'Episódio adicionado.');
      loadSeries();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao salvar episódio.');
    }
  };

  const handleDownloadAndroidZip = async () => {
    setDownloadingAndroid(true);
    try {
      const res = await apiFetch('/api/admin/android-bundle');
      if (!res.ok) {
        showToast('err', 'Falha ao empacotar código-fonte Android.');
        return;
      }
      const data = (await res.json()) as { files: Array<{ path: string; content: string }> };
      const zip = new JSZip();
      const liveOrigin = `${window.location.origin}/`;
      for (const file of data.files) {
        const content =
          file.path === 'android-app/app/build.gradle.kts'
            ? file.content.replace('https://seu-servidor-linkcerto.com/', liveOrigin)
            : file.content;
        zip.file(file.path, content);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LINKCERTO-TV-HD-Android-Kotlin.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('ok', 'Pacote Android Studio (Kotlin + Media3) baixado.');
    } catch {
      showToast('err', 'Erro ao gerar arquivo ZIP.');
    } finally {
      setDownloadingAndroid(false);
    }
  };

  const handleDownloadRokuZip = async () => {
    setDownloadingRoku(true);
    try {
      const liveOrigin = window.location.origin;
      let zip: JSZip | null = null;

      try {
        const res = await apiFetch('/api/admin/roku-bundle');
        if (res.ok) {
          const data = (await res.json()) as {
            files: Array<{ path: string; content: string; encoding?: 'utf8' | 'base64' }>;
          };
          if (Array.isArray(data.files) && data.files.length >= 6) {
            zip = new JSZip();
            for (const file of data.files) {
              if (file.encoding === 'base64') {
                zip.file(file.path, file.content, { base64: true });
              } else {
                const content =
                  file.path === 'source/Config.brs'
                    ? file.content.replace('https://seu-servidor-linkcerto.com', liveOrigin)
                    : file.content;
                zip.file(file.path, content);
              }
            }
          }
        }
      } catch {
        // Fallback to static bundled Roku package below
      }

      if (!zip) {
        const staticRes = await fetch('/downloads/LINKCERTO-TV-HD-Roku.zip');
        if (!staticRes.ok) {
          showToast('err', 'Falha ao localizar o pacote da Roku TV.');
          return;
        }
        const buf = await staticRes.arrayBuffer();
        zip = await JSZip.loadAsync(buf);
        const cfgFile = zip.file('source/Config.brs');
        if (cfgFile) {
          const cfgText = await cfgFile.async('string');
          zip.file('source/Config.brs', cfgText.replace('https://seu-servidor-linkcerto.com', liveOrigin));
        }
      }

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'LINKCERTO-TV-HD-Roku.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('ok', 'App Roku TV (.ZIP) pronto e baixado!');
    } catch {
      showToast('err', 'Erro ao gerar ZIP da Roku TV.');
    } finally {
      setDownloadingRoku(false);
    }
  };

  const rokuM3uTemplate = `${window.location.origin}/api/tv/m3u?username=USUARIO&password=SENHA`;

  const handleCopyRokuM3u = async () => {
    try {
      await navigator.clipboard.writeText(rokuM3uTemplate);
      setCopiedM3u(true);
      window.setTimeout(() => setCopiedM3u(false), 2500);
      showToast('ok', 'Link M3U8 para Roku TV copiado.');
    } catch {
      showToast('err', 'Não foi possível copiar o link.');
    }
  };

  const sidebarItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'users', label: 'Usuários e Acesso', icon: Users },
    { id: 'channels', label: 'Canais M3U8', icon: Radio },
    { id: 'movies', label: 'Filmes VOD', icon: Film },
    { id: 'series', label: 'Séries e Episódios', icon: Tv },
    { id: 'logs', label: 'Logs de Atividade', icon: Activity },
    { id: 'roku', label: 'Baixar App Roku TV', icon: Tv },
    { id: 'android', label: 'Baixar App Android', icon: Smartphone },
  ];

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex">
      {/* Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#081224] border-r border-[#122544] z-30">
        <div className="px-6 py-5 border-b border-[#122544]">
          <BrandMark />
        </div>
        <nav className="flex-1 px-4 py-5 flex flex-col gap-1.5 overflow-y-auto">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#12294D] text-white border border-[#21467D]'
                    : 'text-slate-400 hover:bg-[#0C1B34] hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#F97316]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-[#122544] flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setSecurityForm({ username: adminUsername, password: '', confirmPassword: '' });
              setSecurityModalOpen(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[#F97316]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#F97316]" />
            <span>Alterar Senha Admin</span>
          </button>
          <button
            type="button"
            onClick={onGoToTvApp}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#102547] border border-[#1E447A] px-3 py-2 text-xs font-semibold text-white hover:border-[#F97316]"
          >
            <Tv className="h-4 w-4 text-[#F97316]" />
            <span>Abrir App de TV</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-300"
          >
            <LogOut className="h-4 w-4" />
            <span>Sair do Admin</span>
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 md:pl-64 min-w-0 flex flex-col">
        {/* Top Context Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-6 py-4 bg-[#081224]/95 backdrop-blur-md border-b border-[#122544]">
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-400">Administração</span>
            <span className="text-slate-600">/</span>
            <span className="font-semibold text-white">
              {sidebarItems.find((s) => s.id === tab)?.label}
            </span>
            {stats?.adminUsername && (
              <span className="hidden sm:inline-flex items-center rounded-md bg-[#112546] border border-[#22457A] px-2.5 py-0.5 text-[11px] font-mono-tabular text-[#F97316]">
                ID: {stats.adminUsername}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGoToTvApp}
              className="md:hidden rounded-lg bg-[#102547] px-3 py-1.5 text-xs font-semibold text-white"
            >
              App TV
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="md:hidden rounded-lg bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-200"
            >
              Sair
            </button>
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <div className="md:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar px-4 py-2.5 bg-[#0A162B] border-b border-[#122544]">
          {sidebarItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                tab === item.id ? 'bg-[#F97316] text-white' : 'bg-[#0F213E] text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {toast && (
          <div
            className={`mx-6 mt-4 rounded-xl border px-4 py-3 text-xs font-medium ${
              toast.type === 'ok'
                ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                : 'bg-red-950/60 border-red-700/60 text-red-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        <main className="p-6 sm:p-8 flex-1">
          {/* ==================== DASHBOARD ==================== */}
          {tab === 'dashboard' && stats && (
            <div className="flex flex-col gap-8">
              {stats.totalMovies === 0 && stats.totalSeries === 0 && (
                <div className="rounded-xl bg-[#0D1E3A] border border-[#22457A] p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-sm font-bold text-white">Catálogo Firestore vazio</h2>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Popule automaticamente os filmes e séries iniciais no banco Firestore.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await seedInitialCatalogOnce();
                      await loadDashboard();
                      showToast('ok', 'Catálogo demo inicial gravado no Firestore.');
                    }}
                    className="rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA580C]"
                  >
                    Popular Catálogo Demo
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total de Usuários', value: stats.totalUsers },
                  { label: 'Usuários Ativos', value: stats.activeUsers },
                  { label: 'Usuários Bloqueados', value: stats.blockedUsers },
                  { label: 'Usuários Expirados', value: stats.expiredUsers },
                  { label: 'Canais ao Vivo', value: stats.totalChannels },
                  { label: 'Filmes VOD', value: stats.totalMovies },
                  { label: 'Séries Cadastradas', value: stats.totalSeries },
                  { label: 'Sessões Simultâneas', value: stats.activeSessions },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl bg-[#0A162B] border border-[#172C4D] p-5"
                  >
                    <p className="text-xs text-slate-400">{kpi.label}</p>
                    <p className="mt-2 font-display text-3xl font-bold text-white font-mono-tabular">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Atalho direto para Download App Roku TV */}
              <div className="rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    App Oficial para Roku TV (Roku OS)
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Baixe o pacote instalável (.ZIP) para Roku TV com controle remoto, login por usuário/senha e canais +18 protegidos.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    disabled={downloadingRoku}
                    onClick={handleDownloadRokuZip}
                    className="flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>{downloadingRoku ? 'Gerando ZIP...' : 'Baixar App Roku TV (.ZIP)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('roku')}
                    className="rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-[#F97316] whitespace-nowrap"
                  >
                    Guia de Instalação Roku
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#0A162B] border border-[#172C4D] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#172C4D] flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">
                    Últimos usuários cadastrados
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('users')}
                    className="text-xs font-semibold text-[#F97316] hover:underline"
                  >
                    Gerenciar todos
                  </button>
                </div>
                {stats.recentUsers.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    Nenhum assinante cadastrado ainda. Crie o primeiro em Usuários e Acesso.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#0D1D38] text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-medium">Nome / Login</th>
                          <th className="px-4 py-3 font-medium">Validade</th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium text-right">Telas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#14294A]">
                        {stats.recentUsers.map((u) => {
                          const st = STATUS_LABELS[u.status] || STATUS_LABELS.inactive;
                          return (
                            <tr key={u.id} className="hover:bg-[#0D1E3A]">
                              <td className="px-4 py-3">
                                <p className="font-semibold text-white">{u.name}</p>
                                <p className="text-slate-400 font-mono-tabular">@{u.username}</p>
                              </td>
                              <td className="px-4 py-3 font-mono-tabular text-slate-300">
                                {new Date(u.expires_at).toLocaleDateString('pt-BR')}
                              </td>
                              <td className={`px-4 py-3 font-semibold ${st.colorClass}`}>
                                {st.label}
                              </td>
                              <td className="px-4 py-3 text-right font-mono-tabular text-slate-300">
                                {u.device_limit}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== USUÁRIOS E ACESSO ==================== */}
          {tab === 'users' && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Pesquisar usuário..."
                      className="w-full rounded-lg bg-[#0A162B] border border-[#1E3B68] py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className="rounded-lg bg-[#0A162B] border border-[#1E3B68] px-3 py-2 text-sm text-slate-200 focus:border-[#F97316] focus:outline-none"
                  >
                    <option value="all">Todos os status</option>
                    <option value="active">Ativos</option>
                    <option value="blocked">Bloqueados</option>
                    <option value="expired">Expirados</option>
                    <option value="inactive">Inativos</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setUserForm({
                      name: '',
                      username: '',
                      password: '',
                      expires_at: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
                      status: 'active',
                      device_limit: 2,
                      notes: '',
                    });
                    setUserModalOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#EA580C] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  <span>Cadastrar Usuário</span>
                </button>
              </div>

              <div className="rounded-xl bg-[#0A162B] border border-[#172C4D] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0D1D38] text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Assinante</th>
                      <th className="px-4 py-3 font-medium">Cadastro</th>
                      <th className="px-4 py-3 font-medium">Vencimento</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Dispositivos</th>
                      <th className="px-4 py-3 font-medium text-right">Controle de Acesso</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#14294A]">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                          Nenhum usuário encontrado. Clique em &quot;Cadastrar Usuário&quot; para liberar um assinante.
                        </td>
                      </tr>
                    ) : (
                      users.map((u) => {
                        const st = STATUS_LABELS[u.status] || STATUS_LABELS.inactive;
                        return (
                          <tr key={u.id} className="hover:bg-[#0D1E3A]">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-white">{u.name}</p>
                              <p className="text-slate-400 font-mono-tabular">@{u.username}</p>
                              {u.notes && <p className="text-[11px] text-slate-500 mt-0.5">{u.notes}</p>}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-slate-400">
                              {new Date(u.created_at).toLocaleDateString('pt-BR')}
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-slate-200">
                              {new Date(u.expires_at).toLocaleDateString('pt-BR')}
                            </td>
                            <td className={`px-4 py-3 font-semibold ${st.colorClass}`}>
                              {st.label}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-tabular text-slate-300">
                              {u.active_sessions || 0} / {u.device_limit}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                {u.status === 'active' ? (
                                  <button
                                    type="button"
                                    title="Bloquear e revogar acesso"
                                    onClick={() => handleUserQuickAction(u, 'block')}
                                    className="rounded-md bg-red-950/60 border border-red-800/60 p-1.5 text-red-300 hover:bg-red-900"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    title="Ativar / Desbloquear"
                                    onClick={() => handleUserQuickAction(u, 'unblock')}
                                    className="rounded-md bg-emerald-950/60 border border-emerald-800/60 p-1.5 text-emerald-300 hover:bg-emerald-900"
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Renovar +30 dias"
                                  onClick={() => handleUserQuickAction(u, 'renew', 30)}
                                  className="rounded-md bg-[#13294B] border border-[#23457A] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-[#F97316]"
                                >
                                  +30d
                                </button>
                                <button
                                  type="button"
                                  title="Revogar sessões ativas"
                                  onClick={() => handleUserQuickAction(u, 'revoke_sessions')}
                                  className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-amber-300 hover:border-[#F97316]"
                                >
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                </button>
                                {u.claimed_uid && (
                                  <button
                                    type="button"
                                    title="Liberar vínculo de dispositivo"
                                    onClick={() => handleUserQuickAction(u, 'reset_claim')}
                                    className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-sky-300 hover:border-[#F97316]"
                                  >
                                    <Link2Off className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  title="Editar"
                                  onClick={() => {
                                    setEditingUser(u);
                                    setUserForm({
                                      name: u.name,
                                      username: u.username,
                                      password: '',
                                      expires_at: u.expires_at.slice(0, 10),
                                      status: u.status,
                                      device_limit: u.device_limit,
                                      notes: u.notes,
                                    });
                                    setUserModalOpen(true);
                                  }}
                                  className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-slate-200 hover:border-[#F97316]"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Excluir"
                                  onClick={() => handleDeleteUser(u)}
                                  className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-red-400 hover:border-red-500"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==================== CANAIS M3U8 ==================== */}
          {tab === 'channels' && (
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-400">
                  Cadastre streams M3U8, valide a conectividade e defina a ordem de exibição.
                </p>
                <div className="flex items-center gap-2">
                  {channels.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        const removed = await adminClearAllChannels(adminUsername);
                        await loadChannels();
                        await loadDashboard();
                        showToast('ok', `${removed} canal(is) removido(s) do Firestore.`);
                      }}
                      className="flex items-center gap-2 rounded-lg bg-red-950/60 border border-red-800/60 px-4 py-2.5 text-xs font-semibold text-red-200 hover:bg-red-900"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Limpar Todos os Canais</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingChannel(null);
                      setChannelForm({
                        name: '',
                        logo_url: '',
                        stream_url: '',
                        category: 'Geral',
                        description: '',
                        status: 'active',
                        sort_order: channels.length + 1,
                        is_adult: false,
                        password: '',
                        remove_password: false,
                      });
                      setChannelModalOpen(true);
                    }}
                    className="flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#EA580C]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Adicionar Canal</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#0A162B] border border-[#172C4D] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0D1D38] text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Ordem</th>
                      <th className="px-4 py-3 font-medium">Canal</th>
                      <th className="px-4 py-3 font-medium">URL M3U8</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#14294A]">
                    {channels.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                          Nenhum canal cadastrado.
                        </td>
                      </tr>
                    ) : (
                      channels.map((ch) => (
                        <tr key={ch.id} className="hover:bg-[#0D1E3A]">
                          <td className="px-4 py-3 font-mono-tabular text-slate-300">#{ch.sort_order}</td>
                          <td className="px-4 py-3 font-semibold text-white">
                            <div className="flex items-center gap-2">
                              <span>{ch.name}</span>
                              {ch.is_adult && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F97316]">
                                  {ch.has_password && <Lock className="h-3 w-3" />}
                                  <span>+18</span>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <p className="truncate font-mono-tabular text-slate-400">{ch.stream_url}</p>
                            {channelTestResults[ch.id] && (
                              <p className="mt-1 text-[11px] text-[#F97316]">{channelTestResults[ch.id]}</p>
                            )}
                          </td>
                          <td className={`px-4 py-3 font-semibold ${ch.status === 'active' ? 'text-emerald-400' : 'text-slate-400'}`}>
                            {ch.status === 'active' ? 'Ativo' : 'Inativo'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleTestChannel(ch)}
                                disabled={testingChannelId === ch.id}
                                className="flex items-center gap-1 rounded-md bg-[#13294B] border border-[#23457A] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[#F97316]"
                              >
                                <RefreshCw className={`h-3 w-3 ${testingChannelId === ch.id ? 'animate-spin' : ''}`} />
                                <span>Testar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingChannel(ch);
                                  setChannelForm({
                                    name: ch.name,
                                    logo_url: ch.logo_url,
                                    stream_url: ch.stream_url,
                                    category: ch.category,
                                    description: ch.description,
                                    status: ch.status,
                                    sort_order: ch.sort_order,
                                    is_adult: Boolean(ch.is_adult),
                                    password: '',
                                    remove_password: false,
                                  });
                                  setChannelModalOpen(true);
                                }}
                                className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-slate-200 hover:border-[#F97316]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteChannel(ch)}
                                className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-red-400 hover:border-red-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==================== FILMES VOD ==================== */}
          {tab === 'movies' && (
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-400">
                  Gerencie filmes VOD, pôsteres, trailers, destaque e URLs M3U8.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMovie(null);
                    setMovieForm({
                      title: '',
                      poster_url: '',
                      banner_url: '',
                      description: '',
                      genre: 'Ação',
                      release_year: 2026,
                      rating: '14+',
                      duration_minutes: 110,
                      stream_url: '',
                      trailer_url: '',
                      featured: false,
                      status: 'active',
                    });
                    setMovieModalOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#EA580C]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Adicionar Filme</span>
                </button>
              </div>

              <div className="rounded-xl bg-[#0A162B] border border-[#172C4D] overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0D1D38] text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Título</th>
                      <th className="px-4 py-3 font-medium">Gênero / Ano</th>
                      <th className="px-4 py-3 font-medium">Duração</th>
                      <th className="px-4 py-3 font-medium">Destaque</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#14294A]">
                    {movies.map((m) => (
                      <tr key={m.id} className="hover:bg-[#0D1E3A]">
                        <td className="px-4 py-3 font-semibold text-white">{m.title}</td>
                        <td className="px-4 py-3 text-slate-300">
                          {m.genre} · {m.release_year} · {m.rating}
                        </td>
                        <td className="px-4 py-3 font-mono-tabular text-slate-300">
                          {m.duration_minutes} min
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {m.featured ? 'Sim (Home)' : 'Não'}
                        </td>
                        <td className={`px-4 py-3 font-semibold ${m.status === 'active' ? 'text-emerald-400' : 'text-slate-400'}`}>
                          {m.status === 'active' ? 'Ativo' : 'Inativo'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMovie(m);
                                setMovieForm({
                                  title: m.title,
                                  poster_url: m.poster_url,
                                  banner_url: m.banner_url,
                                  description: m.description,
                                  genre: m.genre,
                                  release_year: m.release_year,
                                  rating: m.rating,
                                  duration_minutes: m.duration_minutes,
                                  stream_url: m.stream_url,
                                  trailer_url: m.trailer_url,
                                  featured: m.featured,
                                  status: m.status,
                                });
                                setMovieModalOpen(true);
                              }}
                              className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-slate-200 hover:border-[#F97316]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMovie(m)}
                              className="rounded-md bg-[#13294B] border border-[#23457A] p-1.5 text-red-400 hover:border-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==================== SÉRIES & EPISÓDIOS ==================== */}
          {tab === 'series' && (
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-400">
                  Cadastre séries, adicione temporadas e gerencie episódios M3U8.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingSeries(null);
                    setSeriesForm({
                      title: '',
                      poster_url: '',
                      banner_url: '',
                      description: '',
                      genre: 'Drama',
                      release_year: 2026,
                      rating: '14+',
                      featured: false,
                      status: 'active',
                    });
                    setSeriesModalOpen(true);
                  }}
                  className="flex items-center gap-2 rounded-lg bg-[#F97316] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#EA580C]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Adicionar Série</span>
                </button>
              </div>

              <div className="flex flex-col gap-5">
                {seriesList.map((ser) => (
                  <div
                    key={ser.id}
                    className="rounded-xl bg-[#0A162B] border border-[#172C4D] p-5 flex flex-col gap-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#14294A] pb-4">
                      <div>
                        <h3 className="font-display text-lg font-bold text-white">{ser.title}</h3>
                        <p className="text-xs text-slate-400">
                          {ser.genre} · {ser.release_year} · {ser.rating} ·{' '}
                          {ser.status === 'active' ? 'Ativo' : 'Inativo'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleAddSeason(ser)}
                          className="rounded-lg bg-[#13294B] border border-[#23457A] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#F97316]"
                        >
                          + Temporada
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSeries(ser);
                            setSeriesForm({
                              title: ser.title,
                              poster_url: ser.poster_url,
                              banner_url: ser.banner_url,
                              description: ser.description,
                              genre: ser.genre,
                              release_year: ser.release_year,
                              rating: ser.rating,
                              featured: ser.featured,
                              status: ser.status,
                            });
                            setSeriesModalOpen(true);
                          }}
                          className="rounded-lg bg-[#13294B] border border-[#23457A] p-2 text-slate-200 hover:border-[#F97316]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteSeries(ser, adminUsername);
                            loadSeries();
                          }}
                          className="rounded-lg bg-[#13294B] border border-[#23457A] p-2 text-red-400 hover:border-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {(ser.seasons || []).map((season) => (
                      <div key={season.id} className="rounded-lg bg-[#071020] border border-[#14294A] p-4">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold text-slate-200">{season.title}</h4>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEpisode(null);
                              setEpisodeTarget({ seriesId: ser.id, seasonId: season.id });
                              setEpisodeForm({
                                episode_number: (season.episodes?.length || 0) + 1,
                                title: '',
                                description: '',
                                duration_minutes: 45,
                                stream_url: '',
                                status: 'active',
                              });
                            }}
                            className="rounded-md bg-[#F97316] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#EA580C]"
                          >
                            + Episódio
                          </button>
                        </div>

                        {season.episodes.length === 0 ? (
                          <p className="text-xs text-slate-500">Nenhum episódio cadastrado.</p>
                        ) : (
                          <div className="divide-y divide-[#122544]">
                            {season.episodes.map((ep) => (
                              <div key={ep.id} className="flex items-center justify-between gap-4 py-2 text-xs">
                                <div className="min-w-0">
                                  <span className="font-mono-tabular text-[#F97316] mr-2">
                                    Ep. {String(ep.episode_number).padStart(2, '0')}
                                  </span>
                                  <span className="font-medium text-white">{ep.title}</span>
                                  <span className="ml-2 text-slate-500 font-mono-tabular">
                                    ({ep.duration_minutes} min)
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEpisodeTarget(null);
                                      setEditingEpisode(ep);
                                      setEpisodeForm({
                                        episode_number: ep.episode_number,
                                        title: ep.title,
                                        description: ep.description,
                                        duration_minutes: ep.duration_minutes,
                                        stream_url: ep.stream_url,
                                        status: ep.status,
                                      });
                                    }}
                                    className="text-slate-300 hover:text-[#F97316]"
                                  >
                                    Editar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await adminDeleteEpisode(ser.id, season.id, ep.id);
                                      loadSeries();
                                    }}
                                    className="text-red-400 hover:text-red-300"
                                  >
                                    Excluir
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== LOGS DE ATIVIDADE ==================== */}
          {tab === 'logs' && (
            <div className="rounded-xl bg-[#0A162B] border border-[#172C4D] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0D1D38] text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Data / Hora</th>
                    <th className="px-4 py-3 font-medium">Ator</th>
                    <th className="px-4 py-3 font-medium">Evento</th>
                    <th className="px-4 py-3 font-medium">Alvo</th>
                    <th className="px-4 py-3 font-medium">Detalhes</th>
                    <th className="px-4 py-3 font-medium">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#14294A]">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#0D1E3A]">
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-400 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('pt-BR')}
                      </td>
                      <td className="px-4 py-2.5 text-slate-200">{log.actor_label}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-[#F97316]">{log.action}</td>
                      <td className="px-4 py-2.5 text-white">{log.target}</td>
                      <td className="px-4 py-2.5 text-slate-400">{log.details}</td>
                      <td className="px-4 py-2.5 font-mono-tabular text-slate-500">{log.ip}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ==================== BAIXAR APP ROKU TV ==================== */}
          {tab === 'roku' && (
            <div className="max-w-4xl flex flex-col gap-6">
              <div className="rounded-2xl bg-[#0A162B] border border-[#183159] p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-white">
                      Baixar Aplicativo Roku TV (Roku OS — BrightScript &amp; SceneGraph)
                    </h2>
                    <p className="mt-1 text-sm text-slate-400">
                      Canal nativo compatível com Roku TV e Roku Express: controle remoto D-Pad, login por usuário/senha, player HLS (.m3u8) e senha para canais +18.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingRoku}
                    onClick={handleDownloadRokuZip}
                    className="flex items-center gap-2 rounded-lg bg-[#F97316] px-5 py-3 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    <span>{downloadingRoku ? 'Gerando ZIP Roku...' : 'Baixar App Roku TV (.ZIP)'}</span>
                  </button>
                </div>

                <div className="mt-5 rounded-xl bg-[#060D1A] border border-[#14294A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-400 mb-1">URL do servidor gravada automaticamente no pacote Roku (source/Config.brs):</p>
                    <code className="font-mono-tabular text-xs text-[#F97316] break-all">
                      {window.location.origin}/
                    </code>
                  </div>
                  <a
                    href="/downloads/LINKCERTO-TV-HD-Roku.zip"
                    download="LINKCERTO-TV-HD-Roku.zip"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#F97316] whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5 text-[#F97316]" />
                    <span>Download direto (.ZIP)</span>
                  </a>
                </div>

                <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#060D1A] border border-[#14294A] p-4">
                    <p className="text-xs font-semibold text-white mb-2">
                      Passo a passo para instalar na Roku TV
                    </p>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
                      <li>No controle da Roku TV pressione: <strong>Home 3x, Cima 2x, Direita, Esquerda, Direita, Esquerda, Direita</strong>.</li>
                      <li>Clique em <strong>Habilitar instalador e reiniciar</strong> e anote o IP exibido na TV.</li>
                      <li>No navegador (mesmo Wi-Fi), abra <span className="font-mono-tabular text-[#F97316]">http://IP-DA-ROKU</span>, entre com usuário <span className="font-mono-tabular text-white">rokudev</span> e envie o arquivo <span className="font-mono-tabular text-white">LINKCERTO-TV-HD-Roku.zip</span>.</li>
                    </ol>
                  </div>

                  <div className="rounded-xl bg-[#060D1A] border border-[#14294A] p-4 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-white mb-1">
                        Alternativa rápida: Lista M3U8 para Players da Roku Store
                      </p>
                      <p className="text-[11px] text-slate-400 mb-2">
                        Compatível com IPTV Smarters, M3U Playlist Player e OttPlayer (substitua USUARIO e SENHA):
                      </p>
                      <code className="block rounded-lg bg-[#0A162B] border border-[#183159] px-3 py-2 font-mono-tabular text-[11px] text-[#F97316] break-all">
                        {rokuM3uTemplate}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyRokuM3u}
                      className="self-start flex items-center gap-1.5 rounded-lg bg-[#0D1E3A] border border-[#1E3B68] px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-[#F97316] transition-colors"
                    >
                      {copiedM3u ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-[#F97316]" />}
                      <span>{copiedM3u ? 'Link copiado' : 'Copiar modelo M3U8'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== BAIXAR APP ANDROID ==================== */}
          {tab === 'android' && (
            <div className="max-w-4xl flex flex-col gap-6">
              {/* ANDROID TV */}
              <div className="rounded-2xl bg-[#0A162B] border border-[#183159] p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-white">
                      Código-Fonte Android TV, TV Box &amp; Celular (Kotlin + Media3)
                    </h2>
                    <p className="mt-1 text-sm text-slate-400">
                      Projeto completo para Android Studio com ExoPlayer / Media3, suporte a controle remoto D-Pad e integração com esta API.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingAndroid}
                    onClick={handleDownloadAndroidZip}
                    className="flex items-center gap-2 rounded-lg bg-[#F97316] px-5 py-3 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    <span>{downloadingAndroid ? 'Gerando ZIP...' : 'Baixar Projeto Android (.ZIP)'}</span>
                  </button>
                </div>

                <div className="mt-5 rounded-xl bg-[#060D1A] border border-[#14294A] p-4">
                  <p className="text-xs text-slate-400 mb-1">URL base configurada automaticamente no pacote Android:</p>
                  <code className="font-mono-tabular text-xs text-[#F97316] break-all">
                    {window.location.origin}/
                  </code>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-xl bg-[#0A162B] border border-[#183159] p-6">
                  <div className="flex items-center gap-2.5 mb-3">
                    <FileText className="h-5 w-5 text-[#F97316]" />
                    <h3 className="font-display text-base font-bold text-white">
                      Como gerar o APK Android
                    </h3>
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300 leading-relaxed">
                    <li>Baixe o projeto Android (.ZIP) acima e extraia em seu computador.</li>
                    <li>Abra a pasta <span className="font-mono-tabular text-white">android-app</span> no Android Studio.</li>
                    <li>Em <span className="font-mono-tabular text-white">app/build.gradle.kts</span>, ajuste <span className="font-mono-tabular text-white">API_BASE_URL</span> para o endereço do servidor.</li>
                    <li>Execute <strong>Build &gt; Build Bundle(s) / APK(s) &gt; Build APK(s)</strong> para gerar o <span className="font-mono-tabular text-white">app-release.apk</span> instalável em Android TV, TV Box e celulares.</li>
                  </ol>
                </div>

                <div className="rounded-xl bg-[#0A162B] border border-[#183159] p-6">
                  <div className="flex items-center gap-2.5 mb-3">
                    <CheckCircle2 className="h-5 w-5 text-[#F97316]" />
                    <h3 className="font-display text-base font-bold text-white">
                      Fluxo de Liberação do Play
                    </h3>
                  </div>
                  <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
                    <li>1. Crie o assinante em <strong>Usuários e Acesso</strong> definindo login, senha, validade e limite de telas no Firestore.</li>
                    <li>2. Na Roku TV ou Android TV, o assinante entra diretamente com usuário e senha criados no painel, registrando a sessão da TV automaticamente.</li>
                    <li>3. Se a conta vencer, atingir o limite de telas ou tiver a sessão revogada, a reprodução é bloqueada imediatamente.</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ==================== MODAL: USUÁRIO ==================== */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">
                {editingUser ? 'Editar Assinante' : 'Novo Assinante'}
              </h3>
              <button type="button" onClick={() => setUserModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="flex flex-col gap-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Nome completo</label>
                  <input
                    type="text"
                    required
                    value={userForm.name}
                    onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Nome de usuário (login)</label>
                  <input
                    type="text"
                    required
                    value={userForm.username}
                    onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1">
                  {editingUser ? 'Nova senha (deixe vazio para manter atual)' : 'Senha de acesso'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? 0 : 4}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Validade</label>
                  <input
                    type="date"
                    required
                    value={userForm.expires_at}
                    onChange={(e) => setUserForm({ ...userForm, expires_at: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Telas simultâneas</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={userForm.device_limit}
                    onChange={(e) => setUserForm({ ...userForm, device_limit: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Status</label>
                  <select
                    value={userForm.status}
                    onChange={(e) => setUserForm({ ...userForm, status: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  >
                    <option value="active">Ativo</option>
                    <option value="blocked">Bloqueado</option>
                    <option value="inactive">Inativo</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Observações</label>
                <textarea
                  rows={2}
                  value={userForm.notes}
                  onChange={(e) => setUserForm({ ...userForm, notes: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                />
              </div>

              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 font-semibold text-white hover:bg-[#EA580C]"
                >
                  Salvar Usuário
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CANAL ==================== */}
      {channelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">
                {editingChannel ? 'Editar Canal M3U8' : 'Novo Canal M3U8'}
              </h3>
              <button type="button" onClick={() => setChannelModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveChannel} className="flex flex-col gap-3.5 text-xs">
              <div>
                <label className="block text-slate-300 mb-1">Nome do canal</label>
                <input
                  type="text"
                  required
                  value={channelForm.name}
                  onChange={(e) => setChannelForm({ ...channelForm, name: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">URL M3U8 (HLS)</label>
                <input
                  type="url"
                  required
                  placeholder="https://.../playlist.m3u8"
                  value={channelForm.stream_url}
                  onChange={(e) => setChannelForm({ ...channelForm, stream_url: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">URL do Logotipo (opcional)</label>
                <input
                  type="text"
                  value={channelForm.logo_url}
                  onChange={(e) => setChannelForm({ ...channelForm, logo_url: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Ordem de exibição</label>
                  <input
                    type="number"
                    value={channelForm.sort_order}
                    onChange={(e) => setChannelForm({ ...channelForm, sort_order: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Status</label>
                  <select
                    value={channelForm.status}
                    onChange={(e) =>
                      setChannelForm({ ...channelForm, status: e.target.value as 'active' | 'inactive' })
                    }
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  >
                    <option value="active">Ativo</option>
                    <option value="inactive">Inativo</option>
                  </select>
                </div>
              </div>
              <div className="rounded-lg bg-[#060D1A] border border-[#1E3B68] p-3.5 flex flex-col gap-3">
                <label className="flex items-center gap-2.5 text-slate-200 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={channelForm.is_adult}
                    onChange={(e) =>
                      setChannelForm({
                        ...channelForm,
                        is_adult: e.target.checked,
                        category: e.target.checked ? 'Adulto' : 'Geral',
                        password: e.target.checked ? channelForm.password : '',
                        remove_password: !e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[#F97316] rounded"
                  />
                  <span>Canal adulto (+18)</span>
                </label>

                {channelForm.is_adult && (
                  <div className="flex flex-col gap-2">
                    <label className="block text-slate-300" htmlFor="channel-adult-password">
                      {editingChannel?.has_password && !channelForm.remove_password
                        ? 'Nova senha do canal (deixe vazio para manter a atual)'
                        : 'Senha para assistir este canal (mínimo 4 caracteres)'}
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        id="channel-adult-password"
                        type="password"
                        minLength={channelForm.password.length > 0 ? 4 : 0}
                        placeholder={
                          editingChannel?.has_password && !channelForm.remove_password
                            ? '•••••••• (senha ativa)'
                            : 'Ex: 1234 ou senha exclusiva'
                        }
                        value={channelForm.password}
                        onChange={(e) =>
                          setChannelForm({
                            ...channelForm,
                            password: e.target.value,
                            remove_password: false,
                          })
                        }
                        className="w-full rounded-lg bg-[#0A162B] border border-[#1E3B68] py-2.5 pl-9 pr-3 text-white placeholder-slate-500"
                      />
                    </div>
                    {editingChannel?.has_password && !channelForm.remove_password && (
                      <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={channelForm.remove_password}
                          onChange={(e) =>
                            setChannelForm({
                              ...channelForm,
                              remove_password: e.target.checked,
                              password: '',
                            })
                          }
                          className="h-3.5 w-3.5 accent-[#F97316]"
                        />
                        <span>Remover senha deste canal</span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-300 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={channelForm.description}
                  onChange={(e) => setChannelForm({ ...channelForm, description: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                />
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChannelModalOpen(false)}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 font-semibold text-white hover:bg-[#EA580C]"
                >
                  Salvar Canal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: FILME ==================== */}
      {movieModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">
                {editingMovie ? 'Editar Filme VOD' : 'Novo Filme VOD'}
              </h3>
              <button type="button" onClick={() => setMovieModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveMovie} className="flex flex-col gap-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Título</label>
                  <input
                    type="text"
                    required
                    value={movieForm.title}
                    onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Gênero</label>
                  <input
                    type="text"
                    required
                    value={movieForm.genre}
                    onChange={(e) => setMovieForm({ ...movieForm, genre: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Ano</label>
                  <input
                    type="number"
                    required
                    value={movieForm.release_year}
                    onChange={(e) => setMovieForm({ ...movieForm, release_year: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Classificação</label>
                  <input
                    type="text"
                    required
                    value={movieForm.rating}
                    onChange={(e) => setMovieForm({ ...movieForm, rating: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Duração (min)</label>
                  <input
                    type="number"
                    required
                    value={movieForm.duration_minutes}
                    onChange={(e) => setMovieForm({ ...movieForm, duration_minutes: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">URL do Vídeo (M3U8 ou MP4)</label>
                <input
                  type="url"
                  required
                  value={movieForm.stream_url}
                  onChange={(e) => setMovieForm({ ...movieForm, stream_url: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Capa / Poster URL</label>
                  <input
                    type="text"
                    value={movieForm.poster_url}
                    onChange={(e) => setMovieForm({ ...movieForm, poster_url: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Banner URL</label>
                  <input
                    type="text"
                    value={movieForm.banner_url}
                    onChange={(e) => setMovieForm({ ...movieForm, banner_url: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">URL do Trailer (opcional)</label>
                <input
                  type="text"
                  value={movieForm.trailer_url}
                  onChange={(e) => setMovieForm({ ...movieForm, trailer_url: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Descrição</label>
                <textarea
                  rows={3}
                  value={movieForm.description}
                  onChange={(e) => setMovieForm({ ...movieForm, description: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={movieForm.featured}
                    onChange={(e) => setMovieForm({ ...movieForm, featured: e.target.checked })}
                    className="accent-[#F97316]"
                  />
                  <span>Destaque na página inicial</span>
                </label>
                <select
                  value={movieForm.status}
                  onChange={(e) =>
                    setMovieForm({ ...movieForm, status: e.target.value as 'active' | 'inactive' })
                  }
                  className="rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMovieModalOpen(false)}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 font-semibold text-white hover:bg-[#EA580C]"
                >
                  Salvar Filme
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SÉRIE ==================== */}
      {seriesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">
                {editingSeries ? 'Editar Série' : 'Nova Série'}
              </h3>
              <button type="button" onClick={() => setSeriesModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSeries} className="flex flex-col gap-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Título</label>
                  <input
                    type="text"
                    required
                    value={seriesForm.title}
                    onChange={(e) => setSeriesForm({ ...seriesForm, title: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Gênero</label>
                  <input
                    type="text"
                    required
                    value={seriesForm.genre}
                    onChange={(e) => setSeriesForm({ ...seriesForm, genre: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Ano</label>
                  <input
                    type="number"
                    required
                    value={seriesForm.release_year}
                    onChange={(e) => setSeriesForm({ ...seriesForm, release_year: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Classificação</label>
                  <input
                    type="text"
                    required
                    value={seriesForm.rating}
                    onChange={(e) => setSeriesForm({ ...seriesForm, rating: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Capa URL</label>
                  <input
                    type="text"
                    value={seriesForm.poster_url}
                    onChange={(e) => setSeriesForm({ ...seriesForm, poster_url: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Banner URL</label>
                  <input
                    type="text"
                    value={seriesForm.banner_url}
                    onChange={(e) => setSeriesForm({ ...seriesForm, banner_url: e.target.value })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={seriesForm.description}
                  onChange={(e) => setSeriesForm({ ...seriesForm, description: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-slate-200">
                  <input
                    type="checkbox"
                    checked={seriesForm.featured}
                    onChange={(e) => setSeriesForm({ ...seriesForm, featured: e.target.checked })}
                    className="accent-[#F97316]"
                  />
                  <span>Destaque na página inicial</span>
                </label>
                <select
                  value={seriesForm.status}
                  onChange={(e) =>
                    setSeriesForm({ ...seriesForm, status: e.target.value as 'active' | 'inactive' })
                  }
                  className="rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSeriesModalOpen(false)}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 font-semibold text-white hover:bg-[#EA580C]"
                >
                  Salvar Série
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EPISÓDIO ==================== */}
      {(episodeTarget || editingEpisode) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">
                {editingEpisode ? 'Editar Episódio' : 'Adicionar Episódio'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEpisodeTarget(null);
                  setEditingEpisode(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEpisode} className="flex flex-col gap-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Número do episódio</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={episodeForm.episode_number}
                    onChange={(e) => setEpisodeForm({ ...episodeForm, episode_number: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Duração (min)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={episodeForm.duration_minutes}
                    onChange={(e) => setEpisodeForm({ ...episodeForm, duration_minutes: Number(e.target.value) })}
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Título do episódio</label>
                <input
                  type="text"
                  required
                  value={episodeForm.title}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, title: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">URL M3U8</label>
                <input
                  type="url"
                  required
                  value={episodeForm.stream_url}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, stream_url: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={episodeForm.description}
                  onChange={(e) => setEpisodeForm({ ...episodeForm, description: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                />
              </div>
              {editingEpisode && (
                <div>
                  <label className="block text-slate-300 mb-1">Status</label>
                  <select
                    value={episodeForm.status}
                    onChange={(e) =>
                      setEpisodeForm({ ...episodeForm, status: e.target.value as 'active' | 'inactive' })
                    }
                    className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2 text-white"
                  >
                    <option value="active">Ativo</option>
                    <option value="inactive">Inativo</option>
                  </select>
                </div>
              )}
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEpisodeTarget(null);
                    setEditingEpisode(null);
                  }}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 font-semibold text-white hover:bg-[#EA580C]"
                >
                  {editingEpisode ? 'Salvar Episódio' : 'Adicionar Episódio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CREDENCIAIS ADMIN ==================== */}
      {securityModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">
                Credenciais do Administrador
              </h3>
              <button
                type="button"
                onClick={() => setSecurityModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (securityForm.password !== securityForm.confirmPassword) {
                  showToast('err', 'As senhas digitadas não coincidem.');
                  return;
                }
                setSavingSecurity(true);
                try {
                  await setupAdminSecurityConfig(securityForm.username.trim(), securityForm.password);
                  setSecurityModalOpen(false);
                  showToast('ok', 'Identificador e senha administrativa atualizados no Firestore.');
                } catch (err) {
                  showToast(
                    'err',
                    err instanceof Error ? err.message : 'Erro ao atualizar credenciais.'
                  );
                } finally {
                  setSavingSecurity(false);
                }
              }}
              className="flex flex-col gap-3.5 text-xs"
            >
              <div>
                <label className="block text-slate-300 mb-1">Usuário / CPF autorizado</label>
                <input
                  type="text"
                  required
                  value={securityForm.username}
                  onChange={(e) => setSecurityForm({ ...securityForm, username: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Nova senha administrativa</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={securityForm.password}
                  onChange={(e) => setSecurityForm({ ...securityForm, password: e.target.value })}
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Confirmar nova senha</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={securityForm.confirmPassword}
                  onChange={(e) =>
                    setSecurityForm({ ...securityForm, confirmPassword: e.target.value })
                  }
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3 py-2.5 text-white"
                />
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSecurityModalOpen(false)}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSecurity}
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60"
                >
                  {savingSecurity ? 'Salvando...' : 'Salvar Nova Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
