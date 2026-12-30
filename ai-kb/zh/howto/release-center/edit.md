---
id: release-center.edit.howto
title: 用指令编辑发布中心
type: howto
feature: release-center
scope: app
locale: zh
aliases:
  - 发布软件
  - 编辑版本
  - AI 发布
last_verified: 1.0.5
---

发布中心支持通过应用指令查询和编辑。调用身份是当前用户：普通成员只能查看已发布内容，发布人可以新建和编辑，系统管理员可以删除版本、归档软件和管理发布人。

常用指令：

- `software-list`：列出软件
- `software-create name=桌面助手 summary=内部客户端`：新增软件
- `software-get id=1`：查看软件和版本
- `release-create id=1 --data '{"version":"1.0.0","notes":[{"title":"新功能","content":"支持自动更新"}],"internalNotes":[{"title":"内部说明","content":"仅发布人可见"}],"artifacts":[{"platform":"windows","arch":"x64","url":"https://example.com/app.exe"}]}'`：新建版本草稿
- `release-update id=2 --data '{"notes":[{"title":"修复","content":"修复启动失败"}]}'`：编辑版本
- `release-publish id=2`：发布版本
- `release-export id=2`：导出单个版本说明 HTML
- `software-export id=1 --data '{"ids":[2,3]}'`：批量导出指定版本；省略 ids 则导出当前身份可见的全部版本
- `image-upload --data '{"data":"data:image/png;base64,...","name":"shot.png"}'`：上传说明图片，返回 `/uploads/...`

说明正文写在 `notes[].content`。`html` 由服务端根据 content 生成；如果只传 `html` 不传 `content`，会把 html 当作正文保存后再消毒输出。

图片尺寸可以这样写：

- `<img src="/uploads/demo.png" alt="说明图片" width="400" />`
- `![说明图片|400](/uploads/demo.png)`
- `![说明图片](/uploads/demo.png){width=400}`
- `![说明图片](/uploads/demo.png =400x)`

内部更新内容写在 `internalNotes` 中，普通成员的查询结果不会返回这部分。
