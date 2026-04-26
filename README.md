# AI Hot Monitor + AI Router

这是 `yupi-hot-monitor` 与 `yu-ai-router` 的合并版本，提供统一的热点监控前端、热点监控 Node 后端、AI Router Python 后端和 Docker Compose 编排。

## 目录结构

```text
merged-project/
├── frontend/        # React 热点监控前端，已新增 AI Router 概览入口
├── node-backend/    # Express + Prisma + SQLite 热点监控后端
├── python-backend/  # FastAPI + MySQL + Redis AI Router 后端
├── sql/             # AI Router MySQL 初始化脚本
├── docker-compose.yml
├── nginx.conf
└── .env.example
```

## 已完成的合并点

1. `frontend/` 基于 hot-monitor 前端，新增 `AI 路由`页，可读取 Python 后端健康状态、活跃模型和统计摘要。
2. `node-backend/` 的 AI 分析链路改为优先调用 Python AI Router：
   - `POST /api/internal/hotspot/analyze`
   - `POST /api/internal/hotspot/expand-keyword`
3. `python-backend/` 新增内部热点分析 API，复用原有 ChatService 和路由策略。
4. `nginx.conf` 统一代理：
   - `/` -> React 前端
   - `/api/keywords|hotspots|settings|notifications|check-hotspots|health` -> Node 后端
   - 其他 `/api/*` -> Python 后端
   - `/socket.io/`、`/ws` -> Node WebSocket
5. `docker-compose.yml` 编排 frontend、node-backend、python-backend、mysql、redis、nginx。

## 本地运行

复制环境变量模板：

```bash
cp .env.example .env
```

至少配置：

```env
INTERNAL_API_TOKEN=change-me
AI_API_KEY=你的模型供应商密钥
ENCRYPTION_SECRET_KEY=替换为安全随机字符串
```

启动：

```bash
docker compose up --build
```

访问：

- 前端：http://localhost
- Node 健康检查：http://localhost/api/health
- Python 健康检查：http://localhost/api/health/

## 开发验证

Node 后端：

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

Python 后端语法检查：

```bash
cd python-backend
python -m compileall app
```

## 注意事项

- Node 仍使用 SQLite，Python 仍使用 MySQL 和 Redis，数据库保持独立。
- Node 调 Python 内部接口时，`AI_ROUTER_INTERNAL_TOKEN` 必须与 Python 的 `INTERNAL_API_TOKEN` 一致。
- Python 的部分管理/统计接口需要登录态；前端 AI Router 页会容忍未登录时的部分数据读取失败。
- `sql/create_table.sql` 只会在 MySQL 数据卷首次创建时执行；如果已有旧数据卷，需要手动迁移或重建卷。
