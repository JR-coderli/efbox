require('./utils/loadEnv')();
const { getUrlsFromApi, updateDomainStatus, setDomainNotImportant, triggerUrgentPhoneCall, sendFeishuText, getDailyReportList, reportLastCheck, notifiedReplaced, notifiedUnused, pendingVerdict } = require('./utils/api')
// 注: sendFeishuText 同时用于异常告警的"后续轮次降级提醒"、域名标签提醒、替换成功通知
// notifiedReplaced: 已替换成功并通知过飞书的域名集合(见 api.js), 其中的域名不再发任何预警
// pendingVerdict: 已发起替换、仍在等 Clickflare 侧任务(含 429 重试)结束的域名集合(见 api.js), 只影响降级通知措辞
const writeLog = require('./utils/writeLog')
const logReplacementEvent = require('./utils/replacementLog')
const sendMail = require('./utils/sendEmail')
const checkSafeBrowsing = require('./utils/checkSafeBrowsing')
const { buildStatus, buildNormalReportHtml, buildDailyReportHtml, buildAlertText, buildDomainListReportHtml } = require('./utils/buildReportHtml')
const checkAccessible = require('./utils/checkAccessibleOnce')


writeLog('程序启动, 开始检测域名')

let dailyReport = new Map()   // 保存每个URL的最新检测结果
let dailyCount = new Map()    // 保存每个URL今天检测的次数
let lastReportDate = null // 记录上次发送日报的日期 
let intervalTimer = null  // 定时检测的定时器
let dailyTimer = null // 定时发送日报的定时器
let abnormalUrls = new Set()  // 保存当前异常的 URL
let abnormalStreak = new Map()  // 保存每个域名连续异常的轮数 (id -> 次数)


