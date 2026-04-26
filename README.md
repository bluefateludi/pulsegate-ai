# PulseGate AI

PulseGate AI 是一个面向 AI 产品、模型发布和技术趋势的智能洞察平台。系统将多源热点采集、AI 相关性分析、多模型统一接入、路由策略、调用统计和容器化部署整合到一个可演示的完整项目中，适合作为 AI 应用工程化和后端平台能力的综合实践。

## 项目定位

传统信息聚合系统只能做关键词检索和消息汇总，难以判断内容是否真的与关注主题相关；而直接在业务代码里调用大模型，又会带来模型供应商耦合、鉴权分散、成本不可控和日志不可追踪等问题。

PulseGate AI 将业务侧的热点发现能力和平台侧的 AI 网关能力拆开：

- 业务层负责关键词、数据源、热点列表、通知和实时展示。
- AI 网关层负责模型统一调用、供应商适配、路由策略、限流、额度、计费和调用日志。
- 统一前端提供热点洞察和模型路由概览，方便展示完整链路。

## 核心功能

- 多源热点采集：支持 Twitter、Bing、Google、DuckDuckGo、Hacker News、搜狗、Bilibili、微博等数据源。
- 关键词监控：支持关键词新增、启停、删除和实时订阅。
- AI 内容分析：基于关键词预匹配和大模型判断内容真实性、相关性、重要程度和摘要。
- 多模型网关：提供统一 Chat Completions 接口，屏蔽不同模型供应商差异。
- 智能路由策略：支持固定模型、自动路由、成本优先、延迟优先、轮询和 fallback。
- 平台治理能力：包含 API Key、用户额度、余额、调用日志、Token 统计、黑名单和限流模块。
- 实时通知：新热点通过 WebSocket 推送到前端，并支持邮件通知。
- 一键部署：通过 Docker Compose 启动前端、Node 服务、Python 服务、MySQL、Redis 和 Nginx。

## 系统架构

```mermaid
flowchart LR
  Browser["Web Console"] --> Nginx["Nginx Gateway"]
  Nginx --> Frontend["React Frontend"]
  Nginx --> NodeAPI["Insight Service<br/>Node.js + Express"]
  Nginx --> RouterAPI["AI Gateway<br/>Python + FastAPI"]

  NodeAPI --> SQLite["SQLite<br/>keywords / signals / notifications"]
  NodeAPI --> Sources["External Sources<br/>social / search / tech feeds"]
  NodeAPI --> RouterAPI

  RouterAPI --> MySQL["MySQL<br/>users / models / billing / logs"]
  RouterAPI --> Redis["Redis<br/>session / cache / rate limit"]
  RouterAPI --> Providers["Model Providers<br/>Qwen / DeepSeek / Zhipu / OpenAI-compatible"]
```

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, Socket.IO Client |
| 洞察服务 | Node.js, Express, Prisma, SQLite, Socket.IO, Vitest |
| AI 网关 | Python, FastAPI, SQLAlchemy, MySQL, Redis, Pydantic |
| 模型接入 | OpenAI-compatible API, LangChain, 多 Provider Adapter |
| 部署 | Docker, Docker Compose, Nginx |

## 目录结构

```text
pulsegate-ai/
├── frontend/        # React 控制台
├── node-backend/    # 热点洞察与通知服务
├── python-backend/  # 多模型 AI 网关服务
├── sql/             # MySQL 初始化脚本
├── docker-compose.yml
├── nginx.conf
└── .env.example
```

## 关键链路

1. 用户在前端添加监控关键词。
2. Node 服务按任务调度抓取多平台内容。
3. 系统先做关键词预匹配，过滤明显无关内容。
4. Node 服务调用 Python AI 网关的内部热点分析接口。
5. AI 网关根据策略选择模型和 Provider，完成分析并记录调用。
6. 分析结果写入热点库，通过 WebSocket 推送到前端。
7. 前端展示热点、相关性理由、摘要、来源和热度指标。

## AI 网关体现

PulseGate AI 的 AI 网关不是简单 HTTP 转发，而是提供了一层平台化能力：

- 统一请求格式：业务侧只按 OpenAI 风格消息格式调用。
- Provider 适配：不同供应商的 base URL、API Key、模型参数由网关管理。
- 路由策略：根据模型、成本、延迟、可用性选择调用目标。
- fallback：主模型失败后自动切换备用模型。
- 治理能力：统一处理 API Key、用户额度、余额、限流、黑名单和日志。
- 可观测性：记录模型、Token、成本、耗时、状态和来源。

## 本地启动

复制环境变量模板：

```bash
cp .env.example .env
```

至少配置：

```env
INTERNAL_API_TOKEN=change-me
AI_API_KEY=your-provider-api-key
ENCRYPTION_SECRET_KEY=replace-with-a-strong-random-secret
```

启动完整服务：

```bash
docker compose up --build
```

访问地址：

- Web 控制台：http://localhost
- 洞察服务健康检查：http://localhost/api/health
- AI 网关健康检查：http://localhost/api/health/

## 开发验证

Node 服务：

```bash
cd node-backend
npm install
npm test
npm run build
```

前端：

```bash
cd frontend
npm install
npm run build
```

Python 服务：

```bash
cd python-backend
python -m compileall app
```

## 项目亮点

- 将趋势洞察和 AI 网关拆成两个边界清晰的服务，通过内部 API 协作。
- 用 AI 网关统一承接大模型调用，降低业务代码对具体模型供应商的耦合。
- 设计了关键词预匹配 + LLM 判断的双层过滤，提高热点相关性判断的可解释性。
- 支持 WebSocket 实时推送和邮件通知，形成从采集到提醒的闭环。
- 使用 Docker Compose 统一编排多服务，方便本地演示和部署迁移。

## 简历描述参考

PulseGate AI：智能热点洞察与多模型网关平台。项目基于 React、Node.js、FastAPI、MySQL、Redis 和 Docker 构建，实现多源热点采集、关键词监控、AI 相关性分析、模型统一接入、路由策略、调用日志和实时通知。本人负责系统架构设计、前后端集成、AI 网关调用链路、容器化部署和核心验证流程。

## 后续规划

- 完善 AI 网关管理页：模型配置、Provider 健康状态、路由策略可视化。
- 接入统一登录态，让热点控制台和 AI 网关后台共用用户体系。
- 增加调用趋势图、成本统计图和模型健康评分。
- 增加端到端演示数据和截图，提升项目展示效果。
