# Search Console、实时 SERP、同行页面原始数据（2026-12-13 读取）

对照基线：`gsc-and-live-audit-2026-11-13.md`、`serp-competitors-2026-11-13.md`。

## 一、Search Console（sc-domain:voidlogins.com，网页搜索，近 28 天 = 2026-11-14 至 2026-12-11）

| 指标 | 近 28 天 | 上次复盘（10-14 至 11-10） |
|---|---|---|
| 点击 | 101 | 3 |
| 展示 | 1,410 | 78 |
| 点击率 | 7.2% | 3.8% |
| 平均排名 | 9.7 | 12.8 |

共 109 个查询。展示 ≥ 5 的查询：

| 查询 | 点击 | 展示 | 点击率 | 排名 |
|---|---:|---:|---:|---:|
| 美区苹果id购买独享 | 14 | 208 | 6.7% | 6.3 |
| 香港苹果id购买 | 4 | 66 | 6.1% | 8.0 |
| 香港id购买 | 2 | 37 | 5.4% | 8.6 |
| 美区账号购买 | 5 | 31 | 16.1% | 8.7 |
| 美区id购买 | 0 | 30 | 0% | 10.4 |
| 日区apple id购买 | 3 | 28 | 10.7% | 5.7 |
| 美国苹果id购买 | 3 | 28 | 10.7% | 8.5 |
| 港区apple id购买 | 0 | 23 | 0% | 7.0 |
| 香港苹果id | 2 | 13 | 15.4% | 18.2 |
| 日本苹果id购买 | 1 | 12 | 8.3% | 9.5 |
| 香港apple id购买 | 1 | 11 | 9.1% | 8.1 |
| 日本apple id购买 | 0 | 11 | 0% | 5.6 |
| 美区apple id购买 | 2 | 9 | 22.2% | 11.2 |
| 苹果美区id购买 | 0 | 9 | 0% | 8.7 |
| 香港苹果账号 | 2 | 8 | 25% | 13.1 |
| ios 美 区 账号 购买 | 0 | 8 | 0% | 8.5 |
| 韩国苹果id购买 | 1 | 7 | 14.3% | 7.3 |
| apple id 美国 购买 / 美国apple id购买 | 0 | 7 / 7 | 0% | 9.1 |
| 苹果美区账号购买 | 1 | 6 | 16.7% | 9.2 |
| 苹果香港id购买 / 日本id购买 / 美区苹果id购买 / 美区苹果账号购买 / 美国id购买 | 0 | 各 6 | 0% | 7.3 / 7.7 / 7.8 / 8.5 / 11.0 |
| 港区id / 香港id苹果 | 1 / 0 | 5 / 5 | — | 10.2 / 13.6 |

其余展示 1–4 次的查询值得注意的：港区苹果id购买（4 展示，排名 4.2）、台区apple id购买（4，8.5）、苹果id商城（4，12.0）、美区id小火箭购买（2，20.5）、美区礼品卡（2，43.0）、shadowrocket 共享账号（2，78.5）、美区苹果id注册教程（1，32.0）、免费美区apple id登录（1，112）。**没有一次品牌词查询**（空域 / voidlogins）。

### 网页（近 28 天）

| 网页 | 点击 | 展示 | 点击率 | 排名 |
|---|---:|---:|---:|---:|
| /products/apple-id-us | 38 | 524 | 7.3% | 8.1 |
| /products/apple-id-hongkong | 24 | 332 | 7.2% | 9.6 |
| /guides/which-region-apple-id | 3 | 146 | 2.1% | 9.8 |
| /products/apple-id-japan | 8 | 126 | 6.3% | 7.4 |
| /guides/shadowrocket-apple-id | 4 | 86 | 4.7% | 13.5 |
| / | 11 | 65 | 16.9% | 9.4 |
| /products/apple-id-free | 7 | 46 | 15.2% | 17.6 |
| /guides/redeem-us-apple-gift-card | 0 | 46 | 0% | 20.0 |
| /products/apple-id-korea | 6 | 42 | 14.3% | 7.7 |
| /orders/lookup | 0 | 3 | 0% | 33.0 |

### 国家 / 设备

中国 879 展示（59 点击）、中国香港 242（19）、美国 90（9）、日本 50、台湾 49、新加坡 26、韩国 12。移动 823 / 桌面 572 / 平板 13 次展示。

### 网页索引编制

已编入索引 **13**（与 11-13 相同）· 未编入索引 21：

| 原因 | 网页数 |
|---|---:|
| 网页会自动重定向 | 8 |
| 已发现 - 尚未编入索引 | 8 |
| 备用网页（有适当的规范标记） | 2 |
| 已抓取 - 尚未编入索引 | 2（opengraph-image、favicon，无需处理） |
| 未找到 (404) | 1 |