async function checkUrls(urlObjs, isComplete = false) {
  // 本轮已把全部重要域名拉全时, 清理"已移出监控(被自动降级或手动改为非重要)"的域名的连续异常计数。
  // 这样域名被重新加回重要列表后, 会从 0 重新累计满 3 轮才会再次降级。
  // (仅在拉取完整时执行, 避免网络失败或分页截断时误清仍在监控中的计数)
  if (isComplete) {
    const currentIds = new Set(urlObjs.map(item => item.id))
    for (const id of [...abnormalStreak.keys()]) {
      if (!currentIds.has(id)) abnormalStreak.delete(id)
    }
  }

  if (!urlObjs.length) {
    writeLog('没有可检测的URL')
    reportLastCheck() // 空列表也算跑完一轮: 持续打点证明脚本活着
    return
  }


  const urls = urlObjs.map(item => item.url)

  // 已替换成功并通知过飞书的域名: 状态照常检测更新, 但不再进入告警列表(电话/普通消息/邮件都不带它)
  // (域名替换成功后通常还在监控列表里, 若不拦截, 第 2、3 轮还会继续重复预警"已处理完"的域名)
  const urlToDomain = new Map(urlObjs.map(item => {
    try { return [item.url, new URL(item.url).hostname] } catch { return [item.url, null] }
  }))

  // 静默名单按"本轮开始时的快照"判断, 而不是实时集合:
  // 替换流程是在本轮 updateDomainStatus 内同步跑完的, 若读实时集合, 本轮刚替换成功的域名
  // 会在预警发出前就被静默, 连第一轮电话预警都被吞掉。快照保证: 本轮新替换成功的照常预警
  // (第一轮电话 + 替换完成通知都会发), 从下一轮起才静默。
  const replacedBeforeRound = new Set(notifiedReplaced.keys())

  const safeData = await checkSafeBrowsing(urls) // 检测安全性

  const alerts = await Promise.all(urlObjs.map(async ({ id, url, is_accessible, is_safe }) => {
    const isDanger = safeData.matches?.some(m => m.threat.url === url) || false;
    // 轮次提示(供 verify_call 日志标注第几轮): 若本轮异常, 它就是第几轮
    const roundHint = (abnormalStreak.get(id) || 0) + 1
    const accessible = await checkAccessible(url, 2, 10000, roundHint)




    const status = buildStatus(isDanger, accessible)

    dailyReport.set(url, { id, url, status })
    dailyCount.set(url, (dailyCount.get(url) || 0) + 1);


    let streak = 0  // 本轮结束时该域名连续异常的轮数, 用于告警分级(第1轮电话, 后续普通消息)
    try {
      if (!accessible || isDanger) {
        abnormalUrls.add(url);

        // 连续异常轮数 +1; 连续 3 轮(约 45 分钟)仍异常则降级为非重要域名。
        // 先算 streak 再上报, 把轮次传给替换/复核流程写入日志的"轮次"列
        streak = (abnormalStreak.get(id) || 0) + 1
        abnormalStreak.set(id, streak)
        await updateDomainStatus(id, accessible ? 1 : 0, isDanger ? 0 : 1, url, streak);
        if (streak >= 3) {
          const ok = await setDomainNotImportant(id)
          if (ok) {
            abnormalStreak.delete(id)  // 降级成功后会移出监控列表, 清空计数
            writeLog(`域名连续 ${streak} 轮异常, 已降级为非重要域名: ${url}`)
            // 移出监控(自动降级): 记录过程日志 + 飞书提醒, 与"手动移出监控"同口径。
            // 区分该域名是否替换成功过: 替换过的属正常收尾, 替换还在后台跑(等 429 重试结束)的等结果, 没替换的需人工处理
            const demoteDomain = urlToDomain.get(url) || url
            const replacedBefore = notifiedReplaced.has(demoteDomain)
            const pendingBefore = pendingVerdict.has(demoteDomain)
            const unusedBefore = notifiedUnused.has(demoteDomain)
            logReplacementEvent(demoteDomain, 'auto_demoted',
              `连续 ${streak} 轮异常，已自动移出监控，不再检测（` +
              (replacedBefore ? '该域名此前已替换完成，属正常收尾'
                : pendingBefore ? '该域名的替换仍在后台执行（等限流重试结束），最终结果会另行通知'
                : unusedBefore ? '该域名未被系统使用，属清理存量'
                : '该域名未替换成功，需人工检查') + '）', streak)
            sendFeishuText(
              `【域名已移出监控(自动)】${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}\n` +
              `- ${demoteDomain} 连续 ${streak} 轮异常, 已自动降级为非重要域名(不再检测)\n` +
              (replacedBefore
                ? `- 该域名此前已替换完成, 本次移出属正常收尾`
                : pendingBefore
                  ? `- 该域名替换仍在后台执行(等 Clickflare 限流重试结束), 最终结果会另行通知, 请留意替换记录页`
                : unusedBefore
                  ? `- 该域名未被两个系统使用, 正常移出无需处理`
                  : `- ⚠️ 该域名未替换成功, 请人工检查处理(lander/标签/备用域名)`)
            )
          }
          // 降级失败则保留计数, 下一轮继续重试 (streak 仍 >= 3)
        }
      } else {
        // 恢复上报不依赖进程内存: 本轮检测正常, 且数据库状态仍是异常(可能是进程刚启动的第一轮、
        // 或上个进程遗留的误报状态) → 立即改回 可访问+安全。
        // 此前只认 abnormalUrls(内存集合), 脚本重启后第一轮永远无法恢复历史异常状态。
        const dbAbnormal = is_accessible === 0 || is_safe === 0
        if (abnormalUrls.has(url) || dbAbnormal) {
          console.log('恢复')
          await updateDomainStatus(id, 1, 1, url);
          abnormalUrls.delete(url);
          abnormalStreak.delete(id)  // 恢复正常, 清空连续异常计数
          const recoveredDomain = urlToDomain.get(url)
          if (recoveredDomain) notifiedUnused.delete(recoveredDomain)  // 恢复后"未使用"结论不再有效
        }
      }
    } catch (err) {
      writeLog(`❌ 调用状态更新接口失败 ${url}: ${err.message}`);
    }


    if (isDanger || !accessible) {
      // 本轮开始前已替换成功的域名不再预警(处理完的事项不再占用提醒轮次; 也不计入邮件告警表)
      const domain = urlToDomain.get(url)
      if (domain && replacedBeforeRound.has(domain)) {
        writeLog(`域名已替换成功, 本轮跳过预警: ${url}`)
        return null
      }
      // 带上异常类型标志, 供告警文本按"无法访问 / 标记危险"分组展示
      return { id, url, status, streak, isDanger, accessible }
    }
    return null
  }))

  const filteredAlerts = alerts.filter(Boolean);
  if (filteredAlerts.length > 0) {
    await sendMail(buildNormalReportHtml(filteredAlerts));
    // 告警分级: 有域名是"首次异常"(streak=1)时打电话加急; 全是后续轮次(streak>=2)只发飞书普通消息, 不再打电话
    const usePhone = filteredAlerts.some(a => a.streak <= 1)
    if (usePhone) {
      await triggerUrgentPhoneCall(buildAlertText(filteredAlerts));
    } else {
      await sendFeishuText(buildAlertText(filteredAlerts));
    }
    // 逐域名记录本轮告警发送(渠道/轮次), 供事后核对"应该收到哪些通知"
    for (const a of filteredAlerts) {
      const reason = !a.accessible && a.isDanger ? '不可访问且被标记危险'
        : !a.accessible ? '不可访问'
        : '被标记为危险'
      logReplacementEvent(urlToDomain.get(a.url) || a.url, 'alert_sent',
        `第 ${a.streak} 轮异常（${reason}），已通过${usePhone ? '电话+邮件' : '飞书+邮件'}告警`, a.streak)
    }
  }

  // 本轮检测完成: 上报最后检测时间(前端域名检测页展示; 时间不推进=脚本没在跑)
  reportLastCheck()
}


