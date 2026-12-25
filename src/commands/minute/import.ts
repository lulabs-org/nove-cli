import { Flags } from '@oclif/core';
import { readFileSync } from 'node:fs';

import { fetchApi } from '../../utils/api.js';
import { NoveCommand } from '../../utils/nove-command.js';
import { handleCommandError, jsonFlag, outputResult } from '../../utils/output.js';
import {
  MEETING_PLATFORMS,
  validateHttpUrl,
  validateIsoDateTime,
} from '../../utils/validation.js';

const DUPLICATE_STRATEGIES = ['skip', 'replace'] as const;

export default class MinuteImport extends NoveCommand {
  static description = 'Import a third-party (e.g. Feishu Minutes) transcript into an existing meeting';
  static flags = {
    'allow-partial-txt-parse': Flags.boolean({
      aliases: ['allowPartialTxtParse'],
      description: 'Allow TXT import to proceed with parseWarnings instead of failing on malformed lines',
    }),
    'allow-time-mismatch': Flags.boolean({
      aliases: ['allowTimeMismatch'],
      description: 'Allow import when startAt differs from the target meeting time by more than 6 hours',
    }),
    'end-at': Flags.string({
      aliases: ['endAt'],
      description: 'Recording end time in ISO 8601 format with explicit timezone',
    }),
    'external-record-id': Flags.string({
      aliases: ['externalRecordId'],
      description: 'External record identifier (e.g. Feishu minute_token)',
      required: true,
    }),
    json: jsonFlag,
    language: Flags.string({
      description: 'Transcript language (default: zh-CN)',
    }),
    'meeting-id': Flags.string({
      aliases: ['meetingId'],
      description: 'Target existing Nove meeting ID (CUID)',
      required: true,
    }),
    'on-duplicate': Flags.string({
      aliases: ['onDuplicate'],
      default: 'skip',
      description: 'Behavior when the same external record already exists for the meeting',
      options: [...DUPLICATE_STRATEGIES],
    }),
    'segments-file': Flags.string({
      aliases: ['segmentsFile'],
      description: 'Path to a UTF-8 JSON file containing structured transcript segments',
      exclusive: ['txt-file'],
    }),
    'source-platform': Flags.string({
      aliases: ['sourcePlatform'],
      default: 'FEISHU',
      description: 'Transcript source platform',
      options: [...MEETING_PLATFORMS],
    }),
    'source-url': Flags.string({
      aliases: ['sourceUrl'],
      description: 'Source platform URL for audit provenance (query params are stripped server-side)',
    }),
    'start-at': Flags.string({
      aliases: ['startAt'],
      description: 'Recording start time in ISO 8601 format with explicit timezone',
    }),
    'txt-file': Flags.string({
      aliases: ['txtFile'],
      description: 'Path to a UTF-8 exported TXT transcript file (e.g. Feishu Minutes export)',
      exclusive: ['segments-file'],
    }),
  };

  public async run(): Promise<void> {
    const { flags } = await this.parse(MinuteImport);

    try {
      const payload = buildImportPayload(flags);
      const data = await fetchApi(
        '/minutes/import',
        {
          body: JSON.stringify(payload),
          method: 'POST',
        },
        this.config.configDir,
      );

      outputResult(this, data, {
        json: flags.json,
        successMessage: formatImportMessage(data),
      });
    } catch (error: unknown) {
      handleCommandError(this, error, flags.json);
    }
  }
}

interface MinuteImportFlags {
  'allow-partial-txt-parse'?: boolean;
  'allow-time-mismatch'?: boolean;
  'end-at'?: string;
  'external-record-id': string;
  language?: string;
  'meeting-id': string;
  'on-duplicate': string;
  'segments-file'?: string;
  'source-platform': string;
  'source-url'?: string;
  'start-at'?: string;
  'txt-file'?: string;
}

function readSegmentsFile(filePath: string): unknown[] {
  const rawJson = readFileSync(filePath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Segments file must contain valid JSON.');
  }

  const segments = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { segments?: unknown }).segments)
      ? (parsed as { segments: unknown[] }).segments
      : null;
  if (!segments || segments.length === 0) {
    throw new Error('Segments file must contain a non-empty JSON array (or { "segments": [...] }).');
  }

  return segments;
}

function buildImportPayload(flags: MinuteImportFlags): Record<string, unknown> {
  if (!flags['txt-file'] && !flags['segments-file']) {
    throw new Error('Provide either --txt-file or --segments-file.');
  }

  if (flags['source-url']) validateHttpUrl(flags['source-url'], 'Source URL');
  if (flags['start-at']) validateIsoDateTime(flags['start-at'], 'Start time');
  if (flags['end-at']) validateIsoDateTime(flags['end-at'], 'End time');
  if (flags['start-at'] && flags['end-at'] && Date.parse(flags['end-at']) < Date.parse(flags['start-at'])) {
    throw new Error('End time must not be earlier than start time.');
  }

  const payload: Record<string, unknown> = {
    externalRecordId: flags['external-record-id'].trim(),
    meetingId: flags['meeting-id'].trim(),
    onDuplicate: flags['on-duplicate'],
    sourcePlatform: flags['source-platform'],
  };

  if (flags['txt-file']) {
    const rawText = readFileSync(flags['txt-file'], 'utf8');
    if (!rawText.trim()) throw new Error('TXT transcript file is empty.');
    payload.rawText = rawText;
  }

  if (flags['segments-file']) {
    payload.segments = readSegmentsFile(flags['segments-file']);
  }

  if (flags['allow-partial-txt-parse']) payload.allowPartialTxtParse = true;
  if (flags['allow-time-mismatch']) payload.allowTimeMismatch = true;
  if (flags['source-url']) payload.sourceUrl = flags['source-url'];
  if (flags['start-at']) payload.startAt = flags['start-at'];
  if (flags['end-at']) payload.endAt = flags['end-at'];
  if (flags.language) payload.language = flags.language;

  return payload;
}

function formatImportMessage(data: unknown): string {
  if (data && typeof data === 'object') {
    const record = data as { minuteId?: unknown; segmentCount?: unknown; status?: unknown };
    if (typeof record.status === 'string' && typeof record.minuteId === 'string') {
      const count = typeof record.segmentCount === 'number' ? ` (${record.segmentCount} segments)` : '';
      return `Minute import ${record.status}: ${record.minuteId}${count}.`;
    }
  }

  return 'Minute transcript imported successfully.';
}
