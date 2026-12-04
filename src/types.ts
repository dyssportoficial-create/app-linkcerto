export type UserStatus = 'active' | 'blocked' | 'expired' | 'inactive';

export interface SubscriberUser {
  id: number;
  name: string;
  username: string;
  created_at: string;
  expires_at: string;
  status: UserStatus;
  device_limit: number;
  notes: string;
  updated_at: string;
  active_sessions?: number;
}

export interface Channel {
  id: number;
  name: string;
  logo_url: string;
  stream_url: string;
  category: string;
  description: string;
  status: 'active' | 'inactive';
  sort_order: number;
  created_at: string;
}

export interface Movie {
  id: number;
  title: string;
  poster_url: string;
  banner_url: string;
  description: string;
  genre: string;
  release_year: number;
  rating: string;
  duration_minutes: number;
  stream_url: string;
  trailer_url: string;
  featured: boolean;
  status: 'active' | 'inactive';
  created_at: string;
}

export interface Episode {
  id: number;
  series_id: number;
  season_id: number;
  episode_number: number;
  title: string;
  description: string;
  duration_minutes: number;
  stream_url: string;
  status: 'active' | 'inactive';
}

export interface Season {
  id: number;
  series_id: number;
  season_number: number;
  title: string;
  episodes: Episode[];
}

export interface Series {
  id: number;
  title: string;
  poster_url: string;
  banner_url: string;
  description: string;
  genre: string;
  release_year: number;
  rating: string;
  featured: boolean;
  status: 'active' | 'inactive';
  created_at: string;
  seasons?: Season[];
}

export interface FavoriteItem {
  id: number;
  item_type: 'channel' | 'movie' | 'series';
  item_id: number;
  created_at: string;
}

export interface WatchHistoryItem {
  id: number;
  item_type: 'channel' | 'movie' | 'episode';
  item_id: number;
  progress_seconds: number;
  duration_seconds: number;
  completed: boolean;
  updated_at: string;
  title?: string;
  subtitle?: string;
  poster_url?: string;
  stream_url?: string;
  series_id?: number;
  season_id?: number;
  episode_number?: number;
}

export interface ActivityLog {
  id: number;
  actor_type: 'admin' | 'user' | 'system';
  actor_label: string;
  action: string;
  target: string;
  details: string;
  ip: string;
  created_at: string;
}

export interface AdminDashboardStats {
  adminUsername?: string;
  totalUsers: number;
  activeUsers: number;
  blockedUsers: number;
  expiredUsers: number;
  totalChannels: number;
  totalMovies: number;
  totalSeries: number;
  activeSessions: number;
  recentUsers: SubscriberUser[];
  usageByCategory: { label: string; count: number }[];
  recentLogs: ActivityLog[];
}

export interface PlaybackSessionPayload {
  token: string;
  user: SubscriberUser;
  deviceId: string;
}
