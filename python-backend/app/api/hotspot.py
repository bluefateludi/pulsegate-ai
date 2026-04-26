"""Internal hotspot AI endpoints."""

from __future__ import annotations

import json
import re

from fastapi import APIRouter, Depends, Header, Request
from pydantic import Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.result_utils import success
from app.core.config import Settings, get_settings
from app.core.constants import ErrorCode, ROUTING_STRATEGY_AUTO
from app.db.session import get_db_session
from app.exceptions.business_exception import BusinessException
from app.schemas.chat import ChatMessage, ChatRequest
from app.schemas.common import BaseResponse, CamelBaseModel
from app.services.chat_service import ChatService
from app.utils.request import get_client_ip

router = APIRouter(prefix="/internal/hotspot", tags=["internal-hotspot"])


class PreMatchResult(CamelBaseModel):
    matched: bool = False
    matched_terms: list[str] = Field(default_factory=list, alias="matchedTerms")


class HotspotAnalyzeRequest(CamelBaseModel):
    content: str
    keyword: str
    pre_match_result: PreMatchResult | None = Field(default=None, alias="preMatchResult")
    model: str | None = None


class HotspotAnalyzeResponse(CamelBaseModel):
    is_real: bool = Field(alias="isReal")
    relevance: int
    relevance_reason: str = Field(alias="relevanceReason")
    keyword_mentioned: bool = Field(alias="keywordMentioned")
    importance: str
    summary: str


class KeywordExpandRequest(CamelBaseModel):
    keyword: str
    core_terms: list[str] = Field(default_factory=list, alias="coreTerms")
    model: str | None = None


class KeywordExpandResponse(CamelBaseModel):
    keywords: list[str]


def verify_internal_token(
    x_internal_token: str | None = Header(default=None, alias="X-Internal-Token"),
    settings: Settings = Depends(get_settings),
) -> None:
    if settings.internal_api_token and x_internal_token != settings.internal_api_token:
        raise BusinessException(ErrorCode.NO_AUTH_ERROR, "内部调用密钥错误")


def build_analysis_prompt(keyword: str, pre_match: PreMatchResult) -> str:
    if pre_match.matched:
        match_hint = f"\n注意：文本预匹配发现内容中包含以下关键词变体：{'、'.join(pre_match.matched_terms)}"
    else:
        match_hint = f'\n注意：文本预匹配发现内容中未直接提及关键词"{keyword}"的任何变体，请特别严格审核相关性。'

    return f"""你是一个热点内容精准匹配专家。你的任务是判断一段内容是否与指定的监控关键词【{keyword}】直接相关。

{match_hint}

分析要点：
1. 判断是否为真实有价值的信息（排除标题党、假新闻、营销软文）
2. 判断内容是否【直接】涉及关键词"{keyword}"。
3. 判断内容中是否直接提及了"{keyword}"或其等价表述。
4. 评估热点的重要程度。
5. 用一句话说明此内容与"{keyword}"的关系。
6. 用一句话解释你的相关性打分理由。

请以 JSON 格式输出：
{{
  "isReal": true,
  "relevance": 0,
  "relevanceReason": "相关性打分理由...",
  "keywordMentioned": true,
  "importance": "low",
  "summary": "此内容与关键词的关联..."
}}

只输出 JSON，不要有其他内容。"""


def build_expansion_prompt(keyword: str, core_terms: list[str]) -> str:
    core_hint = f"已提取的基础核心词：{', '.join(core_terms)}" if core_terms else "暂无基础核心词。"
    return f"""你是一个搜索查询扩展专家。给定一个监控关键词，生成该关键词的变体和相关检索词，用于文本匹配。

关键词：{keyword}
{core_hint}

规则：
1. 包含原始关键词的各种写法。
2. 包含关键词的核心组成词。
3. 包含常见别称、缩写、中英文对照。
4. 不要加入过度泛化词。
5. 总数控制在 5-15 个。

输出 JSON 数组，只输出 JSON，不要有其他内容。"""


