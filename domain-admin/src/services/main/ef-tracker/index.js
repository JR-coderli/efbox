import axios from 'axios'
import hyRequest from '@/services/request'

// ef-tracker 数据来自外部系统的 query 只读接口，不经过 domain-admin 后端，这里单独创建 axios 实例。
// host 统一：https://s3.rapidsupplys.com
const QUERY_API_URL = 'https://s3.rapidsupplys.com'

const queryRequest = axios.create({
  baseURL: QUERY_API_URL,
  timeout: 15000
})

// 通用 GET：所有参数都是可选的（page/size/keyword/tz/date/start/end + 各表精确过滤）。
// 返回统一信封：{ total, page, size, pages, count, tz, list }
function query(path, params = {}) {
  return queryRequest
    .get(path, { params })
    .then((res) => res.data)
    .catch((err) => Promise.reject(err))
}

// conversions 表的字段名是 Go 结构体字段名（首字母大写驼峰），与其它表不一致。
// 这里映射成小写蛇形，保持页面渲染逻辑统一。
function normalizeConversion(item) {
  // with_names=true 时返回的名称映射；此表字段是大写驼峰，key 兼容大小写
  const rawNames = item.Names || item.names
  return {
    id: item.ID,
    system_click_id: item.SystemClickID,
    media_click_id: item.MediaClickID,
    mid: item.MID,
    tid: item.TID,
    payout: item.Payout,
    // 广告主订单号(2026-12-25 加): /cb?txid= 带来的订单号, gin 1.0.186 起落库。
    // 只有 Sales 类型有(Lead 不写转化表), 老数据为 null。
    txid: item.TxID,
    should_postback: item.ShouldPostback,
    block_reason: item.BlockReason, // 扣量原因代码(如 dedup/qdf_count); 未扣量为空
    block_note: item.BlockNote,     // 扣量中文说明(命中哪条规则)
    media_postback_url: item.MediaPostbackURL,
    http_status_code: item.HTTPStatusCode,
    response_body: item.ResponseBody,
    created_at: item.CreatedAt,
    posted_at: item.PostedAt,
    path_code: item.PathCode || item.path_code || '', // 2026-11-24 加: with_names 返回的投放 code
    names: rawNames
      ? {
          media: rawNames.media ?? rawNames.Media ?? '',
          tracker: rawNames.tracker ?? rawNames.Tracker ?? '',
          offer: rawNames.offer ?? rawNames.Offer ?? '',
          advertiser: rawNames.advertiser ?? rawNames.Advertiser ?? ''
        }
      : null
  }
}

// 1. 媒体/系统点击 —— system_clicks
export function getClicks(params = {}) {
  return query('/query/clicks', params)
}

// 2. 系统错误日志 —— system_error_logs
export function getErrorLogs(params = {}) {
  return query('/query/error-logs', params)
}

// 批量硬删除错误日志（POST /error-logs/delete，删了不可恢复）
// ids: number[]  →  返回 { deleted: number }（实际删除行数；不存在的 id 不影响计数）
export function deleteErrorLogs(ids = []) {
  return queryRequest.post('/error-logs/delete', { ids }).then((res) => res.data)
}

// 3. LP → Offer 点击 —— system_lp_clicks
export function getLpClicks(params = {}) {
  return query('/query/lp-clicks', params)
}

// 4. LP 着陆流水 —— system_lp_visit_logs
export function getLpVisitLogs(params = {}) {
  return query('/query/lp-visit-logs', params)
}

// 5. 转化/媒体回传 —— system_conversions（字段名归一化）
export async function getConversions(params = {}) {
  const res = await query('/query/conversions', params)
  if (res && Array.isArray(res.list)) {
    res.list = res.list.map(normalizeConversion)
  }
  return res
}

// 6. 落地页 LP —— ab_landers
export function getLanders(params = {}) {
  return query('/query/landers', params)
}

// 6.5 投放 code 快捷选项 —— /query/path-codes(2026-11-11, 后台 code 列筛选框)
// params: { limit(默认5上限50), kw(code模糊搜索, 传入=全量模糊模式), tz }
// 返回 { tz, count, list: [{ code, created_at }] }——按创建时间倒序
export function getRecentPathCodes(params = {}) {
  return query('/query/path-codes', params)
}

