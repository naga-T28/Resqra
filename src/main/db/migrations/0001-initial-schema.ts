import type { Migration } from './migration'

/**
 * design.md 4.2節・requirements.md 26章に対応する初期スキーマ。
 * 各テーブルへの実際の書込ロジックは対象外（各利用タスクで実施）で、
 * テーブル構造のみを定義する。
 */
export const initialSchemaMigration: Migration = {
  version: 1,
  description: 'design.md 4.2節の8テーブルを作成する初期スキーマ',
  up(db) {
    db.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        root_path TEXT NOT NULL,
        description TEXT,
        last_opened_at TEXT,
        default_agent_id TEXT,
        protected_paths TEXT NOT NULL DEFAULT '[]',
        excluded_paths TEXT NOT NULL DEFAULT '[]',
        history_enabled INTEGER NOT NULL DEFAULT 1,
        history_storage_path TEXT,
        history_size_limit INTEGER,
        auto_recovery_enabled INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE task_index (
        task_id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT,
        phase TEXT,
        due_date TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE research_sessions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        task_id TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        duration INTEGER,
        related_checkpoint_ids TEXT NOT NULL DEFAULT '[]',
        note_path TEXT
      );

      CREATE TABLE agent_sessions (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        task_id TEXT,
        agent_type TEXT NOT NULL,
        working_directory TEXT NOT NULL,
        context_files TEXT NOT NULL DEFAULT '[]',
        started_at TEXT NOT NULL,
        status TEXT NOT NULL,
        log_path TEXT
      );

      CREATE TABLE checkpoints (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        parent_checkpoint_id TEXT,
        type TEXT NOT NULL,
        title TEXT,
        description TEXT,
        task_id TEXT,
        research_session_id TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        file_count INTEGER NOT NULL DEFAULT 0,
        added_lines INTEGER NOT NULL DEFAULT 0,
        deleted_lines INTEGER NOT NULL DEFAULT 0,
        is_milestone INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (parent_checkpoint_id) REFERENCES checkpoints (id)
      );

      CREATE TABLE checkpoint_files (
        checkpoint_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        change_type TEXT NOT NULL,
        previous_path TEXT,
        file_size INTEGER,
        mime_type TEXT,
        storage_mode TEXT NOT NULL,
        PRIMARY KEY (checkpoint_id, file_path),
        FOREIGN KEY (checkpoint_id) REFERENCES checkpoints (id)
      );

      CREATE TABLE file_objects (
        content_hash TEXT PRIMARY KEY,
        storage_path TEXT NOT NULL,
        size INTEGER NOT NULL,
        compression TEXT,
        created_at TEXT NOT NULL,
        integrity_status TEXT NOT NULL DEFAULT 'unknown'
      );

      CREATE TABLE restore_operations (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        source_checkpoint_id TEXT NOT NULL,
        backup_checkpoint_id TEXT,
        target_paths TEXT NOT NULL DEFAULT '[]',
        started_at TEXT NOT NULL,
        ended_at TEXT,
        status TEXT NOT NULL,
        error_message TEXT
      );

      CREATE INDEX idx_checkpoints_project_id ON checkpoints (project_id);
      CREATE INDEX idx_checkpoint_files_checkpoint_id ON checkpoint_files (checkpoint_id);
      CREATE INDEX idx_research_sessions_project_id ON research_sessions (project_id);
      CREATE INDEX idx_agent_sessions_project_id ON agent_sessions (project_id);
      CREATE INDEX idx_restore_operations_project_id ON restore_operations (project_id);
    `)
  }
}
