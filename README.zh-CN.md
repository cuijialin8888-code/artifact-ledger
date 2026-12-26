# Artifact Ledger · 文件指纹清单

**文件夹交出去之前留一份清单，以后就知道哪些文件改了、丢了或多了。**

[English](README.md) · [示例报告源码](examples/report.html)

适用于实验数据交接、论文附件归档、软件发布文件和备份核对。SHA-256 可以理解为根据文件内容计算出的“指纹”：即使文件大小没变，内容修改也能被识别。

工具完全在本地运行，不上传文件，无运行时第三方依赖。它按文件内容核对，不分析实验结论，也不替代备份。

## 直接试用

需要 Node.js 22 或以上版本和 Git。下载后无需安装依赖：

```sh
git clone https://github.com/cuijialin8888-code/artifact-ledger.git
cd artifact-ledger
node bin/artifact-ledger.js snapshot examples/before --out baseline.json
node bin/artifact-ledger.js check examples/after --manifest baseline.json --html report.html
```

用浏览器打开 `report.html`，即可看到一份离线报告。示例特意设置了 1 个修改、1 个缺失、1 个新增文件，检查命令因此返回退出码 `1`。

所有示例数据均为虚构。重复运行时请换一个输出文件名，工具不会覆盖已有文件。输出目录须已存在。

如希望使用短命令，可在项目目录执行 `npm install --global .`，之后使用 `artifact-ledger`。本项目可直接从 GitHub 下载使用，不要求安装 npm 仓库中的同名包。

## 检查自己的文件夹

生成清单，建议保存在数据文件夹外：

```sh
artifact-ledger snapshot ./dataset --out ./baseline.json
```

以后核对：

```sh
artifact-ledger check ./dataset --manifest ./baseline.json
```

导出离线 HTML 报告，或者向其他程序输出 JSON：

```sh
artifact-ledger check ./dataset --manifest ./baseline.json --html ./report.html
artifact-ledger check ./dataset --manifest ./baseline.json --json
```

两种格式分别运行，不能在同一条命令中同时使用。HTML 报告必须放在检查的文件夹外，防止报告自身改变待检查内容。

忽略指定的临时目录或文件：

```sh
artifact-ledger snapshot ./dataset --out ./baseline.json --exclude scratch --exclude reports/draft.txt
```

忽略路径相对于数据根目录，Windows 也使用 `/`。这里是精确路径及其子目录匹配，不是通配符。`.git` 和 `node_modules` 在任何深度都会被排除。规则随清单保存，复查时自动沿用。

| 结果 | 含义 |
| --- | --- |
| `unchanged` | 内容和相对路径一致 |
| `changed` | 文件内容或大小改变 |
| `missing` | 清单中的文件现在找不到 |
| `added` | 出现清单中没有的新文件 |

退出码：`0` 表示成功或一致，`1` 表示检测到差异，`2` 表示输入或读写错误。

## 使用范围

- 清单只记录相对路径、文件大小和指纹，不记录本机绝对路径。整份数据目录移动到另一台电脑后可以继续核对。
- 不检查时间戳、权限、空文件夹和扩展元数据。文件改名表现为一个缺失文件和一个新增文件。
- 符号链接、Windows 目录联接和特殊文件会跳过并列出，不计入完整性验证。显示一致只代表实际纳入检查的普通文件一致。
- 清单中的普通文件和跳过项合在一起不得有重复路径，两类路径都必须符合排除规则。
- 清单中的路径区分大小写，不转换 Unicode 编码形式。不兼容的跨平台文件名会报错，例如 Windows 保留名、尾随空格和尾随点。
- 清单若保存在数据目录内部，会自动排除自己。移动后应保持其相对文件名不变。
- 检查时应暂停其他程序写入。工具会检测读取期间的部分变化，但它不是一次性冻结整个文件系统的快照，也不是对抗恶意并发修改的安全边界。
- 指纹不能证明作者身份或数据真实。应妥善保管可信的原始清单；文件和清单同时被修改时，工具无法替你确认原始内容。
- HTML 报告不含脚本、远程字体或外部资源。清单和报告会包含文件名，分享前请检查名称是否需要保密。
- 每次检查都要读取全部纳入范围的文件；大目录耗时取决于数据量，内存用量随文件数量和报告大小增加。

## 开发与许可

```sh
npm test
npm run check
```

包含内容核验、中文路径、链接跳过、异常清单、报告转义、退出码及防覆盖测试。GitHub 自动测试覆盖 Windows、Linux、macOS，Node.js 22 和 24。

采用 [MIT 许可证](LICENSE)，允许使用、修改和再分发，须保留许可证声明。