「已发现 - 尚未编入索引」的 8 个网址，上次抓取日期全部为「不适用」（Google 从未抓取）：apple-gift-card-us、apple-id-england、apple-id-malaysia、apple-id-shadowrocket、apple-id-shadowrocket-us、apple-id-taiwan、apple-id-thailand、temporary-apple-id-random-region。这 8 页都在 sitemap 里，首页服务端 HTML 里也各有一条链接。

同日逐个网址检查：apple-id-shadowrocket、apple-gift-card-us 显示「网址已收录到 Google」（索引报告滞后）；其余 6 页显示「网址尚未收录到 Google」，已逐个请求编入索引，均返回「已请求编入索引」。

### 抓取统计（近 90 天）

抓取请求 1,160 次，平均响应 223 ms，托管无问题。按目的：刷新 99%、**发现 1%**。按文件类型：JavaScript 65%、HTML 12%。按 Googlebot：网页资源加载 75%、智能手机 11%、桌面 10%。

## 二、实时 SERP（2026-12-13）

设置：google.com，`hl=zh-CN&pws=0`，已登录的桌面 Chrome，Google 页脚显示位置为「美国（根据 IP 推断）」。我们的真实用户 62% 在中国大陆（经代理），排名会不同；我们自己的排名以 GSC 为准。每个词记录自然结果前 8–10 条，AIO = 出现 AI 概览，PAA = 出现「相关问题」。

| 查询 | 特征 | 前排（按顺序） |
|---|---|---|
| 美区苹果id购买独享 | AIO | duoduo.uno/buy/4、YouTube 实测视频、buy.evvcv.com、appsir.shop、meiquid.com（免费共享）、appidsign.com/buy/1、guowaiid.com、idinshop.com/buy/5、github topics |
| 美区apple id购买 | AIO | **shop.kxsw.org/buy/4**、duoduo.uno/buy/4、github bannedbook 教程、buy.evvcv.com、YouTube、meiquid.com、locate.apple.com 寄生垃圾页、support.apple.com、x.com |
| 苹果id购买 | — | **kxsw/buy/4**、xiaohaoduo、guowaiid、evvcv、duoduo、accountboy、YouTube、support.apple.com、svip.chat |
| apple id购买 | AIO | **kxsw/buy/4**、guowaiid、xiaohaoduo、locate.apple.com 寄生页 ×2、duoduo、github、accountboy、svip.chat |
| 香港苹果id购买 | AIO | **kxsw/buy/5**、duoduo/buy/5、appsir、guowaiid、xiaohaoduo、linkedin 寄生页、x.com、sites.google.com 门页、support.apple.com |
| 港区apple id购买 | AIO | **kxsw/buy/5**、duoduo/buy/5、appsir、guowaiid、x.com、ssad.shop/buy/8、sites.google.com 门页、kxsw 首页、yuanleichaofan.cn/buy/8 |
| 日区apple id购买 | AIO | **kxsw/buy/10**、appsir、duoduo/buy/japan、github mtlsy39/japan-apple-id、sites.google.com 门页、huohuo.icu、support.apple.com、humkt |
| 韩国苹果id购买 | AIO | **kxsw/buy/14**、duoduo/buy/korea、id339.com、sorryios.vip、sites.google.com 门页、evvcv/buy/1018、yuanleichaofan.cn、guowaiid/buy/8、YouTube |
| 台湾apple id购买 | PAA | **kxsw/buy/13**、duoduo/buy/28、locate.apple.com 寄生页、sites.google.com 门页、dddqq.com、appleid5.com、guowaiid、xiaohaoduo、guowaiapp.com |
| 美区账号购买 | AIO | **kxsw/buy/4**、duoduo/buy/4、evvcv、github bannedbook、appsir、meiquid.com、YouTube、guowaiid、accountboy |
| 小火箭账号购买 | AIO | appsir（租用共享）、evvcv/buy/1（租用一次）、duoduo/buy/1（已购独享）、ididduo.com、trumpyun1.com（免费共享）、evvcv 首页、v2rayssr.com、xiaohaoduo/buy/15、misumi 寄生页 |
| 国外id购买 | AIO | guowaiid、duoduo、axinid.com、xiaohaoduo、appleidi.com、appsir、accountboy、evvcv、meiquid.com |
| 美区礼品卡购买 | AIO PAA | apple.com、pockyt.io、paypal.com、x.com 教程、腾讯云开发者文章、egifter.com、apple.com、nodeseek 帖子 |
| 美区apple id注册 | AIO | support.apple.com、sealvpnapp.com 博客、github 注册指南仓库、飞书文档、shadowsockshelp.github.io、x.com 文章、segmentfault、bilibili |
| 免费apple id | — | meiquid.com、github apple-id-free、feiji-help.github.io、ccbaohe.com、support.apple.com、appuploader.net、sourceforge、ermao.net |

在 11 个交易词里，kxsw 排第 1 的有 9 个；duoduo 进前 3 的有 10 个。voidlogins 在这个位置的前 9–10 条里一次都没出现。

