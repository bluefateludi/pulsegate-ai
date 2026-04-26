import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyzeContent, expandKeyword } from '../services/ai.js';

const originalEnv = { ...process.env };

afterEach(() => {
  vi.restoreAllMocks();
  process.env = { ...originalEnv };
});

describe('AI router integration', () => {
  it('analyzes content through the internal hotspot endpoint when AI_ROUTER_URL is configured', async () => {
    process.env.AI_ROUTER_URL = 'http://python-backend:8123';
    process.env.AI_ROUTER_INTERNAL_TOKEN = 'test-token';
    delete process.env.OPENROUTER_API_KEY;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          isReal: true,
          relevance: 88,
          relevanceReason: 'direct model launch mention',
          keywordMentioned: true,
          importance: 'high',
          summary: 'Claude release is directly related to the keyword'
        }
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await analyzeContent('Claude Sonnet 4.6 released today', 'Claude Sonnet 4.6', {
      matched: true,
      matchedTerms: ['Claude Sonnet 4.6']
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://python-backend:8123/api/internal/hotspot/analyze',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Internal-Token': 'test-token'
        })
      })
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      content: 'Claude Sonnet 4.6 released today',
      keyword: 'Claude Sonnet 4.6',
      preMatchResult: {
        matched: true,
        matchedTerms: ['Claude Sonnet 4.6']
      }
    });
    expect(result).toEqual({
      isReal: true,
      relevance: 88,
      relevanceReason: 'direct model launch mention',
      keywordMentioned: true,
      importance: 'high',
      summary: 'Claude release is directly related to the keyword'
    });
  });

  it('expands keywords through the internal hotspot endpoint when AI_ROUTER_URL is configured', async () => {
    process.env.AI_ROUTER_URL = 'http://python-backend:8123/api';
    delete process.env.AI_ROUTER_INTERNAL_TOKEN;
    delete process.env.OPENROUTER_API_KEY;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: { keywords: ['Claude Sonnet 4.6', 'Claude Sonnet', 'Anthropic Sonnet'] } })
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await expandKeyword('Claude Sonnet 4.6');

    expect(fetchMock).toHaveBeenCalledWith(
      'http://python-backend:8123/api/internal/hotspot/expand-keyword',
      expect.objectContaining({ method: 'POST' })
    );
    expect(result).toEqual(
      expect.arrayContaining(['Claude Sonnet 4.6', 'Claude Sonnet', 'Anthropic Sonnet', 'Sonnet 4.6'])
    );
  });
});
