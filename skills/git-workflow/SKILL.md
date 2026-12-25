---
name: git-workflow
description: Plan commits, branches, merges and release tags without losing work or rewriting shared history.
---

用宿主 bash/pwsh 执行 git。先看工作区状态再动手：`git status`、`git log --oneline -5`、`git diff --stat`，确认已有改动属于谁、是否已提交。有未提交改动时不要切分支、rebase、reset 或 stash pop。

- 一个提交只做一件事：先跑通相关测试再提交。提交信息写清为什么改、影响什么，不写 "update files"。
- 不改写他人历史：squash、reword、fixup 只用于尚未推送的本地提交；已推送的公共分支用新提交或 revert 修正，不用 force push。
- 解决冲突先读双方意图再决定保留哪段逻辑；解决后重跑测试，不整文件用 ours/theirs 丢弃对方改动。
- 合并前对比基线：看 diff --stat、检查遗漏文件与调试残留；不提交编辑器缓存、构建产物、密钥和本机配置。
- 发布把版本号、CHANGELOG、tag 一起走：tag 与 package.json 版本一致，先推 main 再推 tag，最后创建 Release。
