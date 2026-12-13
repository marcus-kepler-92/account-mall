# 关键词策略与页面映射（2026-10-21）

> 市场：中文用户（简体为主，兼顾繁体 / 港台）· 搜索引擎：Google · 转化目标：下单购买
> 代码中的关键词池见 `lib/seo-keywords.ts`；原始证据见 `docs/seo-evidence/`。
> **最新一轮（2026-12-13）同行深度调研与冲第一规划见 `docs/seo-competitor-research-2026-12-13.md`。**

## 结论

0. **最大的问题不是关键词写法，而是几乎没有曝光。** Search Console 近 16 个月全站只有 208 次展示、17 次点击，平均排名 15.3。所以先解决收录和内容（服务端渲染描述、提交 sitemap、请求编入索引），再谈词序优化。
1. **首页**改为以「苹果ID购买」（KP 每月 1000–1万）开头。旧注释里"「苹果ID商城」是第一来源词、点击率约 25%"不成立：它在 KP 中每月只有 10–100 次搜索，在 GSC 中 16 个月共 15 次展示、3 次点击，近 3 个月只有 1 次展示。标题里保留「Apple ID商城」字样，继续兼顾这个词。
2. **各商品页**分别对应一个「{地区}Apple ID购买」交易词。目前商品页标题只是商品名（如「香港苹果商城账号 Apple ID HongKong」），**不含"购买"**。地区写法按数据选择：「美区」比「美国」高一个数量级，「台湾」比「台区」高一个数量级，港区/香港、日区/日本相当。
3. 小火箭类：独享页主打「小火箭账号购买」（KP 1000–1万），共享页主打「小火箭共享账号」（KP 1000–1万）。原先推荐的「已购小火箭Apple ID」在 KP 中没有数据，已降为副词。
4. 「美区Apple ID注册」每月 1000–1万次、同比 +900%，是最明确的教程页机会。注册、付款方式等信息型需求不要塞进商品页。

## 证据

原始数据：`docs/seo-evidence/keyword-planner-and-gsc-2026-10-21.md`、`docs/seo-evidence/autocomplete-2026-10-21.json`。

| 来源 | 观察 |
|---|---|
| Keyword Planner（所有位置，2025-10 至 2026-09） | 1000–1万：apple id购买、苹果id购买、美区apple id(购买)、美区id(购买)、美区苹果id、美区apple id注册、小火箭账号、小火箭共享账号、shadowrocket账号 |
| Keyword Planner | 100–1000：美国apple id、美区账号购买、香港apple id购买、港区apple id、日区apple id、日本苹果id、台湾apple id、海外apple id、苹果账号购买、免费apple id、美区礼品卡 |
| Keyword Planner | 10–100：苹果id商城、日本apple id购买、台区/韩区/韩国apple id、外区apple id购买、苹果礼品卡美国、临时id；无数据：临时apple id、已购小火箭id |
| Search Console（16 个月） | 共 17 个查询，展示最多的是 临时id（16）和 苹果id商城（15）；有点击的是 苹果id商城 3、苹果临时id 2、日本苹果id购买 2、日本id购买 1 |
| Search Console 网页 | 首页 78 次展示；免费号页面（新旧 URL 合计）70 次；日本页面（新旧 URL 合计）66 次。旧的带 ID 前缀的 URL 都已 308 跳到新地址 |
| Google 自动补全 | 「美区apple id」的第一个补全是「美区apple id购买」；香港、港区、日本、日区、台区、台湾都能补全出「…apple id购买」 |
| SERP「美区 / 香港 / 日本apple id购买」 | 交易型，前 10 名几乎都是小店商品页，标题模式为「XX Apple ID购买 + 独享 / 可改密 / 自动发货」 |
| SERP「美区礼品卡购买」 | 教程类页面 + SEAGM / Bitrefill 等大平台占主导，难度较高 |
| `site:voidlogins.com` | 只收录了 6 个页面 |

数据局限：这个 Ads 账号没有投放消费，KP 只给出粗略区间，而且会把近似写法合并统计（比如「美区id」和「美区apple id」可能落在同一个区间）。GSC 的量太小，只能当作方向参考。

## 页面映射与推荐值