// 6.7 实体名称模糊建议 —— /query/entity-suggest(2026-12-02, 媒体点击页 Tracker/Offer/Lander_name 列表头搜索框)
// params: { type(必填 tracker|offer|lander), kw(name 包含, 空=最近创建), limit(默认20上限50) }
// 返回 { type, count, list: [{ id, name }] }——点选后前端按 id 走 tid/oid/lid 精确过滤
export function getEntitySuggest(params = {}) {
  return query('/query/entity-suggest', params)
}

// 6.6 tracker 一键总览 —— /query/tracker-overview(2026-11-20, 日志页「图表」tab)
// 输入投放 code 一次返回全部: paths[](条件组按id升序在前+保底组殿后: 条件配置/LP/Offer池/形态/
// 老用户开关/counts{clicks,reached_lp,lp_click,converted,sent,deducted,lead_sent})、
// errors{total, by_code:TOP20}、conversions{total,sent,deducted,pending,revenue,by_offer:TOP10}
// params: code 必填; start/end 或 date; tz。code 不存在返回 404 {error}。
// timeout 30s: 2026-11-24 后端已优化(EXISTS→JOIN 预聚合, 3倍提速), 30s 兜底防御大 code
export function getTrackerOverview(params = {}) {
  return queryRequest
    .get('/query/tracker-overview', { params, timeout: 30000 })
    .then((res) => res.data)
    .catch((err) => Promise.reject(err))
}

// 7. 单维度分组聚合报表 —— /query/stats/group(2026-09-03 上线,替代已废弃的 /query/stats/breakdown)
// params: by(必填,本次分组维度,如 lander)、range|start/end、tz、
//         以及下钻过滤(已展开的上层维度传具体值,如 lander=10、date=2026-09-03)
// 无分页,一次返回全部分组(>1000 组只返前 1000 并带 truncated:true);相同参数有 60s 进程缓存
// 返回 { tz, dim, filters, count, list, totals }；list[].{ key, name, tk_clicks, tk_u_clicks, lp_clicks,
//        lp_u_clicks, lp_visits, lp_u_visits, conversions, conversions_deducted, conversions_sent,
//        cost, revenue, profit }
export function getStatsGroup(params = {}) {
  return query('/query/stats/group', params)
}

// 8. 时间桶点击量统计 —— /query/stats/timeline（排查负载告警用）
// params: bucket(1m/2m/5m默认/10m/15m/30m/1h)、start/end 或 date、tz、mid/tid/oid/lid/path_code
// 返回 { tz, bucket, start, end, filters, count, list:[{ key(桶起点), clicks, u_clicks }] }，无数据桶返回 0
// timeout 30s（不是实例默认的 15s）：24h/7d 窗要去重聚合上百万行点击，后端已优化（COLLATE "C" +
// 60s 缓存 + 服务端 25s 上限），但 B 机 IO 紧张时仍可能超过 15s。放宽到 30s 是为了确保能收到
// 后端那个明确的 504 提示（"缩小时间范围"），而不是前端先断、只看到一个笼统的超时。
// signal：可选 AbortSignal，调用方切参数/离开页面时取消在途请求（后端 ctx 跟着取消，不白烧 DB）。
export function getClicksTimeline(params = {}, signal) {
  return queryRequest
    .get('/query/stats/timeline', { params, timeout: 30000, ...(signal ? { signal } : {}) })
    .then((res) => res.data)
    .catch((err) => Promise.reject(err))
}

// 批量替换 LP url 子串（域名迁移/路径改写）。POST 到外部系统（与 /query 同 host）。
// payload: { old(必填), new(可选,默认删除), ids(可选,默认全表), dry_run(可选,预演不写库) }
// 预演返回 { dry_run, count, list:[{id,before,after}] }；正式执行返回 { dry_run:false, affected }
export function replaceLanderUrl(payload) {
  return queryRequest
    .post('/landers/replace-url', payload)
    .then((res) => res.data)
}

// 新建落地页(2026-11-13): 直接插 ab_landers; is_external 0=本系统投放/1=外部系统行为收集(docs/32)
// payload: { name(必填), url(必填 http(s)://), is_external(0/1) } → { id, name, is_external }
// 同名已存在返回 409
export function createLander(payload) {
  return queryRequest
    .post('/landers/create', payload)
    .then((res) => res.data)
}

// LP 行为事件字典 列表(2026-11-13): 可选 lid 过滤(0=全局通用) → { count, list:[{id,lid,event_name,display_name,description,is_standard,...}] }
export function getLpEventDict(params = {}) {
  return query('/query/lp-event-dict', params)
}

