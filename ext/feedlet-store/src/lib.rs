//! Spike: prove that a Rust nshm can open SQLite in the app data directory on
//! Android, do CRUD, and use FTS5's trigram tokenizer for Chinese substrings.

use nsh_core::prelude::*;
use rusqlite::{Connection, params};

const TITLE: &str = "一些关于开发的杂谈话题 - 中大型 AI 项目工程治理（上）";

#[native_module("feedlet-store")]
fn native(registry: &mut Registry) {
    registry.module::<Store>();
}

/// A tiny store probe, callable from TSX.
#[module]
pub struct Store;

#[module]
impl Store {
    /// Opens a SQLite file under `dir` and returns a summary. TSX passes
    /// `process.dataDir` in: Rust's ambient `data_dir()` needs a reactive
    /// runtime that a native module call does not have in nsh 0.8.1.
    pub fn probe(dir: String) -> Result<String, String> {
        let dir = std::path::PathBuf::from(dir);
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
}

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

    #[test]
    fn sqlite_crud_and_trigram_match() {
        let conn = Connection::open_in_memory().unwrap();
        let (version, row, hits) = probe_connection(&conn).unwrap();
        assert!(!version.is_empty());
        assert_eq!(row, TITLE);
        assert!(hits >= 1, "trigram substring search should match: {hits}");
    }
}
