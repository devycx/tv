# tv（夜幕影视）

Next.js + OpenNext on Cloudflare Workers。线上 <https://tv.ycxdev.com>，站内门禁由
`middleware.ts` + `.dev.vars` 的 `PASSWORD` 负责（Cloudflare Access 已于 2026-11-28 全部移除，公网直连）。
GitHub `devycx/tv`，`main` 分支，public。

## 先读

- UI 截图 / 层级校验怎么做：`docs/ui-verification.md`
- 部署细节、Token、浏览器自动化：`DEPLOY-CLOUDFLARE.md`
- 历史审计与专项设计（按需）：`../docs/tv-audit-fix-guide-2026-11-14.md`、
  `../docs/tv-search-cover-pipeline-redesign-2026-11-20.md`

## 标准发布流程

```text
改代码 → typecheck / lint / test → commit → push main
  → ci → deploy-cloudflare 自动 cf:build + wrangler deploy
```

- 常规发布**不要**本地 `npx wrangler deploy`；本地 wrangler 只用于预览（`cf:preview`）、
  热修复和回滚（`npx wrangler rollback --name tv`，部署失败不自动回滚）。
- 查流水线：`gh run list -R devycx/tv --limit 5`；看失败日志 `gh run view <id> -R devycx/tv --log-failed`。
- 手动重发 main HEAD：`gh workflow run deploy-cloudflare.yml -R devycx/tv`。

## 本机必踩的坑（Windows）

- Node 必须 ≥ 22.12：把 `C:\Users\ycx\tools\node-v24.22.3` 前置到 PATH。
- `cf:build` / `wrangler` 之前先把 `TEMP`/`TMP`/`TMPDIR` 指到 `tv\.tmp`，否则 `Access is denied`。
  GitHub Actions（Linux）没有这个坑。
- 本机是 Clash fake-IP（198.18.0.0/15）：`npm run dev` 下 `/api/search` 会被 SSRF 预检拦截，
  这是预期行为。搜索功能对线上验证：<https://tv.ycxdev.com/?s=...>，别对着本地 mock 下结论。
- `.open-next` 产物会参与 `tsc` program 污染 `Buffer` 类型；typecheck 要在
  「有 `.open-next`」和「无 `.open-next`」两种状态各跑一次（CI 是后者）。
- 改 `.github/workflows/*` 需要 `gh auth refresh -h github.com -s workflow`。

## 架构要点

- Worker 入口 `src/cf-entry.ts`；`wrangler.jsonc` 由 `scripts/gen-wrangler.mjs` 生成，不要手改。
- 缓存口径：`?stream=1` 与含失败源的搜索结果**不缓存**（cf-entry 层），改缓存逻辑时保住这条。
- SSRF 校验：`src/lib/ssrf-ip.ts`（纯函数层，含 IPv4-mapped/6to4/NAT64/保留段）、`ssrf.ts`、
  `ssrf-workers.ts`；新增对源站的请求一律过校验，不要绕。

## 不要做

- Cloudflare token、`.dev.vars`、cookies 不进仓库、文档、commit、聊天记录。
- 不关用户的 Chrome，不禁用 Use Chrome Bridge 扩展。
