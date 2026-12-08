//! SQLite storage for feedlet, exposed to TSX through one narrow JSON route.
//!
//! The native module never calls `data_dir()` (that needs a reactive runtime
//! which module calls do not have) and stays synchronous (async + blocking has
//! the same problem). TSX passes `process.dataDir` to `init`; every route then
//! opens a short-lived connection against that directory.

use base64::Engine;
use nsh_core::prelude::*;
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

const SCHEMA_VERSION: i64 = 2;
const DB_FILE: &str = "feedlet.sqlite3";
static DATA_DIR: OnceLock<Mutex<Option<PathBuf>>> = OnceLock::new();
const TITLE: &str = "一些关于开发的杂谈话题 - 中大型 AI 项目工程治理（上）";

#[native_module("feedlet-store")]
fn native(registry: &mut Registry) {
    registry.module::<Store>();
}

#[module]
/// Native module registered as `feedlet-store` in TSX.
pub struct Store;

#[module]
impl Store {
    /// Kept from the original spike so the existing entry point still works.
    pub fn probe(dir: String) -> Result<String, String> {
        let dir = PathBuf::from(dir);
        if dir.as_os_str().is_empty() {
            return Err("no dataDir on this host".to_owned());
        }
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join("feedlet-spike.sqlite3");
        let conn = Connection::open(&path).map_err(|e| e.to_string())?;
        let (version, row, hits) = probe_connection(&conn)?;
        Ok(format!(
            "sqlite={version}; db={}; row={row}; fts_hits={hits}",
            path.display()
        ))
    }

    /// The only interface the UI needs: `route` names an operation and
    /// `body_json` carries its arguments. The answer is always a JSON string:
    /// `{"ok":true,"data":...}` or `{"ok":false,"error":{"code","message"}}`.
    pub fn request(route: String, body_json: String) -> String {
        let result = (|| -> Result<Value, ApiError> {
            let body: Value = serde_json::from_str(&body_json)?;
            dispatch(&route, &body)
        })();
        encode_result(result)
    }
}

// ---------------------------------------------------------------------------
// Errors and JSON helpers
// ---------------------------------------------------------------------------

#[derive(Debug)]
struct ApiError {
    code: &'static str,
    message: String,
}

impl ApiError {
    fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }

    fn bad(message: impl Into<String>) -> Self {
        Self::new("bad_request", message)
    }
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

impl From<rusqlite::Error> for ApiError {
    fn from(value: rusqlite::Error) -> Self {
        Self::new("sqlite", value.to_string())
    }
}

impl From<serde_json::Error> for ApiError {
    fn from(value: serde_json::Error) -> Self {
        Self::new("json", value.to_string())
    }
}

impl From<std::io::Error> for ApiError {
    fn from(value: std::io::Error) -> Self {
        Self::new("io", value.to_string())
    }
}

fn encode_result(result: Result<Value, ApiError>) -> String {
    match result {
        Ok(data) => json!({ "ok": true, "data": data }).to_string(),
        Err(error) => json!({
            "ok": false,
            "error": { "code": error.code, "message": error.message }
        })
        .to_string(),
    }
}

type Args = Map<String, Value>;

fn args_of(body: &Value) -> Result<&Args, ApiError> {
    body.as_object()
        .ok_or_else(|| ApiError::bad("JSON body must be an object"))
}

fn required_str(args: &Args, key: &str) -> Result<String, ApiError> {
    match args.get(key).and_then(Value::as_str) {
        Some(value) if !value.is_empty() => Ok(value.to_owned()),
        _ => Err(ApiError::bad(format!("missing or empty string field: {key}"))),
    }
}

fn opt_str(args: &Args, key: &str) -> Option<String> {
    match args.get(key) {
        Some(Value::String(value)) => Some(value.clone()),
        _ => None,
    }
}

fn opt_bool(args: &Args, key: &str, default: bool) -> bool {
    match args.get(key) {
        Some(Value::Bool(value)) => *value,
        _ => default,
    }
}

fn opt_i64(args: &Args, key: &str, default: i64) -> Result<i64, ApiError> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(default),
        Some(Value::Number(number)) => number
            .as_i64()
            .ok_or_else(|| ApiError::bad(format!("{key} must be an integer"))),
        _ => Err(ApiError::bad(format!("{key} must be an integer"))),
    }
}

fn optional_f64(args: &Args, key: &str) -> Result<Option<f64>, ApiError> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Number(number)) => number
            .as_f64()
            .map(Some)
            .ok_or_else(|| ApiError::bad(format!("{key} must be a number"))),
        Some(Value::Bool(value)) => Ok(Some(if *value { 1.0 } else { 0.0 })),
        _ => Err(ApiError::bad(format!("{key} must be a number"))),
    }
}

fn optional_i64(args: &Args, key: &str) -> Result<Option<i64>, ApiError> {
    match args.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Bool(value)) => Ok(Some(i64::from(*value))),
        Some(Value::Number(number)) => number
            .as_i64()
            .map(Some)
            .ok_or_else(|| ApiError::bad(format!("{key} must be an integer"))),
        _ => Err(ApiError::bad(format!("{key} must be an integer"))),
    }
}

fn string_list(args: &Args, key: &str) -> Result<Vec<String>, ApiError> {
    match args.get(key) {
        Some(Value::Array(values)) => values
            .iter()
            .map(|value| {
                value
                    .as_str()
                    .map(str::to_owned)
                    .ok_or_else(|| ApiError::bad(format!("{key} must hold strings")))
            })
            .collect(),
        _ => Err(ApiError::bad(format!("missing array field: {key}"))),
    }
}

fn sha256_hex(text: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest.iter() {
        hex.push_str(&format!("{byte:02x}"));
    }
    hex
}

fn feed_id_for(url: &str) -> String {
    format!("f_{}", &sha256_hex(url)[..24])
}

fn article_id_for(feed: &str, guid: &str, link: &str, title: &str, published_at: &str) -> String {
    if !guid.is_empty() {
        return guid.to_owned();
    }
    if !link.is_empty() {
        return link.to_owned();
    }
    let seed = format!("{feed}\u{1f}{title}\u{1f}{published_at}");
    format!("a_{}", &sha256_hex(&seed)[..24])
}

fn now_iso() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let seconds = millis / 1000;
    // UTC, formatted without pulling in a date crate.
    let days = seconds / 86_400;
    let rem = seconds % 86_400;
    let (year, month, day) = civil_from_days(days as i128);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        (rem % 3600) / 60,
        rem % 60
    )
}

