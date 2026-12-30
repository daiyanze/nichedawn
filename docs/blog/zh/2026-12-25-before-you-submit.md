---
title: 提交 Chrome 插件之前，先检查这些
description: 哪些问题会让上传失败、哪些会被拒、哪些会拖慢审核，我们翻了谷歌自己的文档
---
插件写完了往 Chrome 应用商店一交，可能会碰上三种倒霉事：上传失败、审核被拒或者一直审不完。好在大部分原因在提交之前就能从文件里看出来。

下面这些都来自谷歌的文档，是我们 2026 年 12 月读到的版本，每条都附上了原页面。

## 连上传都过不去

这些都是清单（`manifest.json`）或者 zip 包的问题，大多很快就能改好。

- **还是 Manifest V2。** 商店现在只收 [Manifest V3](https://developer.chrome.com/docs/extensions/develop/migrate/manifest)。升级完经常会有旧字段忘了改：`browser_action` 现在叫 `action`，`background.scripts` 现在叫 `background.service_worker`，网站要写在 `host_permissions` 而不是 `permissions` 里。
- **清单里有注释。** Chrome 自己能读带注释的清单，所以在你电脑上一点事都没有。可是到了商店就可能会报[“Cannot parse the manifest”](https://developer.chrome.com/docs/webstore/prepare)。
- **清单放在了文件夹里。** 它必须在 zip 的最外层。多半是压缩的时候选了整个文件夹而不是里面的内容。
- **文字太长。** 名字最多 75 个字符，[简介](https://developer.chrome.com/docs/extensions/reference/manifest/description)最多 132 个。简介就是清单里的 `description`，只能写纯文字，不能有 HTML。
- **版本号不对。** 版本号是用点隔开的[一到四个整数](https://developer.chrome.com/docs/extensions/mv3/manifest/version)，比如 `1.0.2`。每次上传都得比上一次大，哪怕你只改了一个错字。
- **图标不对。** 必须有一张 [128 × 128](https://developer.chrome.com/docs/extensions/reference/manifest/icons) 的，要用 PNG，SVG 和 WebP 都不行。

名字和简介上传之后就不能在后台改了。写错一个字也得换个版本号重新打包，所以交之前多看两眼。

## 审核会因为什么拒掉你

谷歌在[排查页面](https://developer.chrome.com/docs/webstore/troubleshooting)上写了各种被拒的原因，而且每种都起了个代号。要是收到一封写着 Purple Potassium 的拒信，别以为自己回到了化学课上，它说的是你多要了权限。下面这些都可以自己先查一遍：

**要了用不到的权限**（Purple Potassium）。有两个权限经常是白要的：

- `tabs` 只用来读标签页的网址、标题和图标。打开、关闭、移动标签页都不需要它。
- 如果已经能访问所有网站，再加 `activeTab` 没有作用。

“以后可能用到”也不算理由，等真正用到的那个版本再加就好了。

**运行外部代码**（Blue Argon）。所有会运行的代码都要放在包里。从 CDN 引一个脚本或者把远程取来的字符串交给 `eval()` 都会被拒。从服务器取数据倒是没有问题。

**不能正常使用**（Yellow Magnesium）。审核的人会试用你交上去的那个包。少一个文件或者路径大小写不对，在你电脑上可能好好的，到他们那里就坏了。“我这里没问题啊”这句话在这儿可不好使。最好用一个干净的 Chrome 用户配置把准备提交的那个包装上，完整用一遍。

**商店页不完整**（Yellow Zinc）。介绍、图标和截图都要有，而且要和插件的实际功能一致。

**关键词重复**（Yellow Argon）。同一个词不自然地出现超过五次就[会算作垃圾关键词](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements)。列一长串网站名或者品牌名也算。

**没有隐私政策**（Purple Lithium）。只要处理用户数据就必须有。链接要填在后台专门的那一栏里，写在介绍里不算。

**用途不止一个**（Red Magnesium 等）。一个找优惠券的插件又顺手把新标签页给改了，那就该拆成两个。

## 为什么我的审了那么久

谷歌说大多数审核[几天内完成](https://developer.chrome.com/docs/webstore/review-process)，有的要几周。碰到下面这些会查得更细：

- 新开发者、新插件
- 能访问所有网站，或者要了敏感权限
- 代码很多，或者很难读懂
- 和上一版相比改动很大
- 以前被拒过或被警告过

新开发者这一条谁都没办法，总得有第一次。最好减的往往是网站权限，只用在几个网站上的话就把它们一个个写出来，用户点一下才工作的话用 `activeTab` 就行。

还没审过之前千万别先跟人说好哪天上线。等了三周以上还没有结果的话，谷歌建议去联系开发者支持。

## 真被拒了怎么办

先看拒信里写的是哪个代号，再去排查页面上找到对应的那一节，里面写了常见原因和改法。要是觉得审核的人搞错了可以在开发者后台申诉。

再次提交之前把上面这些都过一遍吧。被拒过一次之后审核可能会更久，来回折腾几趟谁都受不了。

## 懒得自己查的话

[上架检查](/app/mine/check)会帮你查其中的 {{draftRules}} 条规则。把清单贴进去它就会标出有问题的行并且附上谷歌的原页面。检查就在你的浏览器里进行，清单不会发送到任何地方。这个功能需要登录。

不过它看不到你的代码、截图和后台的隐私表单。所以就算一条问题都没查出来也还是有可能被拒，到时候可别来骂我们。