在 **后台 → 商品 → 编辑 → 搜索引擎优化（SEO）** 中填写。标题末尾会自动追加「| 空域账号商城」。

| 商品 slug | 主关键词 | SEO 标题 | SEO 描述 |
|---|---|---|---|
| apple-id-us | 美区Apple ID购买 | 美区Apple ID购买（独享）- 美国苹果商城账号 | 美国Apple ID独享账号，美区App Store商城号，用于下载美区应用。付款后自动发货，7×24小时自助下单。本账号仅用于App下载，不适用于AI订阅。 |
| apple-id-hongkong | 香港Apple ID购买 | 香港Apple ID购买（港区独享）- 香港苹果账号 | 港区Apple ID独享账号，香港App Store商城号，用于下载港区应用。付款后自动发货，7×24小时自助下单。本账号仅用于App下载，不适用于AI订阅。 |
| apple-id-japan | 日本Apple ID购买 | 日本Apple ID购买（日区独享）- 可改密终身售后 | 日区Apple ID完全独享，可自行修改密码与邮箱，可正常下载日本区App、订阅与内购，享终身售后。付款后自动发货。 |
| apple-id-taiwan | 台湾Apple ID购买 | 台湾Apple ID购买（台区独享）- 可改密终身售后 | 台区Apple ID完全独享，可自行修改密码与邮箱，可正常下载台湾区App、订阅与内购，享终身售后。付款后自动发货。 |
| apple-id-korea | 韩国Apple ID购买 | 韩国Apple ID购买（韩区独享）- 可改密终身售后 | 韩区Apple ID完全独享，可自行修改密码与邮箱，可正常下载韩国区App、订阅与内购，享终身售后。付款后自动发货。 |
| apple-id-thailand | 泰国Apple ID购买 | 泰国Apple ID购买（泰区独享）- 可改密终身售后 | 泰区Apple ID完全独享，可自行修改密码与邮箱，可正常下载泰国区App、订阅与内购，享终身售后。付款后自动发货。 |
| apple-id-malaysia | 马来西亚Apple ID购买 | 马来西亚Apple ID购买（马区独享）- 可改密终身售后 | 马来西亚区Apple ID完全独享，可自行修改密码与邮箱，可正常下载马来西亚区App、订阅与内购，享终身售后。付款后自动发货。 |
| apple-id-england | 英国Apple ID购买 | 英国Apple ID购买（英区独享）- 可改密终身售后 | 英区Apple ID完全独享，可自行修改密码与邮箱，可正常下载英国区App、订阅与内购，享终身售后。付款后自动发货。 |
| apple-id-shadowrocket-us | 小火箭账号购买 | 小火箭账号购买（美区独享）- 已购Shadowrocket Apple ID | 美区独享Apple ID，已购买小火箭Shadowrocket，登录App Store即可直接下载，无需自行购买。适合短期使用，付款后自动发货并附登录操作指引。 |
| apple-id-shadowrocket | 小火箭共享账号 | 小火箭共享账号 - Shadowrocket共享美区Apple ID | 美区Apple ID临时共享账号，已购买小火箭Shadowrocket，登录App Store即可直接下载。账号未激活iCloud，付款后自动发货，即买即用。 |
| apple-gift-card-us | 美区礼品卡购买 | 美区礼品卡购买 - 美国Apple礼品卡 / App Store充值 | 美国Apple礼品卡，可为美区Apple ID充值，用于App Store应用、订阅、内购及Apple官网购物。人工发卡，工作时间内通常15分钟内处理。 |
| temporary-apple-id-random-region | 苹果临时ID | 苹果临时ID（共享·随机地区）- 临时Apple ID | 临时苹果ID共享号，随机地区、未激活iCloud，仅用于临时登录App Store下载应用。付款后自动发货；长期使用建议选择独享Apple ID。 |
| apple-id-free | 免费Apple ID | 免费Apple ID共享号 - 临时空白号 | 免费领取共享Apple ID临时空白号，仅用于临时登录App Store下载。共享账号请勿绑定双重认证，私自绑定导致锁机由使用者自行负责。 |