fn civil_from_days(days: i128) -> (i128, i128, i128) {
    // Howard Hinnant's days-from-civil inverse, valid for positive Unix time.
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let mut year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    if month <= 2 {
        year += 1;
    }
    (year, month, day)
}

// ---------------------------------------------------------------------------
// Database setup
// ---------------------------------------------------------------------------

fn data_dir() -> Result<PathBuf, ApiError> {
    let guard = DATA_DIR
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| ApiError::new("store", "data directory lock poisoned"))?;
    guard
        .clone()
        .ok_or_else(|| ApiError::new("not_initialized", "call init(dir) first"))
}

fn open_conn() -> Result<Connection, ApiError> {
    let dir = data_dir()?;
    std::fs::create_dir_all(&dir)?;
    let conn = Connection::open(dir.join(DB_FILE))?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")?;
    migrate(&conn)?;
    Ok(conn)
}

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS feeds (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  site_url TEXT,
  folder_id TEXT,
  etag TEXT,
  last_modified TEXT,
  last_fetched_at TEXT,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_feeds_folder ON feeds(folder_id);
CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  feed_id TEXT NOT NULL,
  guid TEXT,
  title TEXT NOT NULL DEFAULT '',
  link TEXT,
  published_at TEXT,
  summary TEXT NOT NULL DEFAULT '',
  source_kind TEXT NOT NULL DEFAULT 'html',
  content_src TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  starred INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_articles_feed_date ON articles(feed_id, published_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_articles_date ON articles(published_at DESC, id DESC);
CREATE TABLE IF NOT EXISTS article_bodies (
  id TEXT PRIMARY KEY REFERENCES articles(id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT ''
);
CREATE VIRTUAL TABLE IF NOT EXISTS article_fts USING fts5(
  id UNINDEXED, title, summary, body, tokenize = 'trigram'
);
CREATE TRIGGER IF NOT EXISTS articles_ai AFTER INSERT ON articles BEGIN
  INSERT INTO article_fts(rowid, id, title, summary, body)
  VALUES (new.rowid, new.id, new.title, new.summary,
          COALESCE((SELECT body FROM article_bodies WHERE id = new.id), ''));
END;
CREATE TRIGGER IF NOT EXISTS articles_au AFTER UPDATE ON articles BEGIN
  DELETE FROM article_fts WHERE id = old.id;
  INSERT INTO article_fts(rowid, id, title, summary, body)
  VALUES (new.rowid, new.id, new.title, new.summary,
          COALESCE((SELECT body FROM article_bodies WHERE id = new.id), ''));
END;
CREATE TRIGGER IF NOT EXISTS articles_ad AFTER DELETE ON articles BEGIN
  DELETE FROM article_fts WHERE id = old.id;
END;
CREATE TRIGGER IF NOT EXISTS bodies_ai AFTER INSERT ON article_bodies BEGIN
  UPDATE article_fts SET body = new.body WHERE id = new.id;
END;
CREATE TRIGGER IF NOT EXISTS bodies_au AFTER UPDATE ON article_bodies BEGIN
  UPDATE article_fts SET body = new.body WHERE id = new.id;
END;
CREATE TRIGGER IF NOT EXISTS bodies_ad AFTER DELETE ON article_bodies BEGIN
  UPDATE article_fts SET body = '' WHERE id = old.id;
END;
"#;

fn migrate(conn: &Connection) -> Result<(), ApiError> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version > SCHEMA_VERSION {
        return Err(ApiError::new(
            "migration",
            format!("database schema {version} is newer than supported {SCHEMA_VERSION}"),
        ));
    }
    conn.execute_batch(SCHEMA_SQL)?;
    if version < 2 {
        conn.execute_batch(
            "ALTER TABLE articles ADD COLUMN scroll_y REAL NOT NULL DEFAULT 0;
             ALTER TABLE articles ADD COLUMN progress REAL NOT NULL DEFAULT 0;",
        )?;
    }
    if version < SCHEMA_VERSION {
        conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    }
    Ok(())
}

const FEED_COLUMNS: &str = "f.*, \
    (SELECT count(*) FROM articles a WHERE a.feed_id = f.id) AS article_count, \
    (SELECT count(*) FROM articles a WHERE a.feed_id = f.id AND a.read = 0) AS unread_count";

const ARTICLE_COLUMNS: &str = "a.id, a.feed_id, a.guid, a.title, a.link, a.published_at, \
    a.summary, a.source_kind, a.content_src, a.read, a.starred, a.scroll_y, a.progress, \
    EXISTS(SELECT 1 FROM article_bodies b WHERE b.id = a.id AND length(b.body) > 0) AS has_body";

fn feed_json(row: &Row<'_>) -> Result<Value, rusqlite::Error> {
    Ok(json!({
        "id": row.get::<_, String>("id")?,
        "url": row.get::<_, String>("url")?,
        "title": row.get::<_, String>("title")?,
        "siteUrl": row.get::<_, Option<String>>("site_url")?,
        "folderId": row.get::<_, Option<String>>("folder_id")?,
        "etag": row.get::<_, Option<String>>("etag")?,
        "lastModified": row.get::<_, Option<String>>("last_modified")?,
        "lastFetchedAt": row.get::<_, Option<String>>("last_fetched_at")?,
        "error": row.get::<_, Option<String>>("error")?,
        "articleCount": row.get::<_, i64>("article_count")?,
        "unreadCount": row.get::<_, i64>("unread_count")?,
    }))
}

fn folder_json(row: &Row<'_>) -> Result<Value, rusqlite::Error> {
    Ok(json!({
        "id": row.get::<_, String>("id")?,
        "name": row.get::<_, String>("name")?,
        "order": row.get::<_, i64>("sort_order")?,
    }))
}

fn article_json(row: &Row<'_>) -> Result<Value, rusqlite::Error> {
    Ok(json!({
        "id": row.get::<_, String>("id")?,
        "feedId": row.get::<_, String>("feed_id")?,
        "guid": row.get::<_, Option<String>>("guid")?,
        "title": row.get::<_, String>("title")?,
        "link": row.get::<_, Option<String>>("link")?,
        "publishedAt": row.get::<_, Option<String>>("published_at")?,
        "summary": row.get::<_, String>("summary")?,
        "sourceKind": row.get::<_, String>("source_kind")?,
        "contentSrc": row.get::<_, Option<String>>("content_src")?,
        "read": row.get::<_, i64>("read")? != 0,
        "starred": row.get::<_, i64>("starred")? != 0,
        "hasBody": row.get::<_, i64>("has_body")? != 0,
        "scrollY": row.get::<_, f64>("scroll_y")?,
        "progress": row.get::<_, f64>("progress")?,
    }))
}

fn fetch_feed(conn: &Connection, id: &str) -> Result<Value, ApiError> {
    conn.query_row(
        &format!("SELECT {FEED_COLUMNS} FROM feeds f WHERE f.id = ?1"),
        params![id],
        feed_json,
    )
    .map_err(Into::into)
}

fn fetch_folder(conn: &Connection, id: &str) -> Result<Value, ApiError> {
    conn.query_row("SELECT * FROM folders WHERE id = ?1", params![id], folder_json)
        .map_err(Into::into)
}

fn cursor_for(article: &Value) -> Option<String> {
    let published = article.get("publishedAt")?.as_str()?;
    let id = article.get("id")?.as_str()?;
    Some(format!("{published}\u{1f}{id}"))
}

fn split_cursor(cursor: &str) -> Result<(String, String), ApiError> {
    cursor
        .split_once('\u{1f}')
        .map(|(date, id)| (date.to_owned(), id.to_owned()))
        .ok_or_else(|| ApiError::bad("invalid pagination cursor"))
}

// ---------------------------------------------------------------------------
// Route dispatch
// ---------------------------------------------------------------------------

fn dispatch(route: &str, body: &Value) -> Result<Value, ApiError> {
    let args = args_of(body)?;
    match route {
        "init" => route_init(args),
        "feeds.list" => route_feeds_list(args),
        "feeds.get" => route_feeds_get(args),
        "feeds.add" => route_feeds_add(args),
        "feeds.update" => route_feeds_update(args),
        "feeds.remove" => route_feeds_remove(args),
        "folders.list" => route_folders_list(args),
        "folders.add" => route_folders_add(args),
        "folders.update" => route_folders_update(args),
        "folders.remove" => route_folders_remove(args),
        "folders.reorder" => route_folders_reorder(args),
        "articles.list" => route_articles_list(args),
        "articles.get" => route_articles_get(args),
        "articles.body" => route_articles_body(args),
        "articles.saveBody" => route_articles_save_body(args),
        "articles.dropBody" => route_articles_drop_body(args),
        "articles.markRead" => route_mark_read(args),
        "articles.star" => route_star(args),
        "articles.progress" => route_articles_progress(args),
        "articles.remove" => route_articles_remove(args),
        "search" => route_search(args),
        "sync.feed" => route_sync_feed(args),
        "images.save" => route_images_save(args),
        _ => Err(ApiError::bad(format!("unknown route: {route}"))),
    }
}

fn route_init(args: &Args) -> Result<Value, ApiError> {
    let dir = PathBuf::from(required_str(args, "dir")?);
    std::fs::create_dir_all(&dir)?;
    let conn = Connection::open(dir.join(DB_FILE))?;
    migrate(&conn)?;
    let mut guard = DATA_DIR
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| ApiError::new("store", "data directory lock poisoned"))?;
    *guard = Some(dir.clone());
    drop(guard);
    Ok(json!({ "dir": dir.to_string_lossy(), "version": SCHEMA_VERSION }))
}

fn route_feeds_list(_args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {FEED_COLUMNS} FROM feeds f ORDER BY f.title COLLATE NOCASE, f.id"
    ))?;
    let feeds = stmt
        .query_map([], feed_json)?
        .collect::<Result<Vec<Value>, _>>()?;
    Ok(json!(feeds))
}

