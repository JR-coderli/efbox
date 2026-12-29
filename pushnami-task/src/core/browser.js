/**
 * 浏览器管理模块
 * 负责启动浏览器、登录、页面导航等核心操作
 */
const puppeteer = require('puppeteer-core')
const { CONFIG } = require('../utils/config.js')
const { logger } = require('../utils/logger.js')

class BrowserManager {
  constructor() {
    this.browser = null
    this.page = null
    this.isLoggedIn = false
  }

  /**
   * 启动浏览器
   */
  async launch() {
    logger.info('正在启动浏览器...')
    logger.info(`Chrome 路径: ${CONFIG.browser.chromePath}, headless: ${CONFIG.browser.headless}, 窗口: ${CONFIG.browser.windowSize}`)

    const [windowWidth, windowHeight] = CONFIG.browser.windowSize.split(',').map(v => parseInt(v.trim()))

    try {
      this.browser = await puppeteer.launch({
        executablePath: CONFIG.browser.chromePath,
        headless: CONFIG.browser.headless,
        protocolTimeout: 60000, // CDP 协议超时，避免通信挂起
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-blink-features=AutomationControlled',
          // 注意：不能加 --disable-web-security，会导致 auth.pushnami.com 校验 Origin 失败(403 Origin not allowed)
          `--window-size=${CONFIG.browser.windowSize}`,
          '--window-position=100,100',
          // CentOS/Linux 必备参数：避免 /dev/shm 共享内存不足导致 Chrome 崩溃/挂起
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-first-run',
          '--disable-extensions'
        ]
      })
    } catch (error) {
      logger.error(`浏览器启动失败: ${error.message}`)
      logger.error(`Chrome 路径: ${CONFIG.browser.chromePath}`)
      throw error
    }

    // 记录 Chrome 进程信息，便于排查僵尸进程
    try {
      const pid = this.browser.process()?.pid
      const version = await this.browser.version()
      logger.success(`浏览器启动成功 (PID: ${pid}, 版本: ${version})`)
    } catch (e) {
      logger.success('浏览器启动成功（无法获取进程信息）')
    }

    this.page = await this.browser.newPage()


