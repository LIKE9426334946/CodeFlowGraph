# CodeFlowGraph

在同一个页面对照 SVG 结构图、文字标签和代码。显示页用于浏览和标记复习进度，管理页用于整理目录、上传图片和编辑内容。

## 页面地址

| 页面             | 地址                          |
| ---------------- | ----------------------------- |
| 显示页面         | `http://服务器IP:16046/`      |
| 管理页面         | `http://服务器IP:16046/admin` |
| Node.js 内部监听 | `127.0.0.1:3046`              |

## 查找和浏览图片

- 目录栏左边的箭头和目录名称都能展开或折叠目录。可以同时展开多个目录，折叠时保留当前图片、缩放比例和画布位置。目录下方显示可选的简短说明。
- 搜索框可以匹配目录名和图片名。匹配目录名时列出该目录的所有图片。清空搜索会回到原来的浏览位置，若搜索期间打开了其他图片，则显示新选中的图片。
- 目录上方的三个图标依次用于定位当前图片、全部展开和全部折叠。侧栏中的紫色竖线标识正在查看的图片，目录右侧的数字表示已复习张数和总张数。
- 点击图片名称打开图片。顶部显示目录名及图片名，左右箭头按当前目录的图片顺序翻页，到达首尾后对应的箭头停用。图片按名称自然排序，例如 `01、02、3、10`。
- 在显示页顶部勾选“已复习”，对应行会变为浅绿色并出现勾号。可以再次点击取消。复习标记按图片保存在服务器，锁定图片后也能修改。新图片和没有复习记录的旧图片默认未复习。
- 显示页的代码和标签只读。从标签上开始拖动会平移画布，标签与图片的相对位置保持不变。

## 调整布局

- 桌面端的目录栏默认宽 260 像素。拖动目录栏或代码栏的右边界可以调整宽度，双击恢复默认宽度。键盘选中分隔条后可按左右方向键调整，按 Enter 重置。
- 顶部左侧按钮可收起目录。有代码的图片可以单独显示或隐藏代码栏。代码和图片各自滚动，长代码行可以横向滚动。
- 窗口宽度不超过 1024 像素时，目录从左侧弹出，选图后自动收起。点击“代码”和“看图”在两个视图之间切换，返回图片时保留缩放与浏览位置。
- 当前浏览器会记住分栏宽度、桌面端目录和代码的显隐、缩放工具栏的收起状态。显示页和管理页分别记住目录的展开状态和滚动位置。清除浏览器数据会重置这些偏好，服务器中的图片和复习进度不受影响。

## 管理目录和图片

1. 在管理页点击目录栏顶部的“新增目录”图标，填写名称和最多 200 字的说明。说明可以留空。
2. 将鼠标移到目标目录上，点击行尾的“…”并选择“添加 SVG”。触摸设备上直接点击“…”即可。空目录下还有“添加 SVG”快捷入口。上传成功后会打开新图片。
3. 目录菜单可以编辑名称、说明或删除整个目录。图片菜单可以重命名、移动、锁定、解锁或删除对应图片。可以直接操作其他行，移动时保留图片的标签、代码、复习进度和锁定状态。
4. 删除图片或目录时需要确认。删除非空目录会提示图片数量，确认后该目录下的图片、标签和代码会一并删除。确认期间若目录内容发生变化，服务器会拒绝过期的删除请求。删除正在查看的图片后会打开同目录中的其他图片，删完后保留空目录。

每次上传都会新建独立的图片记录，包括重复上传同一文件。图片名称默认取自文件名，最多 150 个字符。单个 SVG 文件上限为 30 MB。

## 编辑标签和代码