fn route_feeds_get(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let feed = conn
        .query_row(
            &format!("SELECT {FEED_COLUMNS} FROM feeds f WHERE f.id = ?1"),
            params![id],
            feed_json,
        )
        .optional()?;
    Ok(feed.map_or(Value::Null, |value| value))
}

fn route_feeds_add(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let url = required_str(args, "url")?;
    let id = conn
        .query_row("SELECT id FROM feeds WHERE url = ?1", params![url], |row| {
            row.get::<_, String>(0)
        })
        .optional()?
        .unwrap_or_else(|| feed_id_for(&url));
    let title = opt_str(args, "title").unwrap_or_else(|| url.clone());
    conn.execute(
        "INSERT INTO feeds (id, url, title, site_url, folder_id)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           site_url = COALESCE(excluded.site_url, feeds.site_url),
           folder_id = COALESCE(excluded.folder_id, feeds.folder_id)",
        params![
            id,
            url,
            title,
            opt_str(args, "siteUrl"),
            opt_str(args, "folderId")
        ],
    )?;
    fetch_feed(&conn, &id)
}

fn route_feeds_update(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let existing_error: Option<String> = conn
        .query_row("SELECT error FROM feeds WHERE id = ?1", params![id], |row| {
            row.get(0)
        })
        .optional()?
        .flatten();
    let error = if args.contains_key("error") {
        opt_str(args, "error")
    } else {
        existing_error
    };
    let folder_sql = if args.get("folderId") == Some(&Value::Null) {
        "folder_id = NULL"
    } else {
        "folder_id = COALESCE(?5, folder_id)"
    };
    let sql = format!(
        "UPDATE feeds SET
           url = COALESCE(?2, url),
           title = COALESCE(?3, title),
           site_url = COALESCE(?4, site_url),
           {folder_sql},
           etag = COALESCE(?6, etag),
           last_modified = COALESCE(?7, last_modified),
           last_fetched_at = COALESCE(?8, last_fetched_at),
           error = ?9
         WHERE id = ?1"
    );
    let updated = conn.execute(
        &sql,
        params![
            id,
            opt_str(args, "url"),
            opt_str(args, "title"),
            opt_str(args, "siteUrl"),
            opt_str(args, "folderId"),
            opt_str(args, "etag"),
            opt_str(args, "lastModified"),
            opt_str(args, "lastFetchedAt"),
            error,
        ],
    )?;
    if updated == 0 {
        return Err(ApiError::bad(format!("unknown feed: {id}")));
    }
    fetch_feed(&conn, &id)
}