// 第二封日报:域名清单(备用域名状态 + 主要在使用的域名),只发邮件不打电话
// 同时检查"备用域名被启用超过 24 小时仍未改标签"→ 发飞书普通文本提醒(不发邮件、不打电话)
// 提醒策略:每天 8 点检查,超过 24 小时未改就发;之后每天仍没改就每天再发,直到改掉标签为止
// 数据拉取失败时发一封带错误说明的邮件,方便发现接口异常
async function sendDomainListReport() {
  const { ok, backup, inUse, mislabelBackup } = await getDailyReportList()
  if (ok) {
    sendMail(buildDomainListReportHtml(backup, inUse), 'domainList')

    // 备用域名被启用超 24h 仍挂着"备用"标签 → 飞书普通消息提醒(每天提醒,直到标签被改)
    const pending = mislabelBackup || []
    if (pending.length > 0) {
      const lines = pending.map(r => `- ${r.existing_domain}（标签: ${r.purpose}，${String(r.last_used_at || '').replace('T', ' ').replace(/\..*$/, '')} 被启用）`)
      sendFeishuText(`【域名标签提醒】以下备用域名已被替换启用超过 24 小时，但标签仍是"备用"，请及时改为正式标签：\n${lines.join('\n')}`)
    }
  } else {
    sendMail('<p style="color:#c5221f;">域名清单数据拉取失败,请检查 domain-api 服务。</p>', 'domainList')
  }
}


function startTimers() {

  if (intervalTimer) clearInterval(intervalTimer);
  if (dailyTimer) clearInterval(dailyTimer);


  intervalTimer = setInterval(async () => {
    const { urls: urlObjs, allCount, fetchedCount, ok } = await getUrlsFromApi()
    checkUrls(urlObjs, ok && fetchedCount >= allCount)
  }, 15 * 60 * 1000) // 每 15 分钟检测一次


  dailyTimer = setInterval(() => {
    const now = new Date()
    const HH = now.getHours()
    const mm = now.getMinutes()
    const today = now.toDateString()

    if (HH === 8 && mm === 0 && lastReportDate !== today) {
      // 第一封:检测日报(域名状态汇总)
      sendMail(buildDailyReportHtml(dailyReport, dailyCount), 'daily')
      // 第二封:域名清单日报(备用域名状态 + 主要在用域名,只发邮件不打电话)
      sendDomainListReport()
      logReplacementEvent('(system)', 'daily_report', '已发送每天早上 8 点的邮件（检测日报 + 域名清单）')
      lastReportDate = today
      dailyReport = new Map()
      dailyCount = new Map()
    }
  }, 60 * 1000)
}


(async () => {
  const { urls: urlObjs, allCount, fetchedCount, ok } = await getUrlsFromApi()
  console.log("urlObjs: ", urlObjs)

  await checkUrls(urlObjs, ok && fetchedCount >= allCount)
  startTimers()
})();