- 在管理页点击“添加标签”，再点击图片上的位置。输入文字后点击“保存标签”或按 Ctrl/⌘+Enter。点击标签可以修改或删除，拖动可以调整位置。点击“取消添加”或按 Esc 取消放置。关闭编辑框会丢弃未确认的文字。
- 标签保存在 SVG 原始坐标系中。每张图最多 1000 个标签，每个标签最多 1000 个字符，支持多行文字。
- 在顶部点击“增加代码”或“编辑代码”，输入后点击“保存代码”。每张图片可保存一段最多 200000 个字符的代码。代码保留空格、Tab 缩进和空行，长行不自动折行。取消编辑会保留原内容，代码栏右上角可删除代码。没有代码时隐藏代码栏。
- “锁定图片”会先保存当前草稿，成功后禁止编辑、拖动和删除标签以及修改代码。服务器也会拒绝对锁定内容的写入。点击“解锁图片”后恢复编辑。锁定状态按图片保存，管理页目录中的锁图标表示已锁定。

## 缩放与保存

- 拖动空白区域平移图片，滚轮滚动，Ctrl/⌘+滚轮以指针为中心缩放，触摸屏支持双指捏合。底部浮动工具栏可以收起，点击百分比恢复到 100% 或允许的最小比例。
- 图片初始适应宽度。缩小时，长图以整图刚好放入查看区为下限，宽图以完整宽度为下限。图片与标签始终同步变换。
- 管理页额外提供“适应宽度”“固定缩放”和浏览器支持的全屏按钮。固定缩放后仍能平移和滚动，调整窗口和分栏宽度时比例保持不变。打开另一张图片时解除固定。
- 确认标签、保存代码、删除标签或代码、拖动标签结束后约 750 毫秒自动保存。顶部显示保存状态。按 Ctrl/⌘+S 可立即保存。切图、上传和管理操作会先保存正在输入的非空标签和代码草稿，失败时保留本页修改并提示重试。
- 打开的页面在空闲时约每 3 秒同步一次。多个页面可分别浏览不同图片，正在输入或拖动时不会被同步打断。刷新页面或下次打开时恢复服务器记录的最后选择。

## 服务器部署

按 `Development.MD` 要求使用 Ubuntu、root、Node.js、Nginx、systemd，无需数据库或 Docker。

- 项目目录：`/opt/CodeFlowGraph`
- 分支：`main`
- 外部端口：`16046`
- 内部端口：`3046`，只监听 `127.0.0.1`
- systemd：`/etc/systemd/system/CodeFlowGraph.service`
- Nginx：`/etc/nginx/sites-available/CodeFlowGraph`

### 首次部署

以 root 用户执行：

```bash
apt-get update
apt-get install -y git nginx curl ca-certificates
```

需要 Node.js 22 或以上。如果 `/usr/bin/node` 版本已经满足要求，跳过此步骤：

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/nodesource_setup_22.sh
bash /tmp/nodesource_setup_22.sh
apt-get install -y nodejs
/usr/bin/node --version
```

获取项目并执行部署脚本：

```bash
mkdir -p /opt
git clone -b main https://github.com/LIKE9426334946/CodeFlowGraph.git /opt/CodeFlowGraph
cd /opt/CodeFlowGraph
bash deploy/install.sh
```

脚本会安装依赖、构建前端、安装本项目的 systemd / Nginx 配置、执行 `nginx -t`、启用开机启动并启动服务。其他项目的配置不会被删除。

云安全组需要放行 TCP **16046**。若已启用 UFW，可执行：

```bash
ufw allow 16046/tcp
```

### 手动部署

也可以不用脚本，执行以下等价步骤：

```bash
cd /opt/CodeFlowGraph
npm ci --include=dev
npm run build
cp deploy/CodeFlowGraph.service /etc/systemd/system/CodeFlowGraph.service
cp deploy/CodeFlowGraph.nginx /etc/nginx/sites-available/CodeFlowGraph
ln -sfn /etc/nginx/sites-available/CodeFlowGraph /etc/nginx/sites-enabled/CodeFlowGraph
nginx -t
systemctl daemon-reload
systemctl enable CodeFlowGraph
systemctl start CodeFlowGraph
systemctl enable nginx
systemctl restart nginx
```

systemd 配置使用 `User=root`、`WorkingDirectory=/opt/CodeFlowGraph`、`ExecStart=/usr/bin/node /opt/CodeFlowGraph/backend/server.js`、`HOST=127.0.0.1`、`PORT=3046`、`Restart=always`。

Nginx 的独立 `server` 块监听 16046，代理到 `http://127.0.0.1:3046`，包含 Host、来源 IP、转发协议和 WebSocket Upgrade 请求头。管理页路由由 Node.js 直接提供，无需增加另一项 Nginx 配置。

