# 发布流程

本文档描述发布新版本的完整流程，包括 Release 说明、自动更新清单和资产上传。

## 1. 版本号

一次发布需要同步更新以下位置（`npm run check:version` 会校验）：

- `package.json` 的 `version`
- `src-tauri/tauri.conf.json` 的 `version`
- `src-tauri/Cargo.toml` 的 `version`
- `CHANGELOG.md`
- `docs/releases/vX.Y.Z.md`

此外必须同步更新 README：版本徽章、Releases/升级与自动更新说明、功能现状，
确保仓库主页始终反映最新版本。GitHub 主页使用英文 `README.md`，中文版
`README.zh-CN.md` 必须同步更新，两者内容保持一致。

## 2. 编写发布说明

每个版本在 `docs/releases/vX.Y.Z.md` 中编写面向用户的说明，建议包含：

- 新增功能
- 修复的问题
- 兼容性变化与已知限制

发布说明必须同时包含 `## 中文` 和 `## English` 两个二级标题。GitHub Release
页面会同时展示两种语言；应用会根据用户当前界面语言选择对应段落。

整理变更时可以借助：

```bash
git log --oneline v0.8.5..HEAD
gh pr list --state merged --search "merged:>=2026-12-01"
```

推送 `v*` 标签后，`Release draft` 工作流会自动创建草稿 Release：存在
`docs/releases/vX.Y.Z.md` 时使用该文件作为说明，否则使用 GitHub 自动生成的
变更摘要（分类规则见 `.github/release.yml`）。发布前请检查并修订草稿说明。

## 3. 构建与签名

带自动更新的发布包必须先配置签名密钥（私钥必须放在仓库外）：

```powershell
$env:LATTICE_UPDATE_ENDPOINT="https://github.com/mengmax99/lattice-backup/releases/latest/download/latest.json"
$env:LATTICE_UPDATER_PUBLIC_KEY="<公钥>"
$env:TAURI_SIGNING_PRIVATE_KEY="D:\secure\lattice-updater.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<私钥密码>"
.\scripts\build.ps1
```

## 4. 生成更新清单

构建完成后安装包旁边会生成 `.sig` 签名文件：

```bash
npm run prepare:latest-json -- \
  --endpoint "https://github.com/mengmax99/lattice-backup/releases/latest/download/latest.json" \
  --notes-file docs/releases/vX.Y.Z.md
```

Gitee 回退清单 `updater/latest-gitee.json` 使用 Gitee Release 的下载地址生成，
并随版本提交：

```bash
node scripts/generate-latest-json.mjs \
  --base-url "https://gitee.com/max-zzz99/lattice-backup/releases/download/vX.Y.Z" \
  --asset-name "Lattice Backup X.Y.Z_x64-setup.exe" \
  --output updater/latest-gitee.json \
  --notes-file docs/releases/vX.Y.Z.md
```

应用内更新会依次尝试 GitHub 的 `latest.json` 与 Gitee `main` 分支上的
`updater/latest-gitee.json`；发布后请确认该文件已同步推送到 Gitee 仓库。

## 5. 打标签与发布

```bash
git tag -a vX.Y.Z -m "Lattice Backup X.Y.Z"
git push origin vX.Y.Z
```

标签推送后会自动创建草稿 Release。确认说明无误后上传资产并发布：

```bash
# 两个 MSI 来自 bundle.windows.wix.language 的 ["zh-CN", "en-US"]
gh release upload vX.Y.Z \
  "src-tauri/target/release/bundle/nsis/Lattice Backup_X.Y.Z_x64-setup.exe" \
  "src-tauri/target/release/bundle/nsis/Lattice Backup_X.Y.Z_x64-setup.exe.sig" \
  "src-tauri/target/release/bundle/msi/Lattice Backup_X.Y.Z_x64_zh-CN.msi" \
  "src-tauri/target/release/bundle/msi/Lattice Backup_X.Y.Z_x64_zh-CN.msi.sig" \
  "src-tauri/target/release/bundle/msi/Lattice Backup_X.Y.Z_x64_en-US.msi" \
  "src-tauri/target/release/bundle/msi/Lattice Backup_X.Y.Z_x64_en-US.msi.sig" \
  "src-tauri/target/release/bundle/latest.json"
gh release edit vX.Y.Z --draft=false --notes-file docs/releases/vX.Y.Z.md
```

`checksums.txt` 必须覆盖本次上传的**全部**安装包，包括两个 MSI 和它们各自的
`.sig`；漏掉任何一个都会让用户无法校验下载内容。自动更新只读取 NSIS 安装包和
`latest.json`，MSI 仅供手动安装与企业批量部署。

## 6. 自动更新的限制

0.8.5 及更早版本没有配置更新端点和签名公钥，无法自动检查更新。用户需要手动
安装一次带更新配置的版本（计划为 0.8.6），此后才会收到自动更新提示。更新
清单必须通过 HTTPS 提供，且安装包必须带有签名文件。

## 7. Gitee 主页 README

GitHub 主页使用英文 `README.md`，Gitee 主页使用中文。两边共用同一提交历史，
因此在把 GitHub 的 `main` 同步到 Gitee 时，需要在 Gitee 的 `main` 上额外提交
一次 README 替换，内容取自 `README.zh-CN.md`：

```bash
git fetch gitee
git checkout -B gitee-sync gitee/main
git merge --no-edit origin/main
git show origin/main:README.zh-CN.md > README.md
git add README.md
git commit -m "Gitee: use Chinese README on homepage"
git push gitee gitee-sync:main
```

此后 Gitee 的 `main` 会比 GitHub 多一个（或多次同步后的多个）README 替换
提交，这是预期差异；不要用 `git push --force` 覆盖 Gitee 历史，除非确认要
重建镜像。用 Gitee 网页确认主页显示的是中文 README。

GitHub 的首页 README 必须是英文。`npm run check` 会运行
`scripts/check-readme-homepage.mjs`：README.md 缺少英文首页标识、包含中文首页
标识，或与 README.zh-CN.md 完全相同时都会失败；origin 指向 Gitee 的克隆会跳过
该校验。创建 GitHub PR 分支时必须从 `origin/main` 切出，绝不能从 `gitee-sync`
或任何带有 Gitee README 替换提交的分支切出，否则合并会把中文 README 带回
GitHub 主页。
