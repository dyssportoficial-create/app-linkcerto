import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'linkcerto.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS admin_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    device_limit INTEGER NOT NULL DEFAULT 2,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT UNIQUE NOT NULL,
    subject_type TEXT NOT NULL,
    user_id INTEGER,
    device_id TEXT NOT NULL DEFAULT '',
    device_name TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    logo_url TEXT NOT NULL DEFAULT '',
    stream_url TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    poster_url TEXT NOT NULL DEFAULT '',
    banner_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    genre TEXT NOT NULL,
    release_year INTEGER NOT NULL,
    rating TEXT NOT NULL DEFAULT '12+',
    duration_minutes INTEGER NOT NULL DEFAULT 90,
    stream_url TEXT NOT NULL,
    trailer_url TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    poster_url TEXT NOT NULL DEFAULT '',
    banner_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    genre TEXT NOT NULL,
    release_year INTEGER NOT NULL,
    rating TEXT NOT NULL DEFAULT '14+',
    featured INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seasons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series_id INTEGER NOT NULL,
    season_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS episodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series_id INTEGER NOT NULL,
    season_id INTEGER NOT NULL,
    episode_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    duration_minutes INTEGER NOT NULL DEFAULT 42,
    stream_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    FOREIGN KEY (series_id) REFERENCES series(id) ON DELETE CASCADE,
    FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_type TEXT NOT NULL,
    item_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, item_type, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS watch_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_type TEXT NOT NULL,
    item_id INTEGER NOT NULL,
    progress_seconds INTEGER NOT NULL DEFAULT 0,
    duration_seconds INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, item_type, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_type TEXT NOT NULL,
    actor_label TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

