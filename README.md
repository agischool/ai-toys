# 看得见的 AI

打开网站即进入第 01 篇互动阅读。顶部「全站」一步进入完整总览，浏览互动阅读、五图观察和代码实验；「目录」用于切换全部 24 篇或跳到本篇章节。

[开始互动阅读](index.html) · [全站总览](library.html) · [搜索全部 24 篇](library.html#interactive) · [在线阅读](https://agischool.github.io/ai-toys/)

## 三个项目

| Python 实现 | 少年 AI 观察室 | 青少年 AI 科普连载 |
| --- | --- | --- |
| [![线性回归的拟合、训练曲线和测试残差](Python%E5%AE%9E%E7%8E%B0/source/series_python/outputs/t01/fit_loss_residual.png)](Python实现/README.md) | [![少年 AI 观察室首期封面](%E5%B0%91%E5%B9%B4AI%E8%A7%82%E5%AF%9F%E5%AE%A4/01_%E8%AE%A4%E7%8C%AB%E7%9A%84%E8%AE%A1%E7%AE%97%E8%B7%AF%E7%BA%BF/%E5%85%AC%E4%BC%97%E5%8F%B7%E4%B8%BB%E5%B0%81%E9%9D%A2_21x9.png)](少年AI观察室/README.md) | [![青少年 AI 科普连载首篇封面](%E9%9D%92%E5%B0%91%E5%B9%B4AI%E7%A7%91%E6%99%AE%E8%BF%9E%E8%BD%BD/01_AI%E5%88%B0%E5%BA%95%E5%9C%A8%E5%81%9A%E4%BB%80%E4%B9%88%20%E4%BB%8E%E8%AE%A4%E7%8C%AB%E5%BC%80%E5%A7%8B/00_%E5%B0%81%E9%9D%A2%E5%9B%BE_%E6%A8%AA%E7%89%882.35.png)](青少年AI科普连载/README.md) |
| **10 个 AI 机制**：NumPy 实现、中文说明、测试、文章引用的固定实测输出与互动实验。适合运行代码、修改参数和检查计算。 | **16 期五图内容**：标题、描述、5 张正文图及封面。适合逐图阅读与公众号图片贴图发布。 | **5 套短系列，每套 4—6 篇**：排版 HTML、Markdown 正文、标题、摘要、配图与封面。可任选一套阅读与发布。 |
| [项目说明](Python实现/README.md) · [网页入口](Python实现/index.html) | [项目说明](少年AI观察室/README.md) · [网页目录](少年AI观察室/index.html) | [项目说明](青少年AI科普连载/README.md) · [网页目录](青少年AI科普连载/index.html) |

点击预览图进入对应项目说明。Python 预览为随包历史实测图，两套公众号预览为各自首期封面。

Python 项目使用 T1–T10 编号；观察室使用 01–16 编号，长文的旧编号 01–24 用作总索引。它们是三个内容项目，各自保留完整材料与使用说明。长文分为五套独立的公众号短系列，每套 4—6 篇，从第 1 篇开始。选读入口见[短系列目录](青少年AI科普连载/index.html)。

## 目录结构

```text
.
├── Python实现/           # 代码、互动实验、测试与实测输出
├── 少年AI观察室/         # 16 期五图观察
├── 青少年AI科普连载/     # 5 套公众号短系列
├── README.md            # 三个项目的介绍与入口
├── index.html           # 直接进入互动阅读
├── library.html         # 三个内容项目的全站总览、24 篇搜索目录
├── .site/               # 共用网页样式、复制功能与生成脚本
├── package.json         # 根目录构建、检查和预览命令
├── MANIFEST.sha256      # 构建文件校验清单
└── .nojekyll            # GitHub Pages 按静态文件发布
```

## 浏览网页

双击根目录 [index.html](index.html)，直接进入第 01 篇「AI 到底在做什么？从认猫开始」。用以下方式继续阅读。

- **翻页**　滚动鼠标、上下滑动屏幕或按方向键。点击「播放」可自动翻页，手动操作时暂停。遇到练习卡，点击或按空格、回车翻面核对。
- **跳转**　拖动底部进度条，或打开「目录」按缩略图跳到章节。地址末尾的 `#b30` 指向第 30 拍，可以保存为书签。
- **对照全文**　点「全文」会定位到相关段落。直接切回分镜会回到原来那一拍，滚动后切回则从相应段落继续。浏览器禁用脚本时，仍可阅读图文和原始资料。
- **练习**　每篇一道新题。点「练习」选答案，答错先看提示，答对再看推理。点「回看」会跳到讲解这道题的章节。练习下方也能打开相关五图、互动实验或 Python 说明。
- **续读与复习**　在[全站总览](library.html#interactive)接着上次的分镜或全文读，按「在读」「待复习」「还没练」筛选，也可以加上搜索词。答错后题目进入「待复习」，答对后移出。打开封面不会覆盖之前的阅读位置。
- **换篇**　在目录里点主题选篇，或读到末尾点「下一篇」。第 24 篇末尾可以回到总目录。

学习记录只存在当前浏览器中。可在总览点击「清除本机记录」并确认。浏览器禁用存储时，阅读与练习仍可用。双击本地文件时，各页可能无法共享记录，建议使用下方的本地服务。

顶部「全站」进入[全站总览](library.html)。互动文章支持按篇号、标题和主题搜索，可用空格组合关键词，标题和主题没有匹配时会继续搜索摘要。[五图观察](少年AI观察室/index.html)可按期号查找。点击图片放大，用左右方向键切图，按 Esc 退出。

每篇旁的「排版与素材」提供正文、原图、封面与文案复制。若浏览器限制自动复制，按提示手动复制已选中的文本。

要动手修改实验参数，先在仓库根目录启动 HTTP 服务。预览命令会校验并复制当前发布文件，只在本机提供这个副本，公众号回执、排期和 Git 目录不会随之提供。

```sh
npm run preview
```

打开 <http://127.0.0.1:4174/>。修改源文件后，重新构建并重启预览即可看到更新。开发时也可用 `npm run serve` 直接查看工作区，其中包括本地私有文件。Python 环境、独立运行、测试和输出保存方法见 [Python 项目说明](Python实现/README.md)；公众号发布步骤见各系列 README。

## 修改与构建

在 Git 工作区使用 Python 3.11+ 和 Node.js 18+ 即可执行以下命令，无需安装 npm 依赖。

```sh
npm run build
npm test
```

默认测试覆盖数值计算、下载包、正文一致性、章节定位、导航和打包规则。可使用本机已有的 Playwright 和 Chrome 做进一步检查。

```sh
export PLAYWRIGHT_MODULE=/path/to/node_modules/playwright
export CHROMIUM_PATH=/path/to/chrome
npm run test:library:browser
npm run test:stage:browser -- 01
npm run test:stage:all
# 在另一个终端启动 npm run serve:experiments，保持服务运行后再执行下一条命令
npm run test:browser
```

这四条命令分别检查站内导航与看图、指定文章的交互与布局、全部 24 篇的逐拍布局与字号对比度、十个代码实验。全系列扫描会关闭过渡动画，使用五种视口检查布局。单篇可使用 `--only=reader,gesture,actions,file` 单独检查连续阅读、手势、练习卡和本地文件打开。

构建会更新三个项目的网页入口、Python 互动实验站、下载包和校验清单。公众号入口页从每期 `发布文案.md` 和现有图片生成。五图观察的图片说明维护在 `.site/observation_alts.json`，按期号和图片顺序对应。长文的 `公众号_排版.html` 从 `正文.md` 生成，保留内联样式并嵌入本期图片。改稿后运行 `npm run build` 同步正文与排版，避免手动维护两份正文。

各级 README 的图片和链接可在 GitHub 中直接查看；本地网页中的「项目说明」使用生成的图文阅读页，Markdown 保留为源文件。修改 README 后运行 `npm run build` 更新阅读页。

随堂题在 `.site/practice.json` 按两位篇号维护。`section` 从正文第 1 节开始编号，`answer` 为选项下标（0、1、2），`lab` 可选，对应 `.site/labs.json` 中的实验编号 T1–T10。构建后可用 `?stage&practice` 直达任意互动页的练习。

共用网页工具集中在 `.site/`；Python 项目也可以进入自己的目录独立构建和测试。文章引用的固定实测输出保留在 `Python实现/source/series_python/outputs/`，本地重跑应另存。

## GitHub 网页与许可

GitHub 仓库中的 README 提供三个项目的文件入口；HTML 网页由 GitHub Pages 展示。仓库 Settings → Pages 的发布源使用 **GitHub Actions**。推送到 `main` 后，[发布工作流](https://github.com/agischool/ai-toys/blob/main/.github/workflows/pages.yml) 会重新构建、运行测试、检查站内链接，再发布以根目录 `index.html` 为首页的完整站点；也可在 Actions 中手动运行 `Publish website`。互动实验位于 `Python实现/docs/`。

发布包只收录三个项目内已纳入 Git 的公开文件及指定的生成物、运行资源。新增的配图和代码等源文件需先纳入 Git。可用 `python3 .site/package_pages.py /tmp/ai-toys-preview` 在本地验证发布包，目标请使用仓库外尚不存在的目录。该命令只在本地打包。

工作流成功后访问 [在线首页](https://agischool.github.io/ai-toys/)；本地构建通过不代表公网部署已经完成。

尚未选择开源许可证。公开可见或可下载不等于授予开放许可。