以上"可改密 / 终身售后 / 临时账号 / 不适用于AI订阅"等表述，均已于 2026-10-21 对照线上商品详情核实。

## 首页（已在代码中修改）

| 字段 | 修改前 | 修改后 |
|---|---|---|
| title | 苹果ID商城 \| 海外Apple ID购买 - 空域账号商城 | 苹果ID购买 \| 美区/港区/日区海外Apple ID商城 - 空域账号商城 |
| description | …下单后**24小时自动发货**… | 修正为「Apple ID付款后自动发货，7×24小时自助下单」；补充美国Apple礼品卡。礼品卡是人工发货，所以"自动发货"只限定在 Apple ID 上 |
| H1 | 苹果ID商城 · 海外Apple ID一站购买 | 苹果ID购买 · 海外Apple ID商城 |

## 需要在代码之外处理

1. **Vercel 环境变量 `SITE_DESCRIPTION`**：线上值是「台区, 韩区, 成品号, 手工注册, 小火箭Shadowrocket, 已激活iCloud」，这是一串堆砌的关键词。它会作为所有没有单独设置描述的页面（订单查询、协议页）的 meta description，也会写进 Organization 结构化数据。建议删除这个变量（改用代码默认值），或者改成一句通顺的介绍。
2. 部署后在 Search Console 提交 sitemap，并对首页和商品页逐个「请求编入索引」（目前只收录了 6 页）。
3. 上线约 4–8 周后重新导出 GSC 数据，对照本文档复核标题效果。

## 复盘（2026-11-13，上线约 3 周）

原始数据：`docs/seo-evidence/gsc-and-live-audit-2026-11-13.md`。

**方向是对的，但量仍然极小，还不能据此评价单个标题的好坏。**

| 观察 | 数据 |
|---|---|
| 展示量上升 | 近 28 天 78 次展示 / 3 次点击，此前 28 天 28 / 1 |
| 查询词换成了目标交易词 | 16 个查询几乎全是「香港 / 韩国 / 日本 / 美区 …id购买」，此前 28 天这些词展示为 0；10 月前的主力词「临时id」「苹果id商城」基本消失 |
| 收录翻倍 | 已编入索引 6 → 13 页 |
| 教程栏目起效快 | 11-07 发布，3 天内 5 篇中 4 篇已有展示；「apple id地区区别」排第 3 |
| **7 个商品页从未被抓取** | 台湾、英国、马来西亚、泰国、小火箭共享、礼品卡、临时ID 均为「已发现 - 尚未编入索引」，占 12 个商品的一多半，其中小火箭共享（KP 1000–1万）和台湾（100–1000）是有量的词 |
| 「苹果id」写法排名明显差于「apple id / id」写法 | 香港苹果id购买 26.7 vs 香港id购买 9.0；日本苹果id购买 30 vs 日本apple id购买 10（样本各只有 1–3 次展示，仅作方向参考） |
| 「小火箭账号购买」没有落地页 | 上表映射的 `apple-id-shadowrocket-us` 线上是 404（商品不存在或未上架） |

### 本轮已在代码中修改

1. **商品页互链**：商品详情页新增「其他地区与商品」，列出其余在售商品。此前商品页只链接到教程，全站指向每个商品的内部链接只有首页一处。
2. **首页教程入口**：首页商品列表下方新增「Apple ID 使用教程」，直接链接到最新 6 篇文章（此前首页只有导航里的 /guides 一个入口）。

### 需要在代码之外处理

1. **对 7 个未抓取的商品页逐个「请求编入索引」**（Search Console → 网址检查），优先 `apple-id-shadowrocket`、`apple-id-taiwan`、`apple-gift-card-us`。
2. **小火箭独享商品**：如果还打算卖，上架并使用 slug `apple-id-shadowrocket-us`；如果不卖了，把共享页的 SEO 标题改成同时覆盖两个词，例如「小火箭账号购买 - Shadowrocket共享美区Apple ID」。
3. **标题里补上「苹果ID」写法**（后台 → 商品 → SEO 标题），只改副标题部分，主关键词不动：

   | 商品 slug | 现标题 | 建议 |
   |---|---|---|
   | apple-id-hongkong | 香港Apple ID购买（港区独享）- 香港苹果账号 | 香港Apple ID购买（港区独享）- 香港苹果ID |
   | apple-id-us | 美区Apple ID购买（独享）- 美国苹果商城账号 | 美区Apple ID购买（独享）- 美国苹果ID账号 |
   | apple-id-japan | 日本Apple ID购买（日区独享）- 可改密终身售后 | 日本Apple ID购买（日区独享）- 日本苹果ID可改密 |
   | apple-id-korea | 韩国Apple ID购买（韩区独享）- 可改密终身售后 | 韩国Apple ID购买（韩区独享）- 韩国苹果ID可改密 |