def extract_json_object(text: str) -> dict[str, object]:
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        raise BusinessException(ErrorCode.OPERATION_ERROR, "AI 响应中未找到 JSON 对象")
    try:
        parsed = json.loads(match.group(0))
    except json.JSONDecodeError as exc:
        raise BusinessException(ErrorCode.OPERATION_ERROR, f"AI JSON 解析失败: {exc}") from exc
    if not isinstance(parsed, dict):
        raise BusinessException(ErrorCode.OPERATION_ERROR, "AI 响应不是 JSON 对象")
    return parsed


def extract_json_array(text: str) -> list[object]:
    match = re.search(r"\[[\s\S]*\]", text)
    if not match:
        raise BusinessException(ErrorCode.OPERATION_ERROR, "AI 响应中未找到 JSON 数组")
    try:
        parsed = json.loads(match.group(0))
    except json.JSONDecodeError as exc:
        raise BusinessException(ErrorCode.OPERATION_ERROR, f"AI JSON 解析失败: {exc}") from exc
    if not isinstance(parsed, list):
        raise BusinessException(ErrorCode.OPERATION_ERROR, "AI 响应不是 JSON 数组")
    return parsed


async def call_router_chat(
    db: AsyncSession,
    request: Request,
    prompt: str,
    user_content: str,
    model: str | None,
) -> str:
    chat_request = ChatRequest(
        model=model,
        routing_strategy=ROUTING_STRATEGY_AUTO if not model else None,
        stream=False,
        temperature=0.2,
        max_tokens=600,
        messages=[
            ChatMessage(role="system", content=prompt),
            ChatMessage(role="user", content=user_content),
        ],
    )
    response = await ChatService(db).chat(
        chat_request,
        user_id=0,
        api_key_id=None,
        client_ip=get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    if not response.choices:
        raise BusinessException(ErrorCode.OPERATION_ERROR, "AI 响应为空")
    return response.choices[0].message.content


@router.post("/analyze", response_model=BaseResponse[HotspotAnalyzeResponse], dependencies=[Depends(verify_internal_token)])
async def analyze_hotspot(
    payload: HotspotAnalyzeRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
):
    if not payload.content.strip() or not payload.keyword.strip():
        raise BusinessException(ErrorCode.PARAMS_ERROR, "content 和 keyword 不能为空")
    pre_match = payload.pre_match_result or PreMatchResult()
    content = await call_router_chat(
        db,
        request,
        build_analysis_prompt(payload.keyword, pre_match),
        payload.content[:2000],
        payload.model,
    )
    parsed = extract_json_object(content)
    importance = str(parsed.get("importance") or "low")
    if importance not in {"low", "medium", "high", "urgent"}:
        importance = "low"
    return success(
        HotspotAnalyzeResponse(
            isReal=bool(parsed.get("isReal")),
            relevance=max(0, min(100, int(parsed.get("relevance") or 0))),
            relevanceReason=str(parsed.get("relevanceReason") or "")[:200],
            keywordMentioned=bool(parsed.get("keywordMentioned")),
            importance=importance,
            summary=str(parsed.get("summary") or "")[:150],
        )
    )


@router.post(
    "/expand-keyword",
    response_model=BaseResponse[KeywordExpandResponse],
    dependencies=[Depends(verify_internal_token)],
)
async def expand_keyword(
    payload: KeywordExpandRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
):
    if not payload.keyword.strip():
        raise BusinessException(ErrorCode.PARAMS_ERROR, "keyword 不能为空")
    content = await call_router_chat(
        db,
        request,
        build_expansion_prompt(payload.keyword, payload.core_terms),
        payload.keyword,
        payload.model,
    )
    parsed = extract_json_array(content)
    keywords = [
        item.strip()
        for item in parsed
        if isinstance(item, str) and item.strip()
    ]
    deduped = list(dict.fromkeys([payload.keyword, *keywords, *payload.core_terms]))
    return success(KeywordExpandResponse(keywords=deduped[:20]))
