# 博客写作台

博客侧栏的 Editor 链接打开 `/editor/`。此目录保存构建源码，Jekyll 仅发布旁边的 `editor/` 静态文件。原有文章无需加载编辑器资源。没有上传、发布和跨浏览器同步接口。

## 草稿与预览

- 直接输入纯 Markdown，或在「文章设置」中填写标题、日期和分类。下载使用 `YYYY-MM-DD-slug.md`。已按 Jekyll 命名的导入文章保留短名。下载只保存源文，插入的本地图片和视频只写入路径。素材预览限单个 8 MiB，刷新后需重新选择。
- 草稿写入本机浏览器的本站 localStorage，未加密，同源页面共用存储空间。清除网站数据会删除草稿。迁移时先在旧站导出 Markdown，再到这里导入，另外保留附件原件。
- 首次预览非空正文时，浏览器按需加载同源 Worker 与两个 gzip 压缩的二进制文件。使用 Ruby 3.3.3 WASM、Kramdown 2.4.0、GFM 1.1.0 和 Rouge 3.30.0。Worker 将正文作为内存文件读取，YAML 无法指定解释器或模板。加载中及不支持 WASM 的环境使用 Markdown-it，语法和高亮可能不同。
- 此页不运行 Liquid、Jekyll 插件和自定义布局。预览只接受白名单标签、属性以及手动关联的本地素材。实际展示使用不授予脚本或同源权限的沙箱。远程媒体显示占位。导出的原文保留原始 HTML，发布前请自行审阅。

## 维护

页面模板和样式直接编辑 `editor/`。JS 修改在本目录完成，使用 Node 24 以及锁定的依赖重新生成浏览器文件。

```sh
cd _editor
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run build
```

仅重打包引擎时需要另行运行 `GEMS_DIR=/path/to/gems node pack.mjs`。该目录包含 kramdown-2.4.0、kramdown-parser-gfm-1.1.0、rouge-3.30.0、rexml-3.4.1 四个解包目录。打包脚本仅收集这些库及 Ruby 标准库，WASM 取自锁定的 @ruby/3.3-wasm-wasi 2.10.1。Worker 解压后使用 WebAssembly.compile，允许服务器按 application/octet-stream 返回 .bin。

在仓库根目录运行 `BUNDLE_FROZEN=true JEKYLL_ENV=production bundle exec jekyll build`，用本地 HTTP 服务打开生成的首页，点击 Editor。检查空稿不加载引擎，输入非空正文后预览显示 Kramdown · GFM。切换明暗主题并刷新，验证下载、导入及草稿恢复。用含远程图片和脚本标签的测试稿验证沙箱及网络请求。

字体使用自托管的 Lexend Deca Latin 与 Noto Sans SC 简体中文常规子集，缺字由系统字体补足。字体授权在 `editor/fonts/`，JS 依赖和渲染引擎的声明在 `editor/LICENSES.txt` 与 `editor/engine/NOTICES.txt`。