4. 商品名（即页面 H1）目前是「美国苹果商城账号 Apple ID US（热门）」这类写法，不含「美区」「购买」。是否改名属于经营决定，这里只记录。
5. 下次复盘：2026-12 中旬。届时重点看 7 个商品页是否已收录，以及韩国 / 香港 / 日本三个页面的排名是否进入前 10。

## 同行对照（2026-11-13）

原始数据：`docs/seo-evidence/serp-competitors-2026-11-13.md`。要回答的问题：我们和同行是不是在抢同一批词。

**结论：大部分词是同一批，差距不在选词；只有「小火箭共享账号」对错了意图，另缺一类词。**

| 观察 | 数据 |
|---|---|
| 目标词前排是同一批发卡小店 | 10 个词的前 9 条反复是 kxsw、duoduo.uno、guowaiid、reegifts、evvcv、accountboy、xiaohaoduo，标题写法与我们一致（「美区Apple ID购买」「苹果ID购买」） |
| 排在前面的页面并不更好 | 多个词排第 1 的 kxsw：商品页无 H1、首页无 description、正文约 1000 字、无结构化数据 |
| 10 个词的前 9 条都没有我们 | GSC 同期排名 7–27，每词 1–6 次展示 |
| 「小火箭共享账号」意图不符 | 前 9 条全是免费共享 / 分享页面，没有卖号的；卖号同行抢的是「小火箭账号购买」「已购小火箭」「租用」 |
| 同行在用、我们没写的词 | 苹果账号购买、国外ID购买、苹果id批发；属性词 带密保、成品号、已开通 / 未开通 iCloud |
| 站外入口（观察） | 前 10 里反复出现 sites.google.com 落地页、github「购买指南」仓库、X 文章、YouTube 视频；同行外链数量未核实 |

推断：选词相同、页面不差却排不上，剩下的差距是站点权重和站外入口。

### 本轮已在代码中修改

首页 description 与 H1 下副标题补上「苹果账号购买」「国外ID」写法（`lib/seo-keywords.ts`、`lib/config.ts` 默认值）。「批发」没有写：是否接批发单尚未确认，确认接单后再加。

| 字段 | 修改后 |
|---|---|
| description | 空域账号商城提供苹果ID、苹果账号购买：美区、港区、日区、台湾、韩国等国外ID，独享与共享的海外Apple ID均有，另有已购小火箭Shadowrocket账号和美国Apple礼品卡。Apple ID付款后自动发货，7×24小时自助下单。 |
| 副标题 | 美区/港区/日区/台区/韩区国外ID，独享与共享苹果账号、已购小火箭Shadowrocket账号、美国Apple礼品卡，Apple ID付款后自动发货。 |

注意：如果 Vercel 上设置了 `SITE_DESCRIPTION` / `SITE_SUBTITLE` 环境变量，订单查询等页面仍会用环境变量的值；首页用的是代码里的固定文案，不受影响。

### 已在后台修改（2026-11-13，只改 SEO 字段，线上 HTML 已核对）

小火箭独享商品已于 2026-11-13 以 slug `apple-id-shadowrocket-us` 上架，「小火箭账号购买」由它承接，所以共享页没有改成同一个主词，而是在原词上加「购买」：

