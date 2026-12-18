const domainPurposeInheritService = require('../service/domain-purpose-inherit.service')

/**
 * 域名 purpose 继承控制器（手动触发入口）。
 * 自动流程在替换成功后由替换服务内部调用，这里提供手动补偿接口：
 * 自动继承失败或历史遗留数据需要补改标签时使用。
 */
class DomainPurposeInheritController {
  /**
   * 按替换记录 ID 手动触发 purpose 继承
   * body: { record_id }
   */
  async inheritByRecord(ctx) {
    const { record_id } = ctx.request.body

    if (!record_id) {
      ctx.body = { code: 400, message: 'record_id 不能为空', data: null }
      return
    }

    const result = await domainPurposeInheritService.inheritByRecordId(record_id)
    ctx.body = { code: result.success ? 0 : 500, message: result.message, data: result }
  }

  /**
   * 按域名对手动触发 purpose 继承
   * body: { dangerous_domain, replacement_domain }
   */
  async inherit(ctx) {
    const { dangerous_domain, replacement_domain } = ctx.request.body

    if (!dangerous_domain || !replacement_domain) {
      ctx.body = { code: 400, message: 'dangerous_domain 和 replacement_domain 不能为空', data: null }
      return
    }

    const result = await domainPurposeInheritService.inheritPurpose(dangerous_domain, replacement_domain)
    ctx.body = { code: result.success ? 0 : 500, message: result.message, data: result }
  }

  /**
   * 两侧终态裁决（幂等，可反复调）：按危险域名检查 Clickflare + ef-tracker 两侧替换记录，
   * 两侧全部成功/未使用 → 继承 purpose；任一侧失败 → 放弃；还有在跑的 → 等待。
   * 只裁决"本轮"（replacement_domain 对应）的记录，历史轮次的 failed/partial 不影响本轮。
   * 供 url_detection_database 在两侧替换流程发完后兜底调用（Clickflare 侧是异步队列，
   * 若 ef 侧先完成时裁决发现对侧还在跑，就没人再触发了——脚本兜底这一次解决该空窗）。
   * body: { dangerous_domain, replacement_domain?, unused_sides?: ['clickflare'|'eftracker'],
   *         unstarted_sides?: ['clickflare'|'eftracker'] }   // unstarted_sides = 本轮未发起替换的侧，该侧无记录时不等待
   */
  async resolve(ctx) {
    const { dangerous_domain, replacement_domain, unused_sides, unstarted_sides } = ctx.request.body

    if (!dangerous_domain) {
      ctx.body = { code: 400, message: 'dangerous_domain 不能为空', data: null }
      return
    }

    const result = await domainPurposeInheritService.resolveAfterSideFinished(dangerous_domain, {
      replacementDomain: replacement_domain || undefined,
      unusedSides: unused_sides,
      unstartedSides: unstarted_sides
    })
    ctx.body = { code: 0, message: result.message, data: result }
  }
}

module.exports = new DomainPurposeInheritController()
