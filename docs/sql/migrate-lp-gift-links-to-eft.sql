-- ============================================================================
-- 清单页LP v2(eft): 产品跳转链接从 clickflare 格式迁移到 EFT 格式
--
-- 背景: v6(clickflare) 时代正文内链/ link 字段存的是 https://eco.tsavros.com/cf/click/N,
--       页面 Goto() 只取序号 N 路由到隐藏锚点, 域名从未被真正访问, 所以功能上一直能用。
--       但 v6 已停投, 后台显示的地址与实际跳转(s3.rapidsupplys.com/e/click/N)不一致,
--       无法从后台看出产品对应哪个 EFT 短链 → 统一改成 EFT 格式, 让后台成为唯一真相来源。
--
-- 影响表: lp_gift_products(清单页LP v2(eft) 产品表; v1(eft) 用 lp_gift7_products, 不在本次范围)
-- 页面兼容: v2 index.html 的 Goto() 正则 /\/(?:cf|e)\/click\/(\d+)/ 两种格式都按序号路由,
--           迁移前后点击行为不变; 后端对 link 字段原样透传, 无格式校验。
-- 兼容 MySQL 5.7(线上): 仅用 REPLACE / LIKE, 不用 8.0 才有的 REGEXP_REPLACE。
--
-- 执行顺序: 先跑第 1 步预览 → 确认无误后跑第 2 步 → 第 3 步验证两个 remaining 都为 0。
-- ============================================================================


-- ===== 第 1 步: 预览(只读, 不改数据) =====
-- 列出将被修改的行: link 改前/改后, 以及正文里命中了几处
SELECT id,
       LEFT(title, 40)                                                          AS title,
       link                                                                      AS link_before,
       REPLACE(link, 'https://eco.tsavros.com/cf/click/', 'https://s3.rapidsupplys.com/e/click/') AS link_after,
       (LENGTH(content) - LENGTH(REPLACE(content, 'https://eco.tsavros.com/cf/click/', '')))
         / LENGTH('https://eco.tsavros.com/cf/click/')                          AS content_hits
FROM lp_gift_products
WHERE link    LIKE '%eco.tsavros.com/cf/click/%'
   OR content LIKE '%eco.tsavros.com/cf/click/%'
ORDER BY id;


-- ===== 第 2 步: 执行迁移(单表单语句, 原子) =====
-- link 字段 + content 正文内链 一起替换前缀; 序号 N 原样保留
UPDATE lp_gift_products
SET link    = REPLACE(link,    'https://eco.tsavros.com/cf/click/', 'https://s3.rapidsupplys.com/e/click/'),
    content = REPLACE(content, 'https://eco.tsavros.com/cf/click/', 'https://s3.rapidsupplys.com/e/click/')
WHERE link    LIKE '%eco.tsavros.com/cf/click/%'
   OR content LIKE '%eco.tsavros.com/cf/click/%';


-- ===== 第 3 步: 验证 =====
-- 期望: link_remaining_cf = 0, content_remaining_cf = 0(任何域名下的 /cf/click/ 都不该再出现;
--       若不为 0, 说明还有别的 cf 域名, 按第 2 步的写法再补一条对应域名的 REPLACE)
SELECT SUM(link    LIKE '%/cf/click/%')                 AS link_remaining_cf,
       SUM(content LIKE '%/cf/click/%')                 AS content_remaining_cf,
       SUM(link    LIKE '%s3.rapidsupplys.com/e/click/%') AS link_now_eft,
       COUNT(*)                                         AS total_rows
FROM lp_gift_products;


-- ===== 迁移后需人工核对(不在本脚本内自动改, 涉及投放意图) =====
-- 以下 3 个产品的"正文内链序号"与"自己的 link 序号"不一致, 用户点正文文字会跳到别的 offer。
-- 迁移只换域名前缀、不改序号, 不一致会原样保留; 若非刻意交叉推荐, 请在后台改正正文内链:
--   「My Husband Shovels at 6 A.M.…」        link=N5  , 正文内链=N23
--   「My Mother-in-Law Watched TV…」         link=N6  , 正文内链=N24
--   「My Mom Cooks Thanksgiving…」           link=N19 , 正文内链=N9
-- 另: 正文里 2 处纯 <a href="https://s3.rapidsupplys.com/e/click/23|24">(非 Goto() 形式)
--     是编辑器旧转换规则只认 /cf/click/ 造成的; 规则已修(gift-html.js),
--     在后台打开这两个产品、不改内容直接保存, 即自动规范成 Goto() 形式。