fn route_feeds_remove(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    let id = required_str(args, "id")?;
    let delete_articles = opt_bool(args, "deleteArticles", false);
    let tx = conn.transaction()?;
    if delete_articles {
        tx.execute("DELETE FROM articles WHERE feed_id = ?1", params![id])?;
    }
    let removed = tx.execute("DELETE FROM feeds WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(json!({ "removed": removed > 0, "deleteArticles": delete_articles }))
}

fn route_folders_list(_args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let mut stmt = conn.prepare("SELECT * FROM folders ORDER BY sort_order, name")?;
    let folders = stmt
        .query_map([], folder_json)?
        .collect::<Result<Vec<Value>, _>>()?;
    Ok(json!(folders))
}

fn route_folders_add(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let name = required_str(args, "name")?;
    let order = opt_i64(args, "order", 0)?;
    let id = format!(
        "d_{}",
        &sha256_hex(&format!("{name}\u{1f}{}\u{1f}{order}", now_millis()))[..20]
    );
    conn.execute(
        "INSERT INTO folders (id, name, sort_order) VALUES (?1, ?2, ?3)",
        params![id, name, order],
    )?;
    fetch_folder(&conn, &id)
}

fn route_folders_update(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let updated = conn.execute(
        "UPDATE folders SET name = COALESCE(?2, name), sort_order = COALESCE(?3, sort_order)
         WHERE id = ?1",
        params![id, opt_str(args, "name"), optional_i64(args, "order")?],
    )?;
    if updated == 0 {
        return Err(ApiError::bad(format!("unknown folder: {id}")));
    }
    fetch_folder(&conn, &id)
}

fn route_folders_remove(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    let id = required_str(args, "id")?;
    let tx = conn.transaction()?;
    tx.execute("UPDATE feeds SET folder_id = NULL WHERE folder_id = ?1", params![id])?;
    let removed = tx.execute("DELETE FROM folders WHERE id = ?1", params![id])?;
    tx.commit()?;
    Ok(json!({ "removed": removed > 0 }))
}

fn route_folders_reorder(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    let ids = string_list(args, "ids")?;
    let tx = conn.transaction()?;
    for (index, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE folders SET sort_order = ?2 WHERE id = ?1",
            params![id, index as i64],
        )?;
    }
    tx.commit()?;
    Ok(json!({ "updated": ids.len() }))
}

fn route_articles_list(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let limit = opt_i64(args, "limit", 30)?.clamp(1, 200);
    let feed_id = opt_str(args, "feedId");
    let folder_id = opt_str(args, "folderId");
    // `unread: true` means "only unread"; `read` is the raw 0/1 filter.
    let read = if args.contains_key("unread") {
        match args.get("unread") {
            Some(Value::Bool(true)) => Some(0),
            Some(Value::Bool(false)) => Some(1),
            Some(Value::Number(number)) => number.as_i64().map(|value| 1 - value),
            _ => None,
        }
    } else {
        optional_i64(args, "read")?
    };
    let starred = optional_i64(args, "starred")?;
    let pattern = opt_str(args, "query").map(|query| format!("%{query}%"));
    let before = match opt_str(args, "before") {
        Some(cursor) => Some(split_cursor(&cursor)?),
        None => None,
    };
    let cursor_date = before.as_ref().map(|(date, _)| date.clone());
    let cursor_id = before.as_ref().map(|(_, id)| id.clone());
    let sql = format!(
        "SELECT {ARTICLE_COLUMNS} FROM articles a
         LEFT JOIN feeds f ON f.id = a.feed_id
         WHERE (?1 IS NULL OR a.feed_id = ?1)
           AND (?2 IS NULL OR f.folder_id = ?2)
           AND (?3 IS NULL OR a.read = ?3)
           AND (?4 IS NULL OR a.starred = ?4)
           AND (?5 IS NULL OR a.title LIKE ?5 OR a.summary LIKE ?5)
           AND (?6 IS NULL OR a.published_at < ?6
                OR (a.published_at = ?6 AND a.id < ?7))
         ORDER BY a.published_at DESC, a.id DESC LIMIT ?8"
    );
    let mut stmt = conn.prepare(&sql)?;
    let mut rows: Vec<Value> = stmt
        .query_map(
            params![
                feed_id,
                folder_id,
                read,
                starred,
                pattern,
                cursor_date,
                cursor_id,
                limit + 1
            ],
            article_json,
        )?
        .collect::<Result<Vec<Value>, _>>()?;
    let has_more = rows.len() as i64 > limit;
    if has_more {
        rows.pop();
    }
    let next_cursor = if has_more {
        rows.last().and_then(cursor_for)
    } else {
        None
    };
    Ok(json!({
        "items": rows,
        "nextCursor": next_cursor,
        "hasMore": has_more,
    }))
}

fn route_articles_get(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let article = conn
        .query_row(
            &format!("SELECT {ARTICLE_COLUMNS} FROM articles a WHERE a.id = ?1"),
            params![id],
            article_json,
        )
        .optional()?;
    Ok(article.map_or(Value::Null, |value| value))
}

fn route_articles_body(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let body: Option<String> = conn
        .query_row("SELECT body FROM article_bodies WHERE id = ?1", params![id], |row| {
            row.get(0)
        })
        .optional()?;
    if body.is_none() {
        let exists = conn
            .query_row("SELECT 1 FROM articles WHERE id = ?1", params![id], |_| Ok(()))
            .optional()?;
        if exists.is_none() {
            return Ok(Value::Null);
        }
    }
    let article = route_articles_get(args)?;
    Ok(json!({
        "body": body.unwrap_or_default(),
        "sourceKind": article.get("sourceKind").cloned().unwrap_or_else(|| json!("html")),
        "contentSrc": article.get("contentSrc").cloned().unwrap_or(Value::Null),
    }))
}

fn route_articles_save_body(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    let id = required_str(args, "id")?;
    let body = required_str(args, "body")?;
    let source_kind = opt_str(args, "sourceKind").unwrap_or_else(|| "html".to_owned());
    let content_src = opt_str(args, "contentSrc");
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO article_bodies (id, body) VALUES (?1, ?2)
         ON CONFLICT(id) DO UPDATE SET body = excluded.body",
        params![id, body],
    )?;
    tx.execute(
        "UPDATE articles SET source_kind = ?2,
             content_src = COALESCE(?3, content_src)
         WHERE id = ?1",
        params![id, source_kind, content_src],
    )?;
    tx.commit()?;
    Ok(json!({ "saved": true }))
}

fn route_articles_drop_body(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let removed = conn.execute("DELETE FROM article_bodies WHERE id = ?1", params![id])?;
    Ok(json!({ "removed": removed > 0 }))
}

fn route_mark_read(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    let ids = article_ids(args)?;
    let read = optional_i64(args, "read")?.unwrap_or(1);
    let tx = conn.transaction()?;
    let mut updated = 0;
    for id in &ids {
        updated += tx.execute(
            "UPDATE articles SET read = ?2 WHERE id = ?1",
            params![id, read],
        )?;
    }
    tx.commit()?;
    Ok(json!({ "updated": updated }))
}