// LP 行为事件字典 新建/更新(UPSERT, 2026-11-13): { lid, event_name, display_name, description }
// (lid,event_name) 已存在时只更新说明字段, 不动 is_standard
export function upsertLpEventDict(payload) {
  return queryRequest
    .post('/landers/event-dict-upsert', payload)
    .then((res) => res.data)
}

// LP 行为事件 原始分页(2026-11-13, 落地页列表"查看LP行为"弹窗用): GET /query/lp-events
// params: lid(精确)/event_name(模糊)/session_id/system_click_id(精确) + 通用 page/size/tz/date/start/end
// 返回标准分页信封 { total, page, size, pages, count, tz, list }
export function getLpEvents(params = {}) {
  return query('/query/lp-events', params)
}

// 对话路径分布(2026-11-16, v84 分支树对话分析): GET /query/lp-events/paths
// params: lid(必填) + start/end/date/tz(end 排他, 查整天要 +1 天)
// 返回 { tz, lid, totals:{sessions,answered,scan_enter,scan_done,jumped,jumped_cta,jumped_auto,left},
//        steps:[{step,question,answered,drop_here}],
//        paths:[{key,steps:[{step,choice}],users,scan_done,jumped,left}] }
export function getLpEventPaths(params = {}) {
  return query('/query/lp-events/paths', params)
}

// 通用回传事件日志(2026-11-19, 日志管理>转化回传 tab 非 Sales 事件查询): GET /query/postback-events
// params: event_type(lead/tk_clicks/lp_u_visits/lp_u_clicks 精确)/keyword(scid/mcid 模糊)/mid/tid + 通用分页时间
// 返回标准分页信封; 行含 event_type/media_postback_url/http_status_code/response_body 等
export function getPostbackEvents(params = {}) {
  return query('/query/postback-events', params)
}

// ============================================================
// 13. 服务器状态面板 —— /query/status（唯一带鉴权的查询接口）
// 返回 { local: { server, db, partitions, archive }, peer?: { reachable, status, error, addr } }
// ============================================================

// /query/status 需要 query 参数 token（与对端 conf/app.ini [status] token 匹配，不匹配返回 404）。
// token 从对端服务器配置里取，填到下面常量；与 /query 其它接口一样前端直连外部系统，不经 domain-admin 后端。
const QUERY_STATUS_TOKEN = 'fec52d833e5d3c127c1e3587bf643d6c09033ecd556de18183244296921217ab'

export function getStatus() {
  return queryRequest
    .get('/query/status', {
      params: { token: QUERY_STATUS_TOKEN },
      timeout: 20000 // 重型请求（约 10 条 SQL + 一次内网探测），放宽到 20s
    })
    .then((res) => res.data)
}

// ============================================================
// 以下走本地 domain-admin 后端（hyRequest），用于 ef-归因系统 落地页截图（方案 B）
// 与上面的 /query 外部接口无关，互不影响。
// ============================================================

/**
 * 批量按 lander id 取已缓存的截图（列表展示用）
 * @param {number[]} landerIds  当前页所有 lander 的 id
 * @returns { code, data: { [lander_id]: { screenshot_url, screenshot_status } } }
 */
export function getEfLanderScreenshots(landerIds = []) {
  return hyRequest.post({
    url: '/ef-lander/screenshots/batch',
    data: { lander_ids: landerIds }
  })
}

/**
 * 触发单个 lander 截图（手动按钮，后端同步等待 puppeteer 完成）
 * @param {number} landerId   ab_landers 的 id
 * @param {string} landerUrl  ab_landers 的 url（裸 url，签名由后端拼）
 * @returns { code, data: { screenshot_url } }
 */
export function triggerEfLanderScreenshot(landerId, landerUrl) {
  return hyRequest.post({
    url: '/ef-lander/screenshot',
    data: { lander_id: landerId, lander_url: landerUrl },
    timeout: 60000 // puppeteer 截图较慢，给 60s
  })
}

/**
 * 手动上传截图（覆盖现有截图）
 * @param {FormData} formData  含字段：screenshot(文件)、lander_id、lander_url
 */
export function uploadEfLanderScreenshot(formData) {
  return hyRequest.post({
    url: '/ef-lander/screenshot/upload',
    data: formData,
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

