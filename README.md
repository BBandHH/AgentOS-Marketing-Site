# AgentOS Marketing Site

面向一人公司与中小型团队的独立站 + 后台管理系统（线索收集、状态管理、私域资产沉淀）。

## 目标用户

- 一人公司 / 小团队
- 有独立产品或服务
- 希望获取海外市场客户并建立自己的私域营销渠道
- 示例案例：智能家居出海东南亚

## 本地运行

1. 安装依赖

```bash
npm install
```

2. 配置环境变量

复制 `.env.example` 为 `.env.local` 并修改：

- `PORT`：服务端口（默认 3006）
- `ADMIN_PASSWORD`：后台登录密码
- `ADMIN_SECRET`：后台 token 签名密钥

3. 启动

```bash
npm run dev
```

打开：

- 前台：http://localhost:3006/
- 后台登录：http://localhost:3006/login
- 后台：http://localhost:3006/admin

## 测试

```bash
npm test
```
