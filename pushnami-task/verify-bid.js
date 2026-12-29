/**
 * Bid 功能本地独立验证脚本（不依赖 domain-api，只测 Bid）
 *
 * 用法：
 *   node verify-bid.js                        # 闭环实测：找命中规则的 Source 做最多 3 次「输入两次、只保存一次原值」
 *   node verify-bid.js --count=1              # 只闭环实测 1 次（最快冒烟）
 *   node verify-bid.js --dry                  # 只看规则匹配：打开哪些 Campaign/Source、命中哪条规则、会改成多少，不碰输入框
 *   node verify-bid.js --force-one            # 若扫描范围内没有命中规则的 Source，强制用第 1 个 Bid>0 的 Source 补一次闭环（临时值只在输入框，不保存）
 *   node verify-bid.js --max-campaigns=20     # 最多扫描多少个 Campaign（默认 15）
 *   node verify-bid.js --headless             # 用无头浏览器（默认有头，可肉眼看到输入再改回）
 *
 * 保证不改线上净 Bid 的原理（调用 bid-adjust.task.js 自带的 TEST_MODE 分支）：
 *   打开 Bid 输入框 -> 输入目标值 rule.newBid（不保存）-> 清空并输入原值 source.currentBid -> 只按一次 Enter 提交
 *   提交给服务端的值就是原值本身；测完还会刷新页面从服务端重拉一次核对。
 *
 * 不依赖 domain-api 的处理：
 * - 规则通过只读 GET 从配置接口拉取（默认 https://efbox.work/api/pushnami/config，可用 --rules-api 覆盖）
 * - 冷却查询、执行日志、操作记录等 db 方法全部替换为内存空函数，绝不写线上日志、不影响线上冷却。
 */
const args = process.argv.slice(2)
const hasFlag = (name) => args.includes(`--${name}`)
const getArg = (name, def) => {
  const eq = args.find(a => a.startsWith(`--${name}=`))
  if (eq) return eq.split('=').slice(1).join('=')
  return hasFlag(name) ? true : def
}

// 必须在 require config / bid-adjust.task 之前设置，因为这两个模块在 require 时就把开关读成常量了
process.env.TEST_MODE = 'true'
process.env.DRY_RUN = hasFlag('dry') ? 'true' : 'false'

require('dotenv').config({ quiet: true })
const axios = require('axios')
const { CONFIG, TEST_MODE, DRY_RUN } = require('./src/utils/config.js')
const { logger, initLogFile, closeLogFile } = require('./src/utils/logger.js')
const db = require('./src/utils/db.js')
const cooldownManager = require('./src/utils/cooldown.js')
const BrowserManager = require('./src/core/browser.js')
const Navigator = require('./src/core/navigator.js')
const PageParser = require('./src/core/page-parser.js')
const BidAdjustTask = require('./src/tasks/bid-adjust.task.js')

// 屏蔽一切写库/查冷却的 HTTP 请求，本地测试零外部副作用
db.isInCooldown = async () => false
db.recordOperation = async () => true
db.logTaskExecution = async () => 0
db.updateExecution = async () => true
db.markAsStopped = async () => true
db.checkStopSignal = async () => false
cooldownManager.checkAndRecord = async () => true

const TARGET_COUNT = Number(getArg('count', 3)) || 3
const MAX_CAMPAIGNS = Number(getArg('max-campaigns', 15)) || 15
const FORCE_ONE = hasFlag('force-one')
const USE_HEADLESS = hasFlag('headless')
const RULES_BASE = String(getArg('rules-api', 'https://efbox.work/api')).replace(/\/$/, '')

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