export function logActivity(
  actorType: 'admin' | 'user' | 'system',
  actorLabel: string,
  action: string,
  target = '',
  details = '',
  ip = ''
): void {
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO activity_logs (actor_type, actor_label, action, target, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(actorType, actorLabel, action, target, details, ip, now);
}

export function syncExpiredUsers(): number {
  const now = new Date().toISOString();
  const expiredRows = db
    .prepare("SELECT id, username FROM users WHERE status = 'active' AND expires_at <= ?")
    .all(now) as Array<{ id: number; username: string }>;

  if (expiredRows.length > 0) {
    const updateUser = db.prepare("UPDATE users SET status = 'expired', updated_at = ? WHERE id = ?");
    const revokeSess = db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?');
    for (const row of expiredRows) {
      updateUser.run(now, row.id);
      revokeSess.run(row.id);
      logActivity('system', 'Controle de Validade', 'EXPIRACAO_AUTOMATICA', row.username, 'Conta expirada automaticamente pelo servidor');
    }
  }
  return expiredRows.length;
}

export function seedAuthorizedCatalogIfEmpty(): void {
  const channelCount = (db.prepare('SELECT COUNT(*) as c FROM channels').get() as { c: number }).c;
  const movieCount = (db.prepare('SELECT COUNT(*) as c FROM movies').get() as { c: number }).c;
  const seriesCount = (db.prepare('SELECT COUNT(*) as c FROM series').get() as { c: number }).c;
  const now = new Date().toISOString();

  // Authorized Creative Commons / Open Standard public HLS M3U8 test & open-cinema streams
  if (channelCount === 0) {
    const insertChannel = db.prepare(
      'INSERT INTO channels (name, logo_url, stream_url, category, description, status, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const seedChannels = [
      {
        name: 'LINKCERTO Cinema HD',
        logo_url: '',
        stream_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
        category: 'Cinema & Séries',
        description: 'Transmissão contínua em alta definição com animações e curtas autorizados em Creative Commons.',
        sort_order: 1,
      },
      {
        name: 'Canal Ciência & Oceano',
        logo_url: '',
        stream_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
        category: 'Documentários',
        description: 'Stream fMP4 adaptativo com múltiplas faixas de resolução e áudio para testes em TV Box.',
        sort_order: 2,
      },
      {
        name: 'LINKCERTO Notícias 24h',
        logo_url: '',
        stream_url: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
        category: 'Notícias',
        description: 'Sinal ao vivo de baixa latência para cobertura contínua e informativos.',
        sort_order: 3,
      },
      {
        name: 'Esporte & Aventura UHD',
        logo_url: '',
        stream_url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
        category: 'Esportes',
        description: 'Programação esportiva e produções de ação com taxa de bits adaptativa.',
        sort_order: 4,
      },
      {
        name: 'Cultura & Música HD',
        logo_url: '',
        stream_url: 'https://test-streams.mux.dev/pts_shift/master.m3u8',
        category: 'Variedades',
        description: 'Shows independentes, música instrumental e festivais culturais autorizados.',
        sort_order: 5,
      },
    ];
    for (const ch of seedChannels) {
      insertChannel.run(ch.name, ch.logo_url, ch.stream_url, ch.category, ch.description, 'active', ch.sort_order, now);
    }
  }

  if (movieCount === 0) {
    const insertMovie = db.prepare(
      'INSERT INTO movies (title, poster_url, banner_url, description, genre, release_year, rating, duration_minutes, stream_url, trailer_url, featured, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    const seedMovies = [
      {
        title: 'Horizonte Submerso',
        poster_url: '/src/assets/images/poster_oceano_profundo_1796344803923.jpg',
        banner_url: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
        description: 'Uma expedição oceanográfica enfrenta tempestades no Atlântico Sul enquanto envia um submersível autônomo às fossas mais profundas do planeta.',
        genre: 'Documentário',
        release_year: 2025,
        rating: '12+',
        duration_minutes: 108,
        stream_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
        trailer_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
        featured: 1,
      },
      {
        title: 'Código Aurora',
        poster_url: '/src/assets/images/poster_codigo_aurora_1796344804542.jpg',
        banner_url: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
        description: 'A bordo de uma estação orbital sobre o círculo polar, uma engenheira descobre uma transmissão criptografada capaz de reescrever a rede elétrica global.',
        genre: 'Ficção Científica',
        release_year: 2026,
        rating: '14+',
        duration_minutes: 124,
        stream_url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
        trailer_url: 'https://test-streams.mux.dev/tos_ismc/main.m3u8',
        featured: 1,
      },
      {
        title: 'Sertão Vivo',
        poster_url: '/src/assets/images/poster_sertao_vivo_1796344804366.jpg',
        banner_url: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
        description: 'Retrato cinematográfico dos cânions dourados e das comunidades resilientes que preservam a memória e as águas do semiárido brasileiro.',
        genre: 'Documentário',
        release_year: 2024,
        rating: 'Livre',
        duration_minutes: 92,
        stream_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
        trailer_url: '',
        featured: 0,
      },
      {
        title: 'Cidade Elétrica',
        poster_url: '/src/assets/images/poster_cidade_eletrica_1796344805669.jpg',
        banner_url: '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
        description: 'Sob chuva constante na orla metropolitana, um inspetor investiga o desaparecimento de um arquiteto ligado à maior rede de energia limpa do país.',
        genre: 'Suspense',
        release_year: 2025,
        rating: '16+',
        duration_minutes: 115,
        stream_url: 'https://test-streams.mux.dev/pts_shift/master.m3u8',
        trailer_url: '',
        featured: 1,
      },
    ];

    for (const m of seedMovies) {
      insertMovie.run(
        m.title,
        m.poster_url,
        m.banner_url,
        m.description,
        m.genre,
        m.release_year,
        m.rating,
        m.duration_minutes,
        m.stream_url,
        m.trailer_url,
        m.featured,
        'active',
        now
      );
    }
  }

  if (seriesCount === 0) {
    const res = db
      .prepare(
        'INSERT INTO series (title, poster_url, banner_url, description, genre, release_year, rating, featured, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        'Crônicas do Observatório',
        '/src/assets/images/poster_cronicas_tempo_1796344805481.jpg',
        '/src/assets/images/hero_horizon_cinema_1796344804001.jpg',
        'Astrônomos isolados em um observatório histórico registram anomalias no céu austral que conectam descobertas do século XIX a missões espaciais atuais.',
        'Mistério',
        2026,
        '14+',
        1,
        'active',
        now
      );

    const seriesId = Number(res.lastInsertRowid);
    const s1 = db
      .prepare('INSERT INTO seasons (series_id, season_number, title) VALUES (?, ?, ?)')
      .run(seriesId, 1, 'Temporada 1');
    const season1Id = Number(s1.lastInsertRowid);

    const insertEp = db.prepare(
      'INSERT INTO episodes (series_id, season_id, episode_number, title, description, duration_minutes, stream_url, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertEp.run(
      seriesId,
      season1Id,
      1,
      'A Primeira Lente',
      'A equipe restaura o telescópio de latão e capta o primeiro sinal anômalo na constelação do Cruzeiro.',
      44,
      'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      'active'
    );
    insertEp.run(
      seriesId,
      season1Id,
      2,
      'Diário de Bordo 1898',
      'Cadernos ocultos sob a cúpula revelam coordenadas idênticas às do satélite recém-lançado.',
      46,
      'https://test-streams.mux.dev/tos_ismc/main.m3u8',
      'active'
    );
    insertEp.run(
      seriesId,
      season1Id,
      3,
      'Eclipse no Meridiano',
      'Durante o alinhamento lunar, uma transmissão de alta frequência confirma a origem do sinal.',
      48,
      'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
      'active'
    );
  }
}

seedAuthorizedCatalogIfEmpty();