    await this.page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false })
      window.chrome = { runtime: {} }

      const originalQuery = window.navigator.permissions.query
      window.navigator.permissions.query = (parameters) => (
        parameters.name === 'notifications'
          ? Promise.resolve({ state: Notification.permission })
          : originalQuery(parameters)
      )
    })


    await this.page.setViewport({ width: windowWidth, height: windowHeight })
    // headless 默认 UA 带 HeadlessChrome 会被 auth.pushnami.com 拦截；用当前浏览器真实版本去掉 Headless 标识
    const defaultUa = await this.browser.userAgent()
    const cleanUa = defaultUa.replace(/HeadlessChrome/g, 'Chrome')
    await this.page.setUserAgent(cleanUa)

    return this.page
  }

  /**
   * 判断当前是否已进入登录后的业务页面（URL 含 /ad/... 且侧边栏已渲染）
   */
  async _isAuthedAppPage() {
    try {
      return await this.page.evaluate(() => {
        return location.hostname === 'ads.pushnami.com' &&
          location.pathname.startsWith('/ad') &&
          !!document.querySelector('nb-sidebar')
      })
    } catch (e) {
      return false
    }
  }

  /**
   * 登录 Pushnami（新版 OIDC 流程）
   * ads.pushnami.com/signin 只是引导页，会自动跳转到 login.pushnami.com/login 填表，
   * 提交后经过 auth.pushnami.com/callback 换 token，最终跳回 ads.pushnami.com/ad/campaigns。
   */
  async login(retryCount = 0) {
    if (this.isLoggedIn) {
      logger.info('已登录，跳过登录流程')
      return true
    }

    const maxRetries = 2
    const currentAttempt = retryCount + 1

    logger.info(`正在登录 Pushnami... (尝试 ${currentAttempt}/${maxRetries + 1})`)

    try {

      await this.page.goto(CONFIG.login.url, { waitUntil: 'domcontentloaded', timeout: 60000 })

      // 等待跳转到 SSO 登录表单；若已有会话 cookie 直接进入 /ad 页面则视为已登录。
      // 用 Node 侧短轮询而非 page.waitForFunction：跨域跳转链中执行上下文频繁销毁，waitForFunction 偶发挂起至 CDP 超时。
      let landingState = null
      const waitFormStart = Date.now()
      while (Date.now() - waitFormStart < 60000) {
        const state = await this.page.evaluate(() => {
          const u = document.querySelector('input[name="username"]')
          const p = document.querySelector('input[type="password"]')
          if (u && p && u.offsetParent !== null && p.offsetParent !== null) return 'form'
          if (location.hostname === 'ads.pushnami.com' &&
              location.pathname.startsWith('/ad') &&
              document.querySelector('nb-sidebar')) {
            return 'authed'
          }
          return null
        }).catch(() => null)

        if (state) {
          landingState = state
          break
        }
        await this.sleep(500)
      }

      if (landingState === 'authed' || await this._isAuthedAppPage()) {
        logger.success(`已有有效会话，无需重新登录: ${this.page.url()}`)
        this.isLoggedIn = true
        return true
      }

      if (landingState !== 'form') {
        throw new Error(`未等到 SSO 登录表单，当前页面: ${this.page.url()}`)
      }

      await this.sleep(500)

      // 每次用 page.$ 现取句柄，避免跳转/重渲染导致旧句柄失效
      const usernameInput = await this.page.$('input[name="username"]')
      if (!usernameInput) {
        throw new Error('未找到用户名输入框')
      }
      await usernameInput.click({ clickCount: 3 })
      await this.page.keyboard.type(CONFIG.login.username, { delay: 30 })
      logger.info('用户名已输入')
      await this.sleep(300)

      const passwordInput = await this.page.$('input[name="password"], input[type="password"]')
      if (!passwordInput) {
        throw new Error('未找到密码输入框')
      }
      await passwordInput.click({ clickCount: 3 })
      await this.page.keyboard.type(CONFIG.login.password, { delay: 30 })
      logger.info('密码已输入')
      await this.sleep(300)

      // 新登录页按钮是 "Sign in"（小写 i），优先用 submit 按钮
      const submitBtn = await this.page.$('button[type="submit"]')
      if (submitBtn) {
        await submitBtn.click()
        logger.info('已点击登录提交按钮')
      } else {
        const clicked = await this.page.evaluate(() => {
          const btn = [...document.querySelectorAll('button')]
            .find(b => /sign\s*in|log\s*in/i.test(b.textContent || ''))
          if (btn) { btn.click(); return true }
          return false
        })
        if (!clicked) {
          await this.page.keyboard.press('Enter')
          logger.info('未找到登录按钮，已按回车提交')
        }
      }

      logger.success('登录请求已发送，等待 SSO 回调并进入后台...')

      const maxWaitTime = 60000 // OAuth 回调 + token 交换 + Angular 路由跳转，给足 60 秒
      const startTime = Date.now()
      let loginSuccess = false
      let lastErrorDetail = ''

      while (Date.now() - startTime < maxWaitTime) {
        await this.sleep(1500)

        if (await this._isAuthedAppPage()) {
          loginSuccess = true
          break
        }

        // 检查是否出现明确的登录/会话校验错误（避开 error_outline 图标等干扰）
        const errState = await this.page.evaluate(() => {
          const bodyText = document.body?.innerText || ''
          if (/could not check your sign-in|couldn't open Pushnami Ads/i.test(bodyText)) {
            return { fatal: true, message: 'Pushnami Ads could not check your sign-in（会话校验被拒绝，将清 cookie 重试）' }
          }
          if (location.hostname === 'login.pushnami.com') {
            // 提交后若仍停在登录页且表单报错，提取可见错误提示
            const candidates = [...document.querySelectorAll('[role="alert"], .alert, .error-message, .form-error, form .error')]
            const texts = candidates
              .filter(el => el.offsetParent !== null)
              .map(el => (el.textContent || '').trim())
              .filter(t => t && !/forgotten|sign in to/i.test(t))
            if (texts.length > 0) {
              return { fatal: true, message: `SSO 登录页报错: ${texts.join(' | ')}` }
            }
          }
          return { fatal: false }
        }).catch(() => ({ fatal: false }))

        if (errState.fatal) {
          lastErrorDetail = errState.message
          logger.error(errState.message)
          throw new Error('登录失败: ' + lastErrorDetail)
        }
      }

      if (!loginSuccess) {
        const currentUrl = this.page.url()
        logger.warning(`登录超时，当前 URL: ${currentUrl}`)
        throw new Error(`登录超时（未进入后台 /ad 页面），当前 URL: ${currentUrl}`)
      }

      logger.success(`登录成功！当前页面: ${this.page.url()}`)

      await this.sleep(2000)

      this.isLoggedIn = true
      return true

    } catch (error) {
      logger.error(`登录失败 (尝试 ${currentAttempt}): ${error.message}`)

      try {
        const fs = require('fs')
        const path = require('path')
        const dir = path.join(__dirname, '..', '..', 'logs', 'screenshots')
        fs.mkdirSync(dir, { recursive: true })
        await this.page.screenshot({ path: path.join(dir, `login-failed-attempt${currentAttempt}.png`) })
      } catch (e) {
        // 截图失败不影响重试
      }

      if (retryCount < maxRetries) {
        logger.info(`准备重试登录...`)
        await this.sleep(2000)

        try {
          // 先离开当前页，避免 SPA 内部定时跳转干扰下一次 goto
          await this.page.goto('about:blank', { timeout: 10000 }).catch(() => {})

          const client = await this.page.createCDPSession()
          // 清除整个浏览器上下文的 cookie（SSO 会话 cookie 在 login.pushnami.com / auth.pushnami.com 域下，document.cookie 清不到）
          await client.send('Network.clearBrowserCookies').catch(() => {})
          await client.send('Storage.clearCookies').catch(() => {})
          await client.detach().catch(() => {})

          await this.page.evaluate(() => {
            try { localStorage.clear(); sessionStorage.clear() } catch (e) {}
          }).catch(() => {})

          logger.info('已清除 cookies，准备重试')
        } catch (e) {
          logger.warning('清除 cookies 失败，直接重试')
        }

        return this.login(retryCount + 1)
      }

      throw error
    }
  }

  /**
   * 导航到 Advertiser Campaigns 页面
   */
  async navigateToCampaigns() {
    logger.info('正在导航到 Advertiser Campaigns...')

    // 若已经在列表页（登录成功后默认落在 /ad/campaigns），直接确认页面加载即可
    if (await this._isAuthedAppPage() && new URL(this.page.url()).pathname.replace(/\/$/, '') === '/ad/campaigns') {
      logger.success('当前已在 Campaign 列表页 (/ad/campaigns)')
      await this._waitForCampaignPageLoad()
      return true
    }

    await this.sleep(2000)

    // 优先点击精确的侧边栏链接，避免误点页面上同名的标题 div
    const linkClicked = await this.page.evaluate(() => {
      const link = document.querySelector('a[href="/ad/campaigns"]') ||
        [...document.querySelectorAll('a')].find(a => (a.getAttribute('href') || '').endsWith('/ad/campaigns'))
      if (link) {
        link.click()
        return true
      }
      return false
    })

    if (linkClicked) {
      await this.sleep(2000)
      await this._waitForCampaignPageLoad()
      return true
    }

    // 兜底：直接按 URL 跳转
    try {
      const origin = new URL(this.page.url()).origin
      await this.page.goto(`${origin}/ad/campaigns`, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await this._waitForCampaignPageLoad()
      return await this._isAuthedAppPage()
    } catch (e) {
      logger.warning(`跳转 /ad/campaigns 失败: ${e.message}`)
      return false
    }
  }

  /**
   * 等待 Campaign 列表页加载完成
   * 只检查 Conversions 按钮是否存在（最可靠的加载完成标志）
   */
  async _waitForCampaignPageLoad(timeout = 30000) {
    const startTime = Date.now()
    logger.info('等待 Campaign 页面加载...')

    while (Date.now() - startTime < timeout) {

      const hasConversionsButton = await this.page.evaluate(() => {
        const btn = [...document.querySelectorAll('button')]
          .find(el => el.textContent.includes('Conversions'))
        return !!btn
      })

      if (hasConversionsButton) {

        await this.sleep(500)
        logger.success('Campaign 页面加载完成')
        return true
      }

      await this.sleep(500)
    }

    logger.warning(`等待 Campaign 页面加载超时 (${timeout}ms)，继续执行`)
    return false
  }

  /**
   * 等待方法
   */
  async sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  /**
   * 关闭浏览器
   * 采用「优雅关闭 + 超时强制 kill」策略：
   * 先尝试 browser.close()，超过 15 秒未返回则用 SIGKILL 强制结束 Chrome 进程
   * finally 块确保状态一定被清理，避免对象悬挂导致后续任务被永久阻塞
   */
  async close() {
    if (!this.browser) {
      return
    }

    const instance = this.browser
    let pid = null
    try {
      pid = instance.process()?.pid
    } catch (e) {
      // 忽略获取 PID 失败
    }

    logger.info(`正在关闭浏览器 (PID: ${pid})...`)

    try {
      // 15 秒优雅关闭超时，防止 Chrome 进程挂起导致永久卡住
      await Promise.race([
        instance.close(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('CLOSE_TIMEOUT')), 15000))
      ])
      logger.success('浏览器关闭成功')
    } catch (error) {
      logger.error(`浏览器优雅关闭失败: ${error.message}，准备强制结束进程 (PID: ${pid})`)
      try {
        if (pid) {
          // 先尝试杀整个进程组（Chrome 通常自成进程组，能连带清理子进程，避免 CentOS 上僵尸进程残留）
          let groupKilled = false
          try {
            process.kill(-pid, 'SIGKILL')
            groupKilled = true
            logger.warning(`已强制结束 Chrome 进程组 (PGID: ${pid})`)
          } catch (groupErr) {
            // 进程组不存在（Chrome 未自成进程组），回退到只杀主进程
          }
          if (!groupKilled) {
            const proc = instance.process()
            if (proc) {
              proc.kill('SIGKILL')
              logger.warning(`已强制结束 Chrome 主进程 (PID: ${pid})`)
            } else {
              logger.warning('无法获取 Chrome 进程句柄，跳过强制结束（可能已退出）')
            }
          }
        } else {
          logger.warning('无法获取 Chrome PID，跳过强制结束')
        }
      } catch (killError) {
        logger.error(`强制结束进程失败: ${killError.message}`)
      }
    } finally {
      // 无论成功失败，状态必须清理
      this.browser = null
      this.page = null
      this.isLoggedIn = false
    }
  }

  /**
   * 截图保存（用于调试）
   */
  async screenshot(filename) {
    if (this.page) {
      try {
        const fs = require('fs')
        const path = require('path')


        const dir = path.dirname(filename)
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true })
        }

        await this.page.screenshot({ path: filename, fullPage: false })
        logger.info(`截图已保存: ${filename}`)
      } catch (error) {
        logger.warning(`截图保存失败: ${error.message}`)
      }
    }
  }
}

module.exports = BrowserManager
