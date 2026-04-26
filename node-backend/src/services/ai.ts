import type { AIAnalysis } from '../types.js';

// ========== AI Router integration ==========

type RouterResponse<T> = {
  code?: number;
  data?: T;
  message?: string;
} | T;

function getRouterApiBase(): string | null {
  const raw = process.env.AI_ROUTER_URL?.trim();
  if (!raw) return null;
  const base = raw.replace(/\/+$/, '');
  return base.endsWith('/api') ? base : `${base}/api`;
}

async function callAiRouter<T>(path: string, body: unknown): Promise<T> {
  const apiBase = getRouterApiBase();
  if (!apiBase) {
    throw new Error('AI_ROUTER_URL is not configured');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (process.env.AI_ROUTER_INTERNAL_TOKEN) {
    headers['X-Internal-Token'] = process.env.AI_ROUTER_INTERNAL_TOKEN;
  }

  const response = await fetch(`${apiBase}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`AI Router request failed (${response.status}): ${errorText}`);
  }

  const payload = (await response.json()) as RouterResponse<T>;
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function normalizeAnalysis(data: Partial<AIAnalysis>): AIAnalysis {
  return {
    isReal: Boolean(data.isReal),
    relevance: Math.min(100, Math.max(0, Number(data.relevance) || 0)),
    relevanceReason: String(data.relevanceReason || '').slice(0, 200),
    keywordMentioned: Boolean(data.keywordMentioned),
    importance: ['low', 'medium', 'high', 'urgent'].includes(String(data.importance))
      ? data.importance as AIAnalysis['importance']
      : 'low',
    summary: String(data.summary || '').slice(0, 150)
  };
}

// ========== Query Expansion（查询扩展） ==========

/**
 * 使用 AI Router 将关键词扩展为多个变体，用于文本预过滤。
 * 返回扩展后的关键词列表（含原始关键词）。结果会被缓存，同一关键词不会重复调用 AI。
 */
const expansionCache = new Map<string, string[]>();

export async function expandKeyword(keyword: string): Promise<string[]> {
  if (expansionCache.has(keyword)) {
    return expansionCache.get(keyword)!;
  }

  const coreTerms = extractCoreTerms(keyword);

  if (getRouterApiBase()) {
    try {
      const result = await callAiRouter<{ keywords: string[] }>('/internal/hotspot/expand-keyword', {
        keyword,
        coreTerms
      });
      const expanded = [
        ...new Set([keyword, ...(result.keywords || []), ...coreTerms].map(s => s.trim()).filter(Boolean))
      ];
      expansionCache.set(keyword, expanded);
      console.log(`  🔍 Query expansion for "${keyword}": ${expanded.length} variants`);
      return expanded;
    } catch (error) {
      console.error('AI Router query expansion failed:', error);
    }
  }

  const fallback = [keyword, ...coreTerms];
  expansionCache.set(keyword, fallback);
  return fallback;
}

/**
 * 从关键词中提取核心词（纯文本方式，不依赖 AI）
 */
function extractCoreTerms(keyword: string): string[] {
  const terms: string[] = [];
  const parts = keyword.split(/[\s\-_\/\\·]+/).filter(p => p.length >= 2);
  if (parts.length > 1) {
    terms.push(...parts);
    for (let i = 0; i < parts.length - 1; i++) {
      terms.push(parts[i] + ' ' + parts[i + 1]);
    }
  }
  return [...new Set(terms)].filter(t => t.toLowerCase() !== keyword.toLowerCase());
}

// ========== 关键词预匹配 ==========

/**
 * 检查文本中是否包含任一扩展关键词（不区分大小写）。
 * 返回是否匹配以及匹配到的词。
 */
export function preMatchKeyword(text: string, expandedKeywords: string[]): { matched: boolean; matchedTerms: string[] } {
  const lowerText = text.toLowerCase();
  const matchedTerms: string[] = [];
  for (const kw of expandedKeywords) {
    if (lowerText.includes(kw.toLowerCase())) {
      matchedTerms.push(kw);
    }
  }
  return { matched: matchedTerms.length > 0, matchedTerms };
}

// ========== AI 内容分析（关键词感知） ==========

export async function analyzeContent(
  content: string,
  keyword: string,
  preMatchResult?: { matched: boolean; matchedTerms: string[] }
): Promise<AIAnalysis> {
  const matchResult = preMatchResult ?? { matched: false, matchedTerms: [] };

  if (getRouterApiBase()) {
    try {
      const result = await callAiRouter<AIAnalysis>('/internal/hotspot/analyze', {
        content: content.slice(0, 2000),
        keyword,
        preMatchResult: matchResult
      });
      return normalizeAnalysis(result);
    } catch (error) {
      console.error('AI Router analysis failed:', error);
    }
  }

  return {
    isReal: true,
    relevance: matchResult.matched ? 50 : 20,
    relevanceReason: 'AI Router 不可用，使用默认分数',
    keywordMentioned: matchResult.matched,
    importance: 'low',
    summary: content.slice(0, 50) + '...'
  };
}

export async function batchAnalyze(contents: string[], keyword: string, expandedKeywords?: string[]): Promise<AIAnalysis[]> {
  const batchSize = 3;
  const results: AIAnalysis[] = [];

  for (let i = 0; i < contents.length; i += batchSize) {
    const batch = contents.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(content => {
        const preMatch = expandedKeywords
          ? preMatchKeyword(content, expandedKeywords)
          : undefined;
        return analyzeContent(content, keyword, preMatch);
      })
    );
    results.push(...batchResults);
  }

  return results;
}