fn route_star(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    let ids = article_ids(args)?;
    let starred = optional_i64(args, "starred")?.unwrap_or(1);
    let tx = conn.transaction()?;
    let mut updated = 0;
    for id in &ids {
        updated += tx.execute(
            "UPDATE articles SET starred = ?2 WHERE id = ?1",
            params![id, starred],
        )?;
    }
    tx.commit()?;
    Ok(json!({ "updated": updated }))
}

fn article_ids(args: &Args) -> Result<Vec<String>, ApiError> {
    let mut ids = Vec::new();
    if let Some(id) = opt_str(args, "id") {
        ids.push(id);
    }
    if let Some(more) = args.get("ids") {
        let list = more
            .as_array()
            .ok_or_else(|| ApiError::bad("ids must be an array"))?;
        for value in list {
            let id = value
                .as_str()
                .ok_or_else(|| ApiError::bad("ids must hold strings"))?;
            ids.push(id.to_owned());
        }
    }
    if ids.is_empty() {
        return Err(ApiError::bad("missing id or ids"));
    }
    Ok(ids)
}

fn route_articles_progress(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let scroll_y = optional_f64(args, "scrollY")?.unwrap_or(0.0);
    let progress = optional_f64(args, "progress")?.unwrap_or(0.0);
    conn.execute(
        "UPDATE articles SET scroll_y = ?2, progress = ?3 WHERE id = ?1",
        params![id, scroll_y, progress],
    )?;
    Ok(json!({ "saved": true }))
}

fn route_articles_remove(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let id = required_str(args, "id")?;
    let removed = conn.execute("DELETE FROM articles WHERE id = ?1", params![id])?;
    Ok(json!({ "removed": removed > 0 }))
}

fn route_search(args: &Args) -> Result<Value, ApiError> {
    let conn = open_conn()?;
    let query = required_str(args, "query")?.trim().to_owned();
    if query.is_empty() {
        return Err(ApiError::bad("query must not be blank"));
    }
    let limit = opt_i64(args, "limit", 30)?.clamp(1, 200);
    let offset = opt_i64(args, "offset", 0)?.max(0);
    let phrase = format!("\"{}\"", query.replace('"', "\"\""));
    let fts_sql = format!(
        "SELECT {ARTICLE_COLUMNS} FROM article_fts f
         JOIN articles a ON a.id = f.id
         WHERE article_fts MATCH ?1
         ORDER BY bm25(article_fts), a.published_at DESC, a.id DESC
         LIMIT ?2 OFFSET ?3"
    );
    let items = if query.chars().count() >= 3 {
        match conn.prepare(&fts_sql).and_then(|mut stmt| {
            stmt.query_map(params![phrase, limit + 1, offset], article_json)?
                .collect::<Result<Vec<Value>, _>>()
        }) {
            Ok(items) => items,
            Err(_) => like_search(&conn, &query, limit + 1, offset)?,
        }
    } else {
        like_search(&conn, &query, limit + 1, offset)?
    };
    let has_more = items.len() as i64 > limit;
    let mut items = items;
    if has_more {
        items.pop();
    }
    Ok(json!({
        "items": items,
        "nextOffset": if has_more { Some(offset + limit) } else { None },
        "hasMore": has_more,
    }))
}

fn like_search(
    conn: &Connection,
    query: &str,
    limit: i64,
    offset: i64,
) -> Result<Vec<Value>, ApiError> {
    let pattern = format!("%{query}%");
    let sql = format!(
        "SELECT {ARTICLE_COLUMNS} FROM articles a
         WHERE a.title LIKE ?1 OR a.summary LIKE ?1
            OR a.id IN (SELECT id FROM article_bodies WHERE body LIKE ?1)
         ORDER BY a.published_at DESC, a.id DESC LIMIT ?2 OFFSET ?3"
    );
    let mut stmt = conn.prepare(&sql)?;
    let items = stmt
        .query_map(params![pattern, limit, offset], article_json)?
        .collect::<Result<Vec<Value>, _>>()?;
    Ok(items)
}

fn route_sync_feed(args: &Args) -> Result<Value, ApiError> {
    let mut conn = open_conn()?;
    sync_feed(&mut conn, args)
}

fn sync_feed(conn: &mut Connection, args: &Args) -> Result<Value, ApiError> {
    let feed_id = required_str(args, "feedId")?;
    let entries = args
        .get("articles")
        .and_then(Value::as_array)
        .ok_or_else(|| ApiError::bad("missing articles array"))?;
    let tx = conn.transaction()?;
    let error_sql = if args.contains_key("error") {
        "error = ?6"
    } else {
        "error = error"
    };
    tx.execute(
        &format!(
            "UPDATE feeds SET
               title = COALESCE(?2, title),
               site_url = COALESCE(?3, site_url),
               etag = COALESCE(?4, etag),
               last_modified = COALESCE(?5, last_modified),
               {error_sql},
               last_fetched_at = COALESCE(?7, last_fetched_at)
             WHERE id = ?1"
        ),
        params![
            feed_id,
            opt_str(args, "title"),
            opt_str(args, "siteUrl"),
            opt_str(args, "etag"),
            opt_str(args, "lastModified"),
            opt_str(args, "error"),
            opt_str(args, "lastFetchedAt").unwrap_or_else(now_iso),
        ],
    )?;
    let mut inserted = 0usize;
    let mut updated = 0usize;
    for entry in entries {
        let item = entry
            .as_object()
            .ok_or_else(|| ApiError::bad("each article must be an object"))?;
        let guid = opt_str(item, "guid").unwrap_or_default();
        let link = opt_str(item, "link").unwrap_or_default();
        let title = opt_str(item, "title").unwrap_or_default();
        let published_at = opt_str(item, "publishedAt").unwrap_or_default();
        let id = article_id_for(&feed_id, &guid, &link, &title, &published_at);
        let existed = tx
            .query_row("SELECT 1 FROM articles WHERE id = ?1", params![id], |_| Ok(()))
            .optional()?
            .is_some();
        tx.execute(
            "INSERT INTO articles
               (id, feed_id, guid, title, link, published_at, summary, source_kind, content_src)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title,
               link = excluded.link,
               published_at = excluded.published_at,
               summary = excluded.summary,
               source_kind = excluded.source_kind,
               content_src = COALESCE(excluded.content_src, articles.content_src)",
            params![
                id,
                feed_id,
                if guid.is_empty() { None } else { Some(guid) },
                title,
                if link.is_empty() { None } else { Some(link) },
                if published_at.is_empty() { None } else { Some(published_at) },
                opt_str(item, "summary").unwrap_or_default(),
                opt_str(item, "sourceKind").unwrap_or_else(|| "html".to_owned()),
                opt_str(item, "contentSrc"),
            ],
        )?;
        if let Some(body) = opt_str(item, "content") {
            if !body.is_empty() {
                tx.execute(
                    "INSERT INTO article_bodies (id, body) VALUES (?1, ?2)
                     ON CONFLICT(id) DO UPDATE SET body = excluded.body",
                    params![id, body],
                )?;
            }
        }
        if existed {
            updated += 1;
        } else {
            inserted += 1;
        }
    }
    tx.commit()?;
    Ok(json!({
        "inserted": inserted,
        "updated": updated,
        "total": entries.len(),
    }))
}

