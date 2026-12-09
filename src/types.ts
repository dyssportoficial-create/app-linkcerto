export type UserStatus = 'active' | 'blocked' | 'expired' | 'inactive';

export interface SubscriberUser {
  id: string;
  name: string;
  username: string;
  created_at: string;
  expires_at: string;
  status: UserStatus;
  device_limit: number;
  notes: string;
  claimed_uid: string;
  updated_at: string;
  active_sessions?: number;
}

export interface Channel {
  id: string;
  name: string;
  logo_url: string;
  stream_url: string;
  category: string;
  description: string;
  status: 'active' | 'inactive';
  sort_order: number;
  is_adult?: boolean;
  has_password?: boolean;
  created_at: string;
}

export interface Movie {
  id: string;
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
  id: string;
  series_id: string;
  season_id: string;
  episode_number: number;
  title: string;
  description: string;
  duration_minutes: number;
  stream_url: string;
  status: 'active' | 'inactive';
}

export interface Season {
  id: string;
  series_id: string;
  season_number: number;
  title: string;
  episodes: Episode[];
}

export interface Series {
  id: string;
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
  id: string;
  item_type: 'channel' | 'movie' | 'series';
  item_id: string;
  created_at: string;
}

export interface WatchHistoryItem {
  id: string;
  item_type: 'channel' | 'movie' | 'episode';
  item_id: string;
  progress_seconds: number;
  duration_seconds: number;
  completed: boolean;
  updated_at: string;
  title?: string;
  subtitle?: string;
  poster_url?: string;
  stream_url?: string;
  series_id?: string;
  season_id?: string;
  episode_number?: number;
}

export interface ActivityLog {
  id: string;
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
  sessionId: string;
  user: SubscriberUser;
  deviceId: string;
}