### AI 概览内容（查询「美区apple id购买」，展开后）

先建议「自己免费注册美区 Apple ID」，然后写「如果确实想购买现成账号，可以参考 **数卡杂货铺美区账号** 这类独享账号渠道」，并列出购买注意事项（选独享、改密改密保、只登 App Store、查订阅余额）。引用来源：数卡杂货铺 /buy/4、GitHub bannedbook 教程、多多有货 /buy/4（摘要里显示「已售316972+ · ¥6.5」）、少数派注册指南。

## 三、同行页面（服务端 HTML，curl，2026-12-13）

| 页面 | title | H1 | 正文汉字 | 结构化数据 | 价格 / 社会证明 |
|---|---|---|---:|---|---|
| shop.kxsw.org/buy/4 | Apple ID 美区账号 (独享) \| 数卡杂货铺 | 无（商品名是 h3） | 709 | 无 | ¥12（另一档 ¥15）、库存(187) |
| shop.kxsw.org/ | 首页 \| 数卡杂货铺 | 无 | 402 | 无；无 description | 54 张图全部无 alt |
| duoduo.uno/buy/4 | 美区Apple id \| 带密保可改密 \| 独享 - 多多有货 | 无 | 1,153 | Product、AggregateRating | ¥6.5、已售 334751+ |
| duoduo.uno/ | 多多有货 | 无 | 918 | 无 | 美区类商品大量 ¥6.5 |
| buy.evvcv.com/ | 首页 \| EV小卖铺 - 苹果美区ID、小火箭账号、海外账号自动发货 | EV小卖铺 | 952 | Organization、WebSite | — |
| guowaiid.com/ | 国外ID购买_苹果id批发网_苹果id购买平台 | 同 title | 1,669 | 无 | 139 个站内链接 |
| **voidlogins.com/products/apple-id-us** | 美区Apple ID购买（独享）- 美国苹果商城账号 \| 空域账号商城 | 美区Apple ID独享账号 · 美国苹果商城号（热门） | 1,471 | Product、Offer、MerchantReturnPolicy、OfferShippingDetails、BreadcrumbList、Organization、WebSite | ¥42；无销量、无评价 |
| **voidlogins.com/** | 苹果ID购买 \| 美区/港区/日区海外Apple ID商城 - 空域账号商城 | 苹果ID购买 · 海外Apple ID商城 | 1,215 | Organization、WebSite | — |

我们其他商品价格（JSON-LD）：香港 / 日本 / 韩国 / 台湾 ¥42，小火箭独享 ¥62，小火箭共享 ¥24。

appsir.shop 返回 403（Cloudflare），未读到页面。

## 四、域名年龄与站外提及

| 域名 | 注册日期（RDAP） | Wayback 最早快照 |
|---|---|---|
| **voidlogins.com** | **2026-02-26** | 无 |
| kxsw.org | 2017-03-10 | 2011-05-10（早于当前注册，可能是前任持有人） |
| duoduo.uno | 2023-08-16 | 2024-04-23 |
| evvcv.com | 2021-12-01 | 2022-06-17 |
| guowaiid.com | 2022-04-01 | 2022-04-08 |
| xiaohaoduo.com | 2023-08-08 | 2024-04-14 |
| appsir.shop | 2022-01-11 | 2022-03-11 |
| reegifts.com | 2025-12-16 | 2014-12-18（同上，可能是前任持有人） |

Google 查询站外提及（同一设置）：

- `"kxsw.org" -site:kxsw.org`：gridinsoft 安全评测、idigest.app 的「美区账号获取方法」PDF、x.com 推文、megahit 流量榜、hypestat 等。
- `"voidlogins" -site:voidlogins.com`：**找不到任何结果**。
- `site:shop.kxsw.org`：第一页 10 条全是 /buy/N 商品页。

外链数量未核实（没有 Ahrefs / Similarweb 授权）。

## 五、Google 自动补全

原始 JSON：`autocomplete-2026-12-13.json`（`hl=zh-CN`）。与购买相关、此前没记录的补全：

- 美区苹果id购买 → **独享**、小火箭
- 美区id购买 → **chatgpt**
- 苹果id购买 → 网站、小火箭、香港、中国、**便宜**
- 香港苹果id → 注册、**地址 / 注册地址**、充值、登录、能否下载 tiktok
- 日本苹果id → 注册、分享、出售；台湾苹果id → 注册、地址
- 已购小火箭 → id、免费共享id、(shadowrocket) apple id
- 美区apple id → 登录、绑定国内信用卡、**被禁用**、**付款方式被拒绝**、虚拟信用卡、礼品卡、注册2026
- 苹果礼品卡 → 购买、充值、怎么兑换、怎么用、**订阅chatgpt**、**充值gpt**、怎么买
- 外区id → 注册、购买