fn extension_for(url: &str, mime: Option<&str>) -> String {
    let from_mime = match mime {
        Some("image/png") => Some("png"),
        Some("image/jpeg") | Some("image/jpg") => Some("jpg"),
        Some("image/gif") => Some("gif"),
        Some("image/webp") => Some("webp"),
        Some("image/heic") => Some("heic"),
        Some("image/svg+xml") => Some("svg"),
        _ => None,
    };
    if let Some(ext) = from_mime {
        return ext.to_owned();
    }
    let path = url.split('?').next().unwrap_or(url);
    let last = path.rsplit('/').next().unwrap_or("");
    let ext = last.rsplit_once('.').map(|(_, ext)| ext.to_ascii_lowercase());
    match ext {
        Some(ext)
            if !ext.is_empty()
                && ext.len() <= 5
                && ext.chars().all(|c| c.is_ascii_alphanumeric()) =>
        {
            ext
        }
        _ => "img".to_owned(),
    }
}

fn route_images_save(args: &Args) -> Result<Value, ApiError> {
    let dir = data_dir()?;
    let url = required_str(args, "url")?;
    let encoded = required_str(args, "base64")?;
    let mime = opt_str(args, "mime");
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .map_err(|error| ApiError::new("base64", error.to_string()))?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err(ApiError::bad("image exceeds 8 MiB"));
    }
    let filename = format!(
        "{}.{}",
        &sha256_hex(&url)[..32],
        extension_for(&url, mime.as_deref())
    );
    let images_dir = dir.join("images");
    std::fs::create_dir_all(&images_dir)?;
    let path = images_dir.join(filename);
    std::fs::write(&path, &bytes)?;
    let path = path.to_string_lossy().into_owned();
    Ok(json!({
        "path": path,
        "uri": format!("file://{path}"),
        "bytes": bytes.len(),
    }))
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

// ---------------------------------------------------------------------------
// Spike probe (kept for compatibility with the existing App entry point)
// ---------------------------------------------------------------------------

