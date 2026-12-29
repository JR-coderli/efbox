/**
 * 完整一轮 Bid 流程验证脚本（线上同款代码，不启动 domain-api，不改线上净 Bid）
 *
 * 原理：
 * 1. 本地临时起一个 127.0.0.1 接口替身（随机空闲端口），在内存/本地文件里承接所有「写库」请求：
 *    - POST /pushnami/execution-log、PUT /pushnami/execution-log/:id（执行记录）→ 记录到本地文件
 *    - POST /pushnami/operation-log（操作日志）→ 记录到本地文件（绝不写线上库、不触发线上冷却）
 *    - GET  /pushnami/check-stop → 返回是否需要停止（可通过 --stop-after=N 或创建 STOP_BID_TEST 文件触发优雅停止）
 * 2. 「只读」接口照常代理到线上接口 https://efbox.work/api，保证与线上完全一致：
 *    - GET /pushnami/config → 线上真实 Bid 规则 + 冷却分钟数
 *    - GET /pushnami/check-cooldown → 线上真实冷却状态（本地测试不会新增线上冷却，所以不会污染正式运行）
 * 3. 强制 TEST_MODE=true（DRY_RUN=false），然后直接调用 src/index.js 里线上同款的 runBidAdjustTask()。
 *    业务代码一行不改：初始化浏览器→登录→导航→创建执行记录→加载规则→Active/Today筛选→遍历所有分页 Campaign/Source
 *    →Spent排序+Target CPA跳过→规则匹配+冷却检查→_adjustBid 输入目标值再改回原值最后只按一次回车→关闭浏览器。
 *
 * 用法（在 pushnami-task 目录下）：
 *   node verify-bid-full.js                       # 跑完整一轮所有符合规则的 Source（耗时较长，视命中数可能 30~60 分钟以上）
 *   node verify-bid-full.js --stop-after=5        # 跑满 5 个命中规则 Source 的闭环后，走正式 check-stop 停止链路优雅结束（冒烟推荐）
 *   运行过程中想提前正常结束：在 pushnami-task 目录创建一个名为 STOP_BID_TEST 的空文件即可触发正式停止信号链路。
 */
const http = require('http')
const fs = require('fs')
const path = require('path')
const axios = require('axios')

// 在加载 config / index.js 前解析好运行参数
const args = process.argv.slice(2)
const getNumArg = (name) => {
  const eq = args.find(a => a.startsWith(`--${name}=`))
  if (eq) return Number(eq.split('=')[1]) || 0
  const idx = args.indexOf(`--${name}`)
  if (idx >= 0 && args[idx + 1]) return Number(args[idx + 1]) || 0
  return 0
}
const STOP_AFTER = getNumArg('stop-after')
const UPSTREAM_BASE = process.env.UPSTREAM_CONFIG_BASE || 'https://efbox.work/api'
const STOP_FILE = path.join(__dirname, 'STOP_BID_TEST')

const opLogs = []
const executionUpdates = []
let nextFakeId = 900001
let createExecutionBody = null

function readBody(req) {
  return new Promise((resolve) => {
    let raw = ''
    req.on('data', chunk => { raw += chunk })
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}) } catch (e) { resolve({}) }
    })
  })
}

