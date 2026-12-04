# 自动更新

Lattice Backup 使用 Tauri Updater。默认行为如下：

- 启动后延迟检查一次。
- 两次自动检查之间至少间隔 24 小时。
- 设置页可以关闭自动检查，也可以手动“立即检查”。
- 发现新版本后只提示，不自动下载。
- 用户确认后才下载并启动安装程序。
- 正在扫描、备份或上传时禁止安装更新。
- 更新包必须通过内嵌公钥的数字签名校验。

当前仓库尚未配置 GitHub remote、更新服务器地址和 Updater 公钥，因此普通
开发构建会显示“此构建尚未配置更新服务器”。这不影响其他功能。

## 发布配置

生成一次 Updater 密钥，并安全保存私钥：

```bash
npm run tauri -- signer generate -w .keys/lattice-updater.key
```

不要把私钥提交到 Git。构建带自动更新的发布包时设置：

```powershell
$env:LATTICE_UPDATE_ENDPOINT="https://github.com/mengmax99/<repo>/releases/latest/download/latest.json"
$env:LATTICE_UPDATER_PUBLIC_KEY="<tauri signer 输出的公钥>"
$env:TAURI_SIGNING_PRIVATE_KEY_PATH="D:\secure\lattice-updater.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<私钥密码>"
.\scripts\build.ps1
```

macOS 和 Linux 使用相同的环境变量运行对应构建脚本。

构建脚本会生成临时 Tauri 配置，并启用 `createUpdaterArtifacts`。发布目录中会
产生安装包和 `.sig` 签名文件。更新服务器必须提供 Tauri Updater JSON，并在
`platforms` 中引用这些安装包和签名。

典型静态清单：

```json
{
  "version": "0.8.5",
  "notes": "Release notes",
  "pub_date": "2026-12-04T00:00:00Z",
  "platforms": {
    "windows-x86_64": {
      "signature": "contents of the .sig file",
      "url": "https://github.com/mengmax99/<repo>/releases/download/v0.8.5/Lattice-Backup-setup.exe"
    }
  }
}
```

正式发布时建议通过 GitHub Actions 或另一个可信 CI 构建，把私钥和密码保存为
CI secrets。更新清单必须通过 HTTPS 提供。
