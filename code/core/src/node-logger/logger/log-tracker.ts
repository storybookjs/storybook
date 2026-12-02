import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { isMainThread } from 'node:worker_threads';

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
// A dev server logs for hours, so the store keeps only the latest entries. It trims in batches of a
// quarter of the limit, so that dropping entries costs nothing per log call.
const MAX_LOGS = 10_000;
const TRIM_AT = MAX_LOGS * 1.25;
const DEFAULT_LOG_FILE_PATH = join(process.cwd(), DEBUG_LOG_FILE_NAME);

/**
 * Tracks and manages logs for Storybook CLI operations. Provides functionality to collect, store
 * and write logs to a file.
 */
class LogTracker {
  /** Array to store log entries */
  #logs: LogEntry[] = [];
  /** Number of entries dropped since the store was last cleared */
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
    // Only the main thread writes a log file, so a worker thread would keep entries nobody reads.
    if (!isMainThread) {
      return;
    }
    this.#logs.push({
      timestamp: new Date(),
      level,
      message: stripVTControlCharacters(message),
      metadata,
    });
    if (this.#logs.length > TRIM_AT) {
      const excess = this.#logs.length - MAX_LOGS;
      this.#logs.splice(0, excess);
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

    const logContent = this.#logs
      .map((log) => {
        const timestamp =
          log.timestamp.toLocaleTimeString('en-US', { hour12: false }) +
          `.${log.timestamp.getMilliseconds().toString().padStart(3, '0')}`;
        const metadata = log.metadata ? ` ${JSON.stringify(log.metadata)}` : '';
        return `[${timestamp}] [${log.level.toUpperCase()}] ${log.message}${metadata}`;
      })
      .join('\n');
    const dropped = this.#dropped > 0 ? `[${this.#dropped} earlier entries were dropped]\n` : '';

    await fs.writeFile(logFilePath, dropped + logContent, 'utf-8');
    this.clear();

    return logFilePath;
  }
}

export const logTracker = new LogTracker();