function sendJson(res, obj) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(obj))
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1')
  const p = u.pathname

  try {
    // ---- 只读接口：直接代理线上接口，保证规则与冷却判断与线上一模一样 ----
    if (req.method === 'GET' && p === '/pushnami/config') {
      const r = await axios.get(`${UPSTREAM_BASE}/pushnami/config`, { timeout: 15000 })
      return sendJson(res, r.data)
    }
    if (req.method === 'GET' && p === '/pushnami/check-cooldown') {
      const params = Object.fromEntries(u.searchParams.entries())
      const r = await axios.get(`${UPSTREAM_BASE}/pushnami/check-cooldown`, { params, timeout: 10000 })
      return sendJson(res, r.data)
    }
    if (req.method === 'GET' && p === '/pushnami/check-stop') {
      const fileStop = fs.existsSync(STOP_FILE)
      const countStop = STOP_AFTER > 0 && opLogs.length >= STOP_AFTER
      return sendJson(res, { code: 200, data: { shouldStop: !!(fileStop || countStop) } })
    }

    // ---- 写接口：全部拦截到本地，绝不写线上库 ----
    if (req.method === 'POST' && p === '/pushnami/execution-log') {
      createExecutionBody = await readBody(req)
      return sendJson(res, { code: 200, data: { id: nextFakeId++ } })
    }
    if (req.method === 'PUT' && p.startsWith('/pushnami/execution-log/')) {
      const body = await readBody(req)
      executionUpdates.push(body)
      fs.writeFileSync(
        path.join(__dirname, 'logs', 'verify-full-execution-result.json'),
        JSON.stringify({ created: createExecutionBody, finalUpdate: body }, null, 2),
        'utf8'
      )
      return sendJson(res, { code: 200, data: true })
    }
    if (req.method === 'POST' && p === '/pushnami/mark-stopped') {
      return sendJson(res, { code: 200, data: true })
    }
    if (req.method === 'POST' && p === '/pushnami/operation-log') {
      const body = await readBody(req)
      opLogs.push(body)
      const file = path.join(__dirname, 'logs', 'verify-full-operations.jsonl')
      fs.appendFileSync(file, JSON.stringify(body) + '\n', 'utf8')
      console.log(`[本地记录] 第 ${opLogs.length} 笔 TEST_MODE 闭环记录（已存本地文件，未写线上库）: entity=${body.entity_id}, oldValue=${body.old_value}, 规则目标=${body.new_value}, 条件=${body.rule_condition}`)
      return sendJson(res, { code: 200, data: { id: opLogs.length } })
    }

    // 兜底其它未知接口：返回成功空数据避免流程中断，并打印出来方便发现
    console.warn(`[本地替身] 未显式处理的请求 ${req.method} ${p}，已返回空成功响应`)
    return sendJson(res, { code: 200, data: null })
  } catch (e) {
    console.error('[本地替身] 处理异常:', e.message)
    sendJson(res, { code: 500, message: e.message, data: null })
  }
})

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port
  // 必须在 require config / db / index.js 之前注入；dotenv 默认不会覆盖已存在的环境变量
  process.env.API_BASE_URL = `http://127.0.0.1:${port}`
  process.env.TEST_MODE = 'true'
  process.env.DRY_RUN = 'false'
  if (args.includes('--headless')) {
    process.env.DEV_HEADLESS = 'true'
    process.env.PROD_HEADLESS = 'true'
  }

  require('dotenv').config({ quiet: true })
  const { runBidAdjustTask } = require('./src/index.js')
  const { logger } = require('./src/utils/logger.js')

  logger.info('='.repeat(60))
  logger.info('完整一轮 Bid 流程验证（正式 runBidAdjustTask + TEST_MODE 改回保存）')
  logger.info(`本地接口替身: ${process.env.API_BASE_URL} | TEST_MODE=true | DRY_RUN=false`)
  logger.info(`规则与冷却读取自线上只读接口: ${UPSTREAM_BASE}`)
  logger.info(STOP_AFTER > 0
    ? `将在完成 ${STOP_AFTER} 个 Source 闭环后通过正式停止信号优雅结束（也可创建 STOP_BID_TEST 文件随时停止）`
    : '将跑完整一轮所有符合条件且不在冷却期的 Source（也可在 pushnami-task 目录创建 STOP_BID_TEST 文件随时优雅停止）')
  logger.info('='.repeat(60))

  try {
    await runBidAdjustTask()
  } catch (e) {
    logger.error(`runBidAdjustTask 异常抛出: ${e.stack || e.message}`)
  } finally {
    server.close()
    logger.info('='.repeat(60))
    logger.info(`全流程执行结束：共完成 ${opLogs.length} 个 Source 的「输入目标值->改回原值->回车保存一次」闭环`)
    logger.info('所有本应写入线上库的操作日志已保存到: logs/verify-full-operations.jsonl')
    logger.info('执行结果汇总已保存到: logs/verify-full-execution-result.json')
    if (opLogs.length > 0) {
      logger.info('前几条本地操作记录预览:')
      opLogs.slice(0, 5).forEach((o, i) => {
        logger.info(`  ${i + 1}. Source=${o.entity_id} Campaign="${o.campaign_name}" oldBid=${o.old_value} ruleNewBid=${o.new_value} CPA=${o.cpa} Spent=${o.spent}`)
      })
    }
    logger.info('='.repeat(60))
  }
})
