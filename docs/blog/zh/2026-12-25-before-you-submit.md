---
title: 提交 Chrome 插件之前，先检查这些
description: 哪些问题会让上传失败、审核被拒、审核变慢，都来自谷歌自己的文档
---
把插件提交到 Chrome 应用商店，可能遇到三种麻烦：上传失败、审核被拒，或者审核很久。大部分原因在提交之前就能从文件里看出来。

下面的内容来自谷歌的文档，是我们 2026 年 12 月读到的版本，每条都附了原页面。

## 哪些问题会让上传失败

这些是清单（`manifest.json`）或 zip 包的问题，大多很快就能改好。

- **还是 Manifest V2。** 商店只收 [Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/manifest)。升级后常会留下旧字段：`browser_action` 现在是 `action`，`background.scripts` 现在是 `background.service_worker`，网站要写在 `host_permissions`，不再写在 `permissions` 里。
- **清单里有注释。** Chrome 能读带注释的清单，所以在你电脑上没问题，但商店可能会报[“Cannot parse the manifest”](https://developer.chrome.com/docs/webstore/prepare)。
- **清单放在了文件夹里。** 它必须在 zip 的最外层。多半是因为压缩了整个文件夹，而不是文件夹里的内容。
- **文字太长。** 名字最多 75 个字符，[简介](https://developer.chrome.com/docs/extensions/reference/manifest/description)最多 132 个。简介就是清单里的 `description`，只能是纯文字，不能有 HTML。
- **版本号不对。** 版本号是用点隔开的[一到四个整数](https://developer.chrome.com/docs/extensions/mv3/manifest/version)，比如 `1.0.2`。每次上传都要比上一次大，只改一个错字也一样。
- **图标不对。** 必须有一张 [128 × 128](https://developer.chrome.com/docs/extensions/reference/manifest/icons) 的，用 PNG，SVG 和 WebP 都不行。

名字和简介上传之后不能在后台改，要改就得换版本号重新打包。

## 哪些问题会被拒

谷歌在[排查页面](https://developer.chrome.com/docs/webstore/troubleshooting)上写了各种被拒的原因。每种都有代号，比如 Purple Potassium，拒信里会写。下面这些可以自己先查：

**要了用不到的权限**（Purple Potassium）。有两个权限经常是白要的：

- `tabs` 只用来读标签页的网址、标题和图标。打开、关闭、移动标签页都不需要它。
- 如果已经能访问所有网站，再加 `activeTab` 没有作用。

“以后可能用到”也不算理由，等真正用到的那个版本再加。

**运行外部代码**（Blue Argon）。所有会运行的代码都要放在包里。从 CDN 引一个脚本，或者把远程取来的字符串交给 `eval()`，都会被拒。从服务器取数据没有问题。

**不能正常使用**（Yellow Magnesium）。审核的人会试用你交上去的那个包。少一个文件、路径大小写不对，在你电脑上可能没事，到他们那里就坏了。用一个干净的 Chrome 用户配置，装上准备提交的那个包，完整用一遍。

**商店页不完整**（Yellow Zinc）。要有介绍、图标和截图，而且要和插件的实际功能一致。

**关键词重复**（Yellow Argon）。同一个词不自然地出现超过五次，[会算作垃圾关键词](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements)。列一长串网站名或品牌名也算。

**没有隐私政策**（Purple Lithium）。只要处理用户数据就必须有。链接要填在后台专门的那一栏，写在介绍里不算。

**用途不止一个**（Red Magnesium 等）。一个找优惠券的插件，同时又改新标签页，就该拆成两个。

## 哪些情况审核会变慢

谷歌说大多数审核[几天内完成](https://developer.chrome.com/docs/webstore/review-process)，有的要几周。下面这些会查得更细：

- 新开发者、新插件
- 能访问所有网站，或者要了敏感权限
- 代码很多，或者很难读懂
- 和上一版相比改动很大
- 以前被拒过或被警告过

新开发者这一条没有办法。网站权限往往最容易减：只用在几个网站上，就把它们写出来；用户点一下才工作的，用 `activeTab` 就行。

审核通过之前，不要对外说定上线日期。等了三周以上还没结果，谷歌建议联系开发者支持。

## 被拒了怎么办

先看拒信里的代号，再去排查页面上找对应的那一节，里面写了常见原因和改法。如果觉得是审核的人弄错了，可以在开发者后台申诉。再次提交之前，把上面这些都过一遍，因为被拒过之后，审核可能会更久。

## 检查你的文件

[上架检查](/app/mine/check)会查其中的 {{draftRules}} 条规则。把清单贴进去，它会标出有问题的行，并附上谷歌的原页面。检查在你的浏览器里进行，清单不会发送到任何地方。需要登录，免费账号就可以用。

它看不到你的代码、截图和后台的隐私表单，所以就算一条问题都没查出来，也仍然可能被拒。