;(async () => {
  initLogFile()
  logger.info('='.repeat(60))
  logger.info(`Bid 本地独立验证 | TEST_MODE=${TEST_MODE} DRY_RUN=${DRY_RUN} | headless=${USE_HEADLESS}`)
  logger.info(`count=${TARGET_COUNT}, maxCampaigns=${MAX_CAMPAIGNS}, forceOne=${FORCE_ONE}`)
  if (!DRY_RUN) {
    logger.info('闭环方式：输入目标值(不保存) -> 改回原值 -> 只按一次 Enter 保存原值 -> 刷新页面核对')
  }
  logger.info('='.repeat(60))

  // 1. 只读拉取规则配置，走正式 loadRules() 解析（含 Target CPA 百分比与冷却时间覆盖）
  const resp = await axios.get(`${RULES_BASE}/pushnami/config`, { timeout: 15000 })
  const configData = resp.data?.data || {}
  db.getTaskConfig = async () => configData

  const bm = new BrowserManager()
  CONFIG.browser.headless = USE_HEADLESS
  const verifiedList = []
  let campaignsScanned = 0
  let sourcesScanned = 0
  let totalMatchedRules = 0
  let forceDone = false

  try {
    await bm.launch()
    await bm.login()
    await bm.navigateToCampaigns()
    await PageParser.goToFirstPage(bm.page)
    await sleep(1500)
    await PageParser.waitForTableDataLoaded(bm.page, 30000, 'campaign')

    const nav = new Navigator(bm.page)
    const bidTask = new BidAdjustTask(bm.page)
    bidTask.executionId = 0

    if (!(await bidTask.loadRules())) {
      throw new Error('规则加载失败，终止验证')
    }

    // 外层自己按页遍历 Campaign（每进一个 Campaign 只做 1 次闭环再退出，避免刷新影响翻页游标）
    for (let campIdx = 0; campIdx < 50 && campaignsScanned < MAX_CAMPAIGNS; campIdx++) {
      const campaigns = await PageParser.getCampaignList(bm.page)
      if (campaigns.length === 0) break

      for (let rowIdx = 0; rowIdx < campaigns.length && campaignsScanned < MAX_CAMPAIGNS; rowIdx++) {
        const campaign = campaigns[rowIdx]
        campaignsScanned++
        logger.info(`\n--- [扫描 Campaign ${campaignsScanned}] ${campaign.name} (Spent=$${campaign.spent}) ---`)

        const enter = await nav._enterCampaign(rowIdx)
        if (enter.hasNoSources) continue

        sourcesScanned += (await PageParser.getSourceList(bm.page)).length

        // 只看匹配：把该页 Source 规则匹配结果打出来，不打开输入框
        if (DRY_RUN) {
          await PageParser.sortSpentDescending(bm.page)
          const list = await PageParser.getSourceList(bm.page)
          const targetCpa = nav.currentCampaignMetrics?.targetCpa
          for (const s of list) {
            if (targetCpa != null && s.spent <= targetCpa) {
              logger.info(`  Source ${s.id} Spent=$${s.spent} <= TargetCPA=$${targetCpa}，后续 Source 因跳过规则不再检查`)
              break
            }
            const m = bidTask._findMatchedRule({ ...s, targetCpa })
            if (m) totalMatchedRules++
            logger.info(`  Source ${s.id}: bid=${s.currentBid}, cpa=${s.cpa}, conv=${s.conversions}, spent=${s.spent} -> ${m ? `命中规则 newBid=${m.newBid}` : '未命中'}`)
          }
          await nav._exitCampaign()
          await PageParser.waitForTableDataLoaded(bm.page, 20000, 'campaign')
          continue
        }

        // 闭环实测：在该 Campaign 的第 1 页 Source 中找一个命中规则且 Bid 与目标值差 >=0.01 的
        await PageParser.sortSpentDescending(bm.page)
        const sources = await PageParser.getSourceList(bm.page)
        const targetCpa = nav.currentCampaignMetrics?.targetCpa

        let picked = null
        for (const s of sources) {
          if (targetCpa != null && s.spent <= targetCpa) break
          if (!(s.currentBid > 0)) continue
          const m = bidTask._findMatchedRule({ ...s, targetCpa })
          if (m) totalMatchedRules++
          if (m && Math.abs(s.currentBid - m.newBid) >= 0.01) {
            picked = { source: { ...s, targetCpa }, campaignName: campaign.name, tempBid: m.newBid }
            break
          }
        }

        // 兜底强制测一次（--force-one）：用规则临时目标值，但输入框里最终仍是原值再回车
        if (!picked && FORCE_ONE && !forceDone) {
          const fallback = sources.find(s => s.currentBid > 0)
          if (fallback) {
            const tempBid = Number((fallback.currentBid + 0.03).toFixed(2))
            const savedRules = bidTask.rules
            bidTask.rules = [{ conditions: [{ field: 'bid', operator: '>=', value: 0, logic: '' }], newBid: tempBid }]
            picked = { source: { ...fallback, targetCpa }, campaignName: campaign.name, tempBid, restoreRules: () => { bidTask.rules = savedRules } }
            forceDone = true
          }
        }

        if (picked) {
          const s = picked.source
          const beforeBid = s.currentBid
          const res = await bidTask.processSource(s, picked.campaignName, campaign.spent)
          if (picked.restoreRules) picked.restoreRules()
          const adjustedOk = res && res.adjusted === true && !res.error

          // 立即刷新页面，从服务端重新拉 Source 列表核对 Bid 净结果
          await PageParser.refreshPage(bm.page)
          await PageParser.waitForTableDataLoaded(bm.page, 20000, 'source')
          const afterList = await PageParser.getSourceList(bm.page)
          const afterSource = afterList.find(x => x.id === s.id)
          const serverBid = afterSource ? afterSource.currentBid : null

          verifiedList.push({
            campaignName: picked.campaignName,
            sourceId: s.id,
            originalBid: beforeBid,
            tempBid: picked.tempBid,
            adjustedOk,
            serverBidAfterReload: serverBid,
            unchanged: adjustedOk && serverBid !== null && Math.abs(serverBid - beforeBid) < 0.001
          })

          if (adjustedOk && verifiedList.length >= TARGET_COUNT) {
            logger.info(`已达到目标验证次数 (${TARGET_COUNT})`)
            await nav._exitCampaign().catch(() => {})
            break
          }
        }

        await nav._exitCampaign()
        await PageParser.waitForTableDataLoaded(bm.page, 20000, 'campaign')
        await sleep(1000)
      }

      if (verifiedList.length >= TARGET_COUNT) break
      if (!DRY_RUN && FORCE_ONE && forceDone && verifiedList.length > 0) break

      // 当前页扫完，尝试翻下一页 Campaign
      if (campaignsScanned >= MAX_CAMPAIGNS) break
      if (await PageParser.hasNextPage(bm.page)) {
        const next = await PageParser.clickNextPageAndWait(bm.page, 'campaign', 30000)
        if (!next.changed) break
      } else {
        break
      }
    }

    logger.info('\n' + '='.repeat(60))
    logger.info('验证结果汇总')
    logger.info(`扫描 Campaign=${Math.min(campaignsScanned, MAX_CAMPAIGNS)} 个，Source 解析数=${sourcesScanned}，命中规则次数=${totalMatchedRules}`)
    if (DRY_RUN) {
      logger.info('DRY_RUN 完成：全程只读取和匹配规则，未修改任何数据')
    } else {
      let allOk = verifiedList.length > 0
      verifiedList.forEach((v, i) => {
        if (!v.unchanged) allOk = false
        logger.info(`${i + 1}. Source=${v.sourceId} (Campaign: ${v.campaignName}) | 原Bid=${v.originalBid} 输入框临时值=${v.tempBid} 提交值=${v.originalBid} | 服务端刷新后Bid=${v.serverBidAfterReload} | ${v.unchanged ? 'PASS 值未变' : 'FAIL 值不一致'}`)
      })
      if (verifiedList.length === 0) {
        logger.warning('扫描范围内没有 Source 触发闭环（可能都没命中规则；可加 --force-one 强制挑一个 Source 验证输入/保存链路）')
      } else {
        logger.info(allOk ? '>>> 总体结论：PASS —— 输入与提交链路正常，且服务端 Bid 净结果全部保持原值' : '>>> 总体结论：存在失败项，请检查上方日志')
      }
    }
    logger.info('='.repeat(60))
  } finally {
    await bm.close()
    closeLogFile()
  }
})().catch(e => {
  logger.error(`验证异常退出: ${e.stack || e.message}`)
  closeLogFile()
  process.exit(1)
})
