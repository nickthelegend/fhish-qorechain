// MIT · Copyright (c) 2026 Nivesh Gajengi
import { DatabaseSync } from "node:sqlite";

// Store the exact signed bytes before broadcast. A lost response, restart or
// simultaneous activation can only submit the original nonce and recipients.
export function openJournal(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS native_tx (id TEXT PRIMARY KEY, intent TEXT NOT NULL, raw BLOB NOT NULL)`);
  return db;
}

export function journalEntry(db, id, intent) {
  const expected = JSON.stringify(intent);
  function read() {
    const row = db.prepare("SELECT intent, raw FROM native_tx WHERE id=?").get(id);
    if (row && row.intent !== expected) throw Error("Existing Diana reservation has a different intent");
    return row?.raw;
  }
  return {
    read,
    save(bytes) {
      db.prepare("INSERT OR IGNORE INTO native_tx VALUES(?,?,?)").run(id, expected, bytes);
      return read();
    },
  };
}