### 更新现有部署

```bash
cd /opt/CodeFlowGraph
git pull --ff-only origin main
npm ci --include=dev
npm run build
systemctl restart CodeFlowGraph
```

然后刷新浏览器。页面地址、端口和 systemd / Nginx 配置不变。

### 检查状态

```bash
systemctl status CodeFlowGraph --no-pager
journalctl -u CodeFlowGraph -n 100 --no-pager
nginx -t
curl http://127.0.0.1:3046/api/health
curl http://127.0.0.1:16046/api/health
```

健康接口应返回 `{"ok":true,"name":"CodeFlowGraph"}`。502 时先检查 Node.js 服务和前端 `dist/` 是否已经构建；公网打不开时检查安全组和 Nginx。

## 保存与旧版升级

内容保存到服务器 `/opt/CodeFlowGraph/data/`，不依赖浏览器缓存。

```text
data/
  gallery.json
  gallery.v4.backup.json   # 从旧图片库升级时保留的原始元数据
  gallery-svg/<内容哈希>.svg
  content.json             # 升级前已有的文件原样保留
  svg/                     # 升级前已有的 SVG 原样保留
```

`gallery.json` 使用版本 5，保存目录名称和说明、图片所属目录、每张图片的独立 ID、名称、SVG 引用、标签、代码（`code`）、锁定状态、复习状态（`reviewed`）、版本号、创建 / 修改时间，以及最后打开的目录与图片 ID。SVG 内容单独写入 `gallery-svg/`，列表接口只返回图片摘要，打开时才读取当前图片及代码。旧数据缺少 `code` 或 `reviewed` 字段时分别按无代码、未复习处理，备份整个 `data/` 目录也会包含代码和复习标记。

已有版本 4 图片库首次升级时，原始 `gallery.json` 备份为 `gallery.v4.backup.json`，所有旧图片自动归入“默认目录”，保留 ID、名称、标签及锁定状态。空图片库不会自动创建目录；全新安装需要先新增目录。

每个标签保存 `id`、`text`、`x`、`y`、`fontSize`；位置与字号均采用 SVG 原始单位。标签层和图片共用一个 CSS transform，转换指针坐标使用 SVG 的 `getScreenCTM().inverse()`，支持非零 viewBox 原点。缩放、平移和拖动过程中只更新变换，不重新解析大型 SVG，也不保存屏幕坐标。

标签修改只提交所属图片的标签，不重复上传 SVG；元数据采用临时文件加原子替换。同一图片的多页面保存会检测版本冲突，防止相互覆盖；不同图片可以独立更新。遇到冲突时本页保留修改并提示保存失败，请保留文字后刷新再编辑。

第一次升级时自动将旧 `content.json` 中的图片和已有标签迁入图片列表，原文件与原 SVG 保持不变。更早的项目版也可迁移当前 SVG；原 `data/projects/`、源文件、绑定文件与已有备份仍留在服务器中。迁移只执行一次，之后删除图片不会使旧图片再次出现。

更新代码不会覆盖 `data/`。如需备份，可打包整个 `data/` 目录。删除图片会删除其元数据和标签；没有其他图片引用的 SVG 会从 `gallery-svg/` 清理，升级前的旧文件仍保留。

## 本地开发与验证

```bash
npm ci
npm run dev
```

开发时访问 `http://127.0.0.1:5173/` 或 `/admin`，Vite 将 `/api` 代理到 3046。

```bash
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

浏览器测试使用独立临时数据目录，覆盖长目录导航、搜索和定位、分栏宽度记忆、手机抽屉、目录和图片管理、复习标记、标签与代码编辑、缩放对齐、触摸操作、跨页面同步及保存失败保护。数据测试覆盖旧版迁移、重启恢复、锁定与版本冲突。
