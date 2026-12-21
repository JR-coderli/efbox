import { getEntireMenus, getEntireRoles } from '@/services/main/main'
import { defineStore } from 'pinia'
import { postPageListData } from '@/services/main/system/system'
import { localCache } from '@/utils/cache'

// ⚠️ 故意换成新 key(旧的是 main/headerVisible, 2026-12-21 作废): 旧 key 里存过"显示"的用户,
// 更新后一律按默认隐藏处理; 只有再手动点一次显示, 才会写进新 key、刷新后保持显示
const HEADER_VISIBLE_KEY = 'main/headerVisible.v2'


const useMainStore = defineStore('main', {
  state: () => ({
    entireRoles: [],
    entireMenus: [],
    customersList: [],

    // 顶栏默认隐藏; 用户点侧栏底部开关显示后记到本地缓存(新 key), 刷新后保持显示(用户 2026-12-21)
    isHeaderVisible: localCache.getCache(HEADER_VISIBLE_KEY) ?? false
  }),
  actions: {
    async fetchEntireDataAction() {

      // 角色列表 与 菜单全集 互不依赖，并行请求
      const [rolesResult, menusResult] = await Promise.all([
        getEntireRoles(),
        getEntireMenus()
      ])



      // 错误响应（如 token 过期）没有 data.list：保持空数组，不抛错
      this.entireRoles = rolesResult?.data?.list || []
      this.entireMenus = menusResult?.data?.list || []

    },

    async postPageListAction(pageName, queryInfo, listType = "list") {
      const pageListResult = await postPageListData(pageName, queryInfo, listType)

      this.customersList = pageListResult?.data?.list || []

      return this.customersList
    },

    toggleHeaderVisible(visible) {
      this.isHeaderVisible = visible !== undefined ? visible : !this.isHeaderVisible
      localCache.setCache(HEADER_VISIBLE_KEY, this.isHeaderVisible)
    },
  }
})

export default useMainStore