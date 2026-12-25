import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

import type { LogLevel } from './logger.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Metadata = Record<string, any>;
export interface LogEntry {
  timestamp: Date;
  level: LogLevel | 'prompt';
  message: string;
  metadata?: Metadata;
}

const DEBUG_LOG_FILE_NAME = 'debug-storybook.log';
// A dev server logs for hours, so the store keeps the first entries (versions, config, addons) and
// the latest ones, and drops those in between. It trims once the latest part has grown by a quarter,
// which keeps the cost per log call constant, so the store holds at most TRIM_AT entries.
const KEEP_FIRST = 1_000;
const KEEP_LATEST = 10_000;
const TRIM_AT = KEEP_FIRST + KEEP_LATEST * 1.25;
const DEFAULT_LOG_FILE_PATH = join(process.cwd(), DEBUG_LOG_FILE_NAME);

/**
 * Tracks and manages logs for Storybook CLI operations. Provides functionality to collect, store
 * and write logs to a file.
 */
class LogTracker {
  /** Array to store log entries */
  #logs: LogEntry[] = [];
  #dropped = 0;
  /**
   * Flag indicating if logs should be written to file it is enabled either by users providing the
   * `--logfile` flag to a CLI command or when we explicitly enable it by calling
   * `logTracker.enableLogWriting()` e.g. in automigrate or doctor command when there are issues
   */
  #shouldWriteLogsToFile = false;

  /** Enables writing logs to file. */
  enableLogWriting(): void {
    this.#shouldWriteLogsToFile = true;
  }

  /** Returns whether logs should be written to file. */
  get shouldWriteLogsToFile(): boolean {
    return this.#shouldWriteLogsToFile;
  }

  /** Returns a copy of all stored logs. */
  get logs(): LogEntry[] {
    return [...this.#logs];
  }

  /**
   * Adds a new log entry.
   *
   * @param level - The log level
   * @param message - The log message
   * @param metadata - Optional metadata to attach to the log, can be any JSON serializable value
   */
  addLog(level: LogEntry['level'], message: string, metadata?: Metadata) {
    this.#logs.push({
      timestamp: new Date(),
      level,
      message: stripVTControlCharacters(message),
      metadata,
    });
    if (this.#logs.length > TRIM_AT) {
      const excess = this.#logs.length - KEEP_FIRST - KEEP_LATEST;
      this.#logs.splice(KEEP_FIRST, excess);
      this.#dropped += excess;
    }
  }

  /** Clears all stored logs. */
  clear(): void {
    this.#logs = [];
    this.#dropped = 0;
  }

  /**
   * Writes all stored logs to a file and clears the log store.
   *
   * @param filePath - Optional custom file path to write logs to
   * @returns The path where logs were written, by default is debug-storybook.log in current working
   *   directory
   */
  async writeToFile(filePath: string | boolean | undefined): Promise<string> {
    const logFilePath = typeof filePath === 'string' ? filePath : DEFAULT_LOG_FILE_PATH;

    const lines = this.#logs.map((log) => {
      const timestamp =
        log.timestamp.toLocaleTimeString('en-US', { hour12: false }) +
        `.${log.timestamp.getMilliseconds().toString().padStart(3, '0')}`;
      const metadata = log.metadata ? ` ${JSON.stringify(log.metadata)}` : '';
      return `[${timestamp}] [${log.level.toUpperCase()}] ${log.message}${metadata}`;
    });
    if (this.#dropped > 0) {
      lines.splice(KEEP_FIRST, 0, `[${this.#dropped} entries were dropped here]`);
    }

    await fs.writeFile(logFilePath, lines.join('\n'), 'utf-8');
    this.clear();

    return logFilePath;
  }
}

export const logTracker = new LogTracker();