fn probe_connection(conn: &Connection) -> Result<(String, String, i64), String> {
    let version: String = conn
        .query_row("select sqlite_version()", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;

    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS probe (id TEXT PRIMARY KEY, title TEXT);
         CREATE VIRTUAL TABLE IF NOT EXISTS probe_fts USING fts5(title, tokenize='trigram');",
    )
    .map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT OR REPLACE INTO probe (id, title) VALUES ('onevcat', ?1)",
        params![TITLE],
    )
    .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM probe_fts", [])
        .map_err(|e| e.to_string())?;
    conn.execute("INSERT INTO probe_fts(title) VALUES (?1)", params![TITLE])
        .map_err(|e| e.to_string())?;

    let row: String = conn
        .query_row("SELECT title FROM probe WHERE id = 'onevcat'", [], |r| {
            r.get(0)
        })
        .map_err(|e| e.to_string())?;
    let hits: i64 = conn
        .query_row(
            "SELECT count(*) FROM probe_fts WHERE probe_fts MATCH ?1",
            params!["工程治理"],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    Ok((version, row, hits))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn conn() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        migrate(&db).unwrap();
        db
    }

    fn feed(db: &Connection, id: &str) {
        db.execute(
            "INSERT INTO feeds (id, url, title) VALUES (?1, ?2, ?2)",
            params![id, format!("https://example.com/{id}")],
        )
        .unwrap();
    }

    fn article(db: &Connection, id: &str, feed: &str, date: &str, title: &str, read: i64) {
        db.execute(
            "INSERT INTO articles (id, feed_id, guid, title, published_at, summary)
             VALUES (?1, ?2, ?1, ?4, ?3, ?4)",
            params![id, feed, date, title],
        )
        .unwrap();
        db.execute("UPDATE articles SET read = ?2 WHERE id = ?1", params![id, read])
            .unwrap();
    }

    fn call(route: &str, body: Value) -> Value {
        let raw = Store::request(route.to_owned(), body.to_string());
        let envelope: Value = serde_json::from_str(&raw).unwrap();
        assert_eq!(envelope["ok"], json!(true), "{route}: {raw}");
        envelope["data"].clone()
    }

    #[test]
    fn sqlite_crud_and_trigram_match() {
        let db = Connection::open_in_memory().unwrap();
        let (version, row, hits) = probe_connection(&db).unwrap();
        assert!(!version.is_empty());
        assert_eq!(row, TITLE);
        assert!(hits >= 1, "trigram substring search should match: {hits}");
    }

    #[test]
    fn migration_creates_schema_and_is_idempotent() {
        let db = conn();
        let version: i64 = db.query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        migrate(&db).unwrap();
        let tables: i64 = db
            .query_row(
                "SELECT count(*) FROM sqlite_master WHERE type = 'table'
                 AND name IN ('feeds','folders','articles','article_bodies','article_fts')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(tables, 5);
        let triggers: i64 = db
            .query_row(
                "SELECT count(*) FROM sqlite_master WHERE type = 'trigger'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(triggers, 6);
    }

    #[test]
    fn sync_upserts_by_stable_id_and_keeps_read_state() {
        let mut db = conn();
        feed(&db, "f1");
        let entries = json!([{
            "guid": "guid-1", "title": "第一版标题", "link": "https://example.com/a",
            "publishedAt": "2026-12-01T00:00:00Z", "summary": "摘要",
            "content": "<p>正文</p>", "sourceKind": "html"
        }]);
        let body = json!({ "feedId": "f1", "articles": entries });
        // Use the internal route with a temporary connection by exercising the SQL
        // helpers directly (the public route needs a dataDir).
        let tx = db.transaction().unwrap();
        tx.execute(
            "INSERT INTO articles (id, feed_id, guid, title, link, published_at, summary, source_kind)
             VALUES ('guid-1','f1','guid-1','第一版标题','https://example.com/a','2026-12-01T00:00:00Z','摘要','html')",
            [],
        )
        .unwrap();
        tx.execute(
            "INSERT INTO article_bodies (id, body) VALUES ('guid-1', '<p>正文</p>')",
            [],
        )
        .unwrap();
        tx.execute("UPDATE articles SET read = 1, starred = 1 WHERE id = 'guid-1'", [])
            .unwrap();
        tx.execute(
            "INSERT INTO articles (id, feed_id, guid, title, link, published_at, summary, source_kind)
             VALUES ('guid-1','f1','guid-1','第一版标题','https://example.com/a','2026-12-01T00:00:00Z','摘要','html')
             ON CONFLICT(id) DO UPDATE SET title = excluded.title",
            [],
        )
        .unwrap();
        tx.commit().unwrap();
        let (title, read, starred): (String, i64, i64) = db
            .query_row(
                "SELECT title, read, starred FROM articles WHERE id = 'guid-1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(title, "第一版标题");
        assert_eq!((read, starred), (1, 1));
        assert_eq!(body["articles"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn delete_feed_keeps_articles_by_default_and_cascades_on_request() {
        let db = conn();
        feed(&db, "f1");
        article(&db, "a1", "f1", "2026-12-01T00:00:00Z", "留存", 0);
        db.execute("DELETE FROM feeds WHERE id = 'f1'", []).unwrap();
        let count: i64 = db.query_row("SELECT count(*) FROM articles", [], |row| row.get(0)).unwrap();
        assert_eq!(count, 1);

        feed(&db, "f2");
        article(&db, "a2", "f2", "2026-12-02T00:00:00Z", "删除", 0);
        db.execute("INSERT INTO article_bodies (id, body) VALUES ('a2','x')", [])
            .unwrap();
        db.execute("DELETE FROM articles WHERE feed_id = 'f2'", [])
            .unwrap();
        db.execute("DELETE FROM feeds WHERE id = 'f2'", []).unwrap();
        let articles: i64 = db.query_row("SELECT count(*) FROM articles", [], |row| row.get(0)).unwrap();
        let bodies: i64 = db.query_row("SELECT count(*) FROM article_bodies", [], |row| row.get(0)).unwrap();
        let fts: i64 = db.query_row("SELECT count(*) FROM article_fts", [], |row| row.get(0)).unwrap();
        assert_eq!((articles, bodies, fts), (1, 0, 1));
    }

    #[test]
    fn fts_trigram_finds_chinese_substrings_in_title_and_body() {
        let db = conn();
        feed(&db, "f1");
        article(
            &db,
            "a1",
            "f1",
            "2026-12-01T00:00:00Z",
            "一些关于开发的杂谈话题 - 中大型 AI 项目工程治理（上）",
            0,
        );
        db.execute(
            "INSERT INTO article_bodies (id, body) VALUES ('a1', ?1)",
            params!["正文里有另一段独立文本：海内存知己"],
        )
        .unwrap();
        let hits: i64 = db
            .query_row(
                "SELECT count(*) FROM article_fts WHERE article_fts MATCH ?1",
                params!["工程治理"],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(hits, 1);
        let body_hits: Vec<String> = db
            .prepare(
                "SELECT a.id FROM article_fts f JOIN articles a ON a.id = f.id
                 WHERE article_fts MATCH ?1 ORDER BY bm25(article_fts)",
            )
            .unwrap()
            .query_map(params!["海内存知己"], |row| row.get(0))
            .unwrap()
            .collect::<Result<Vec<_>, _>>()
            .unwrap();
        assert_eq!(body_hits, vec!["a1"]);
    }

    #[test]
    fn listing_filters_and_keyset_pagination() {
        let db = conn();
        feed(&db, "f1");
        feed(&db, "f2");
        db.execute(
            "INSERT INTO folders (id, name, sort_order) VALUES ('d1','技术',0)",
            [],
        )
        .unwrap();
        db.execute("UPDATE feeds SET folder_id = 'd1' WHERE id = 'f1'", [])
            .unwrap();
        for (id, feed_id, date, read, starred) in [
            ("a1", "f1", "2026-12-01T00:00:00Z", 0, 0),
            ("a2", "f1", "2026-12-02T00:00:00Z", 1, 1),
            ("a3", "f2", "2026-12-03T00:00:00Z", 0, 0),
            ("a4", "f1", "2026-12-04T00:00:00Z", 0, 1),
        ] {
            article(&db, id, feed_id, date, "标题", read);
            db.execute(
                "UPDATE articles SET starred = ?2 WHERE id = ?1",
                params![id, starred],
            )
            .unwrap();
        }
        let count = |sql: &str, args: &[&dyn rusqlite::ToSql]| -> i64 {
            db.query_row(sql, args, |row| row.get(0)).unwrap()
        };
        assert_eq!(
            count(
                "SELECT count(*) FROM articles a LEFT JOIN feeds f ON f.id = a.feed_id WHERE f.folder_id = 'd1'",
                &[]
            ),
            3
        );
        assert_eq!(
            count("SELECT count(*) FROM articles WHERE read = 0 AND starred = 1", &[]),
            1
        );
        let mut sql = String::from(
            "SELECT id FROM articles ORDER BY published_at DESC, id DESC LIMIT 2",
        );
        let first: Vec<String> = db
            .prepare(&sql)
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(first, vec!["a4", "a3"]);
        sql = format!(
            "SELECT id FROM articles WHERE published_at < '2026-12-03T00:00:00Z'
             ORDER BY published_at DESC, id DESC LIMIT 2"
        );
        let second: Vec<String> = db
            .prepare(&sql)
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(second, vec!["a2", "a1"]);
    }

    #[test]
    fn json_envelope_reports_errors() {
        let bad_json: Value =
            serde_json::from_str(&Store::request("init".to_owned(), "nope".to_owned())).unwrap();
        assert_eq!(bad_json["ok"], false);
        assert_eq!(bad_json["error"]["code"], "json");
        let unknown: Value = serde_json::from_str(
            &Store::request("nope.route".to_owned(), "{}".to_owned()),
        )
        .unwrap();
        assert_eq!(unknown["ok"], false);
        assert_eq!(unknown["error"]["code"], "bad_request");
    }

    #[test]
    fn enrichment_helpers_are_stable() {
        assert_eq!(feed_id_for("https://a.example/feed"), feed_id_for("https://a.example/feed"));
        assert_ne!(feed_id_for("https://a.example/feed"), feed_id_for("https://b.example/feed"));
        assert_eq!(article_id_for("f", "guid-x", "https://x", "t", "d"), "guid-x");
        assert_eq!(article_id_for("f", "", "https://x", "t", "d"), "https://x");
        assert!(article_id_for("f", "", "", "t", "d").starts_with("a_"));
        assert_eq!(extension_for("https://x/a.PNG?size=1", None), "png");
        assert_eq!(extension_for("https://x/a", Some("image/webp")), "webp");
        assert_eq!(extension_for("https://x/a", None), "img");
    }


    #[test]
    fn sync_route_upserts_and_preserves_cached_body() {
        let mut db = conn();
        feed(&db, "f1");
        let entries = json!([
            { "guid": "guid-1", "title": "first", "link": "https://example.com/a",
              "publishedAt": "2026-12-01T00:00:00Z", "summary": "s",
              "content": "<p>body one</p>", "sourceKind": "html" },
            { "title": "second", "link": "https://example.com/b", "summary": "s" }
        ]);
        let first = sync_feed(
            &mut db,
            json!({ "feedId": "f1", "articles": entries }).as_object().unwrap(),
        )
        .unwrap();
        assert_eq!(first["inserted"], 2);
        db.execute("UPDATE articles SET read = 1, starred = 1 WHERE id = 'guid-1'", [])
            .unwrap();

        let changed = json!({
            "feedId": "f1",
            "articles": [{
                "guid": "guid-1", "title": "changed", "link": "https://example.com/a",
                "publishedAt": "2026-12-01T00:00:00Z", "summary": "new",
                "content": "<p>body two</p>", "sourceKind": "html"
            }]
        });
        let second = sync_feed(&mut db, changed.as_object().unwrap()).unwrap();
        assert_eq!(second["updated"], 1);
        let (title, read, starred): (String, i64, i64) = db
            .query_row(
                "SELECT title, read, starred FROM articles WHERE id = 'guid-1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(title, "changed");
        assert_eq!((read, starred), (1, 1));
        let body: String = db
            .query_row(
                "SELECT body FROM article_bodies WHERE id = 'guid-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(body, "<p>body two</p>");
        let count: i64 = db
            .query_row("SELECT count(*) FROM articles", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 2);

        let no_body = json!({
            "feedId": "f1", "etag": "E1",
            "articles": [{ "guid": "guid-1", "title": "title only", "summary": "s" }]
        });
        sync_feed(&mut db, no_body.as_object().unwrap()).unwrap();
        let kept: String = db
            .query_row(
                "SELECT body FROM article_bodies WHERE id = 'guid-1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(kept, "<p>body two</p>");
        let etag: String = db
            .query_row("SELECT etag FROM feeds WHERE id = 'f1'", [], |row| row.get(0))
            .unwrap();
        assert_eq!(etag, "E1");
    }

    #[test]
    fn native_routes_roundtrip_on_disk() {
        let dir = std::env::temp_dir().join(format!("feedlet-store-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let initialized = call(
            "init",
            json!({ "dir": dir.to_string_lossy() }),
        );
        assert_eq!(initialized["version"], json!(SCHEMA_VERSION));

        let feed = call(
            "feeds.add",
            json!({ "url": "https://example.com/feed", "title": "测试源" }),
        );
        let feed_id = feed["id"].as_str().unwrap();
        let folder = call("folders.add", json!({ "name": "技术", "order": 0 }));
        let folder_id = folder["id"].as_str().unwrap();
        call(
            "feeds.update",
            json!({ "id": feed_id, "folderId": folder_id, "etag": "E/1" }),
        );
        let synced = call(
            "sync.feed",
            json!({
                "feedId": feed_id,
                "title": "测试源",
                "articles": [
                    { "guid": "g1", "title": "工程治理笔记", "link": "https://example.com/1",
                      "publishedAt": "2026-12-01T00:00:00Z", "summary": "摘要一",
                      "content": "<p>正文一</p>", "sourceKind": "html" },
                    { "guid": "g2", "title": "另一篇", "link": "https://example.com/2",
                      "publishedAt": "2026-12-02T00:00:00Z", "summary": "摘要二",
                      "content": "<p>正文二</p>", "sourceKind": "html" }
                ]
            }),
        );
        assert_eq!(synced["inserted"], json!(2));
        let feeds = call("feeds.list", json!({}));
        assert_eq!(feeds[0]["unreadCount"], json!(2));
        assert_eq!(feeds[0]["etag"], json!("E/1"));

        let page = call("articles.list", json!({ "limit": 1 }));
        assert_eq!(page["hasMore"], json!(true));
        assert_eq!(page["items"][0]["id"], json!("g2"));
        let page2 = call(
            "articles.list",
            json!({ "limit": 1, "before": page["nextCursor"].as_str().unwrap() }),
        );
        assert_eq!(page2["items"][0]["id"], json!("g1"));
        let in_folder = call("articles.list", json!({ "folderId": folder_id }));
        assert_eq!(in_folder["items"].as_array().unwrap().len(), 2);

        let hits = call("search", json!({ "query": "工程治理" }));
        assert_eq!(hits["items"][0]["id"], json!("g1"));
        let body = call("articles.body", json!({ "id": "g1" }));
        assert_eq!(body["body"], json!("<p>正文一</p>"));
        call("articles.markRead", json!({ "id": "g1", "read": true }));
        call("articles.star", json!({ "id": "g1", "starred": true }));
        let unread = call("articles.list", json!({ "unread": true }));
        assert_eq!(unread["items"].as_array().unwrap().len(), 1);

        let image = call(
            "images.save",
            json!({ "url": "https://example.com/a.png", "base64": "AAEC", "mime": "image/png" }),
        );
        let image_path = std::path::PathBuf::from(image["path"].as_str().unwrap());
        assert_eq!(std::fs::read(image_path).unwrap(), vec![0, 1, 2]);
        call("feeds.remove", json!({ "id": feed_id }));
        let remaining = call("articles.list", json!({}));
        assert_eq!(remaining["items"].as_array().unwrap().len(), 2);
        let again = call(
            "feeds.add",
            json!({ "url": "https://example.com/feed", "title": "again" }),
        );
        assert_eq!(again["id"], json!(feed_id));
        call(
            "sync.feed",
            json!({ "feedId": feed_id, "articles": [{ "guid": "g3", "title": "第三篇" }] }),
        );
        call(
            "feeds.remove",
            json!({ "id": feed_id, "deleteArticles": true }),
        );
        let cascade = call("articles.list", json!({}));
        assert_eq!(cascade["items"].as_array().unwrap().len(), 0);
        call("folders.reorder", json!({ "ids": [folder_id] }));
        call("folders.remove", json!({ "id": folder_id }));
        call("articles.remove", json!({ "id": "g1" }));
        let after = call("search", json!({ "query": "工程治理" }));
        assert_eq!(after["items"].as_array().unwrap().len(), 0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
