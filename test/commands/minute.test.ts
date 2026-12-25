import { expect } from 'chai';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { loginWithApiKey } from '../helpers/authentication.js';
import { createTestHome, removeTestHome, runCli } from '../helpers/cli.js';
import { expectRequest, runSuccessCase, type SuccessCase } from '../helpers/command-matrix.js';

describe('minute request matrix', () => {
  let testHome: string;

  beforeEach(async () => {
    testHome = createTestHome('nove-cli-minute-matrix-');
    await loginWithApiKey(testHome);
  });

  afterEach(() => {
    removeTestHome(testHome);
  });

  it('sends the documented method, path, query, aliases, and payload', async () => {
    const cases: SuccessCase[] = [
  {
    args: ['minute', 'get', 'minute-1'],
    assertRequest: expectRequest('GET', '/minutes/minute-1'),
    name: 'minute get',
  },
  {
    args: ['minute', 'list', '--meetingId', 'meeting-1', '--source', 'PLATFORM_AUTO', '--page', '2', '--limit', '100'],
    assertRequest(request) {
      expectRequest('GET', '/minutes')(request);
      expect(Object.fromEntries(request.url.searchParams)).to.deep.equal({
        limit: '100',
        meetingId: 'meeting-1',
        page: '2',
        source: 'PLATFORM_AUTO',
      });
    },
    name: 'minute list',
    response: { data: [], page: 2, total: 0, totalPages: 0 },
  },
  {
    args: ['minute', 'transcript', 'minute-1'],
    assertRequest: expectRequest('GET', '/minutes/minute-1/transcript'),
    name: 'minute transcript',
  },
  {
    args: ['minute', 'transcript', 'minute-1', '--includeLocalUser'],
    assertRequest(request) {
      expectRequest('GET', '/minutes/minute-1/transcript')(request);
      expect(Object.fromEntries(request.url.searchParams)).to.deep.equal({
        includeLocalUser: 'true',
      });
    },
    name: 'minute transcript with local user',
  },
  {
    args: [
      'minute', 'user-transcripts', 'platform-user-1',
      '--startDate', '2026-08-01T00:00:00+08:00',
      '--endDate', '2026-09-01T00:00:00+08:00',
    ],
    assertRequest(request) {
      expectRequest('GET', '/platform-users/platform-user-1/minutes/transcripts')(request);
      expect(Object.fromEntries(request.url.searchParams)).to.deep.equal({
        endDate: '2026-09-01T00:00:00+08:00',
        startDate: '2026-08-01T00:00:00+08:00',
      });
    },
    name: 'platform user minute transcripts',
  },
  {
    args: ['minute', 'transcript-context', 'minute-1', 'platform-user-1', '--depth', '3'],
    assertRequest(request) {
      expectRequest(
        'GET',
        '/platform-users/platform-user-1/minutes/minute-1/transcript-context',
      )(request);
      expect(Object.fromEntries(request.url.searchParams)).to.deep.equal({ depth: '3' });
    },
    name: 'platform user transcript context',
  },
  {
    args: ['minute', 'delete', 'minute-1', '--yes'],
    assertRequest: expectRequest('DELETE', '/minutes/minute-1'),
    name: 'minute delete',
    status: 204,
  },
  {
    args: [
      'minute', 'speaker-summary', 'create', 'minute-1', '--platformUserId', 'platform-user-1',
      '--partSummary', 'Summary', '--keywords', 'alpha', '--keywords', 'beta',
      '--generatedBy', 'HYBRID', '--aiModel', 'matrix-model',
    ],
    assertRequest: expectRequest('POST', '/minutes/minute-1/speaker-summaries', {
      aiModel: 'matrix-model',
      generatedBy: 'HYBRID',
      keywords: ['alpha', 'beta'],
      partSummary: 'Summary',
      platformUserId: 'platform-user-1',
    }),
    name: 'speaker summary create',
  },
  {
    args: ['minute', 'speaker-summary', 'get', 'minute-1', 'summary-1'],
    assertRequest: expectRequest('GET', '/minutes/minute-1/speaker-summaries/summary-1'),
    name: 'speaker summary get',
  },
  {
    args: ['minute', 'speaker-summary', 'list', 'minute-1', '--page', '2', '--limit', '100'],
    assertRequest(request) {
      expectRequest('GET', '/minutes/minute-1/speaker-summaries')(request);
      expect(Object.fromEntries(request.url.searchParams)).to.deep.equal({ limit: '100', page: '2' });
    },
    name: 'speaker summary list',
    response: { data: [], page: 2, total: 0, totalPages: 0 },
  },
  {
    args: [
      'minute', 'speaker-summary', 'update', 'minute-1', 'summary-1',
      '--partSummary', 'Updated', '--keywords', 'gamma',
    ],
    assertRequest: expectRequest('PUT', '/minutes/minute-1/speaker-summaries/summary-1', {
      keywords: ['gamma'],
      partSummary: 'Updated',
    }),
    name: 'speaker summary update',
  },
  {
    args: ['minute', 'speaker-summary', 'delete', 'minute-1', 'summary-1', '--yes'],
    assertRequest: expectRequest('DELETE', '/minutes/minute-1/speaker-summaries/summary-1'),
    name: 'speaker summary delete',
    status: 204,
  },
    ];

    await Promise.all(cases.map((testCase) => runSuccessCase(testHome, testCase)));
  });

  it('imports a Feishu TXT transcript file and a structured segments JSON file', async () => {
    const txtPath = path.join(testHome, 'feishu-export.txt');
    const txtContent = '2026年12月11日 下午 8:52|14秒\n\n文字记录:\n说话人 1 00:01 \n你好，这里是测试。';
    writeFileSync(txtPath, txtContent, 'utf8');

    const segmentsPath = path.join(testHome, 'segments.json');
    const segments = [
      { endTimeMs: 4000, speakerName: '张三', startTimeMs: 1000, text: '讨论导入接口。' },
    ];
    writeFileSync(segmentsPath, JSON.stringify(segments), 'utf8');

    await runSuccessCase(testHome, {
      args: [
        'minute', 'import',
        '--meeting-id', 'c123456789012345678901234',
        '--external-record-id', 'obcn123456',
        '--txt-file', txtPath,
      ],
      assertRequest: expectRequest('POST', '/minutes/import', {
        externalRecordId: 'obcn123456',
        meetingId: 'c123456789012345678901234',
        onDuplicate: 'skip',
        rawText: txtContent,
        sourcePlatform: 'FEISHU',
      }),
      name: 'minute import from txt file',
      response: {
        externalRecordId: 'obcn123456',
        meetingId: 'c123456789012345678901234',
        minuteId: 'minute-1',
        parseWarnings: [],
        segmentCount: 1,
        sourcePlatform: 'FEISHU',
        status: 'created',
        transcriptId: 'transcript-1',
      },
    });

    await runSuccessCase(testHome, {
      args: [
        'minute', 'import',
        '--meetingId', 'c123456789012345678901234',
        '--externalRecordId', 'obcn123456',
        '--segmentsFile', segmentsPath,
        '--startAt', '2026-12-11T12:52:00Z',
        '--onDuplicate', 'replace',
      ],
      assertRequest: expectRequest('POST', '/minutes/import', {
        externalRecordId: 'obcn123456',
        meetingId: 'c123456789012345678901234',
        onDuplicate: 'replace',
        segments,
        sourcePlatform: 'FEISHU',
        startAt: '2026-12-11T12:52:00Z',
      }),
      name: 'minute import from segments file',
      response: {
        externalRecordId: 'obcn123456',
        meetingId: 'c123456789012345678901234',
        minuteId: 'minute-1',
        parseWarnings: [],
        segmentCount: 1,
        sourcePlatform: 'FEISHU',
        status: 'replaced',
        transcriptId: 'transcript-1',
      },
    });
  });

  it('rejects minute import when neither --txt-file nor --segments-file is given', async () => {
    const result = await runCli(
      [
        'minute', 'import',
        '--meeting-id', 'c123456789012345678901234',
        '--external-record-id', 'obcn123456',
        '--json',
      ],
      { HOME: testHome },
    );
    expect(result.code).to.not.equal(0);
    expect(result.stderr).to.include('--txt-file');
  });
});