| 商品 slug | 字段 | 修改前 | 修改后 |
|---|---|---|---|
| apple-id-shadowrocket | SEO 标题 | 小火箭共享账号 - Shadowrocket共享美区Apple ID | 小火箭共享账号购买（临时）- Shadowrocket共享美区Apple ID |
| apple-id-shadowrocket-us | SEO 描述 | 美区独享Apple ID，已购买小火箭… | 美区独享Apple ID成品号，带密保，已购买小火箭… |
| apple-id-us、apple-id-hongkong | SEO 描述 | …Apple ID独享账号，… | …Apple ID独享账号，带密保可改密，… |
| 台湾 / 日本 / 韩国 / 泰国 / 马来西亚 / 英国 | SEO 描述 | …完全独享，可自行修改密码与邮箱… | …完全独享，带密保，可自行修改密码与邮箱… |

依据：独享商品详情页的账号信息格式含三条密保，并写明可自改密码与密保；「成品号」是小火箭独享商品在后台的标签。「已开通 iCloud」没有写，未核实。

### 搜索结果展示修正（2026-11-18）

起因：Google 上韩国商品页的结果显示为标题「韩国苹果账号Apple ID Korea - 空域账号商城」、摘要「¥42.00 仅剩1件，手慢无！自动发货，付款后秒到…」、价格「JP¥42」。SEO 标题、meta 描述都没被采用，币种被显示成日元。富媒体搜索结果测试显示该页产品摘要 / 商家信息 / 路径三项结构化数据均有效（`priceCurrency: CNY`），所以币种不是标注错误，Google 显示成日元的原因未查明。

| 改动 | 内容 |
|---|---|
| 代码：H1 下显示卖点 | 商品页 H1 下方渲染后台的 SEO 描述，让卖点成为 H1 之后的第一段文字 |
| 代码：价格标注币种 | 商品页主价格后加「人民币」小字（能否改变 Google 的显示未验证） |
| 后台：商品名（即 H1） | 10 个商品改名，把目标词放进商品名，见下表 |

| slug | 原商品名 | 新商品名 |
|---|---|---|
| apple-id-us | 美国苹果商城账号 Apple ID US（热门） | 美区Apple ID独享账号 · 美国苹果商城号（热门） |
| apple-id-hongkong | 香港苹果商城账号 Apple ID HongKong | 香港Apple ID独享账号 · 港区苹果商城号 |
| apple-id-taiwan | 台湾苹果商城账号 Apple id Taiwan | 台湾Apple ID独享账号 · 台区苹果商城号 |
| apple-id-japan | 日本苹果商城账号 Apple ID Japan | 日本Apple ID独享账号 · 日区苹果商城号 |
| apple-id-korea | 韩国苹果账号 Apple ID Korea | 韩国Apple ID独享账号 · 韩区苹果账号 |
| apple-id-thailand | 泰国苹果账号 Apple ID Thailand | 泰国Apple ID独享账号 · 泰区苹果账号 |
| apple-id-malaysia | 马来西亚苹果账号 Apple ID Malaysia | 马来西亚Apple ID独享账号 · 马区苹果账号 |
| apple-id-england | 英国苹果账号 Apple ID England | 英国Apple ID独享账号 · 英区苹果账号 |
| apple-id-shadowrocket | 美区商城账号 Apple ID · 已购小火箭（临时共享） | 小火箭共享账号 · 已购Shadowrocket美区Apple ID（临时） |
| apple-id-shadowrocket-us | 美区商城账号 Apple ID 独享· 已购小火箭 | 小火箭独享账号 · 已购Shadowrocket美区Apple ID |

免费号、临时空白号、礼品卡三个商品名没有改。

### 需要在代码之外处理

1. **站外入口**：GitHub 教程仓库、X / YouTube 内容，链接回站内教程页。这是目前最大的缺口。

## 后续可做（未在本次范围内）

- 教程页：第一批 5 篇已于 2026-11-07 发布（见 `docs/guide-drafts/`）。还没写的：付款方式 / 绑定 PayPal、订阅 ChatGPT、账号被禁用 / 锁定。
- 首页首字节耗时 2.6–4 秒（因读取 `searchParams` 而整页动态渲染、不可缓存），可能拖慢抓取；要改需把 `?tag=` 筛选挪到客户端或独立路由。
- 标签落地页：目前 `/?tag=` 的 canonical 指向首页，无法独立排名；如果要做「独享Apple ID」「共享Apple ID」等分类词，需要建 `/tags/[slug]` 页面。
