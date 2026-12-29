# 发布中心

发布中心是一个 DooTask 微应用，用来管理内部软件的版本发布。发布人可以维护软件信息、图文更新说明、内部备注和各平台安装包链接；普通成员可以查看已发布内容并下载安装包。

需要 DooTask `>= 1.11.0`。

## 界面

### 软件目录

管理员和发布人可以新增软件、进入发布人设置，并用「成员预览」查看普通成员视角。

![软件目录（管理员）](docs/screenshots/catalog.png)

普通成员只能看到已发布软件，不会看到草稿和归档项。

![软件目录（普通成员）](docs/screenshots/catalog-viewer.png)

### 版本详情

成员可查看最新版本、图文说明和安装包链接。

![成员查看版本详情](docs/screenshots/software-viewer.png)

发布人还能看到草稿和「仅发布人可见」的内部更新内容。

![发布人查看草稿与内部说明](docs/screenshots/software-detail.png)

### 编辑版本

支持按分组编写 Markdown 说明、插入图片，并填写各平台安装包外链。

![编辑版本说明](docs/screenshots/release-edit.png)

内部更新内容、安装包链接与公开说明分开维护。

![内部说明与安装包链接](docs/screenshots/release-internal.png)

### 发布人设置

系统管理员默认可管理发布，也可以再指定其他成员作为发布人。

![发布人设置](docs/screenshots/settings.png)

## 功能

- 软件目录：搜索软件，展示最新版本号和更新日期
- 版本管理：草稿、发布、撤回；管理员可删除版本、归档软件
- 更新说明：公开说明对全员可见；内部说明仅系统管理员和发布人可见
- 安装包：只保存外部下载链接，可按平台和架构展示
- 权限：普通成员只读已发布内容；发布人和系统管理员可编辑
- AI 指令：提供 OpenAPI，可通过 `doo app call` 查询和编辑发布内容

## 角色

| 角色 | 能力 |
| --- | --- |
| 普通成员 | 查看已发布软件、版本说明和安装包链接 |
| 指定发布人 | 新增/编辑软件，编写版本说明，发布或撤回版本 |
| 系统管理员 | 拥有发布人全部能力，还可归档软件、删除版本、设置发布人 |

## 安装

1. 构建镜像：

```bash
docker build -t dootask/release-tracker:1.0.0 src
```

2. 将应用目录打包为 `zip` 或 `tar.gz`，通过 DooTask 应用商店「上传本地应用」安装。安装机需要已有对应版本镜像。
3. 安装后在应用中心打开「发布中心」。

## 本地开发

```bash
cd src
npm install
npm run dev
```

开发服务默认打开前端页面。本地调试可通过页面顶部切换系统管理员、指定发布人和普通成员。

后端接口测试：

```bash
cd src
npm test
```

## 目录

```text
config.yml          应用商店元数据
logo.svg            应用图标
1.0.0/              版本部署文件（Compose、Nginx、OpenAPI、知识库）
src/                前端与后端源码
docs/screenshots/   README 截图
```
