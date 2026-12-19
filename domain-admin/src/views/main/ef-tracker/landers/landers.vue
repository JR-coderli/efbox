<template>
  <div class="landers-container">
    <!-- 搜索栏 -->
    <div class="search-bar">
      <div class="search-row">
        <div class="search-inputs">
          <div class="search-item">
            <label>关键词</label>
            <el-input
              v-model="filters.keyword"
              placeholder="name/url"
              clearable
              class="search-input"
              @keyup.enter="handleSearch"
              @clear="handleSearch"
            >
              <template #prefix>
                <el-icon><Search /></el-icon>
              </template>
            </el-input>
          </div>
          <div class="search-actions">
            <el-button @click="handleSearch">搜索</el-button>
            <el-button @click="handleReset">重置</el-button>
          </div>
        </div>
        <!-- 供合并页壳组件（landers-tabs.vue）插入系统切换 tab；单独使用时无此插槽内容，不影响布局 -->
        <slot name="tabs"></slot>
        <div class="toolbar-actions">
          <el-button v-if="hasCreateLanderPermission" class="icon-btn" :icon="Plus" circle title="新建落地页" @click="openCreateDialog" />
          <el-button v-if="hasEfBatchReplacePermission" class="icon-btn" :icon="Edit" circle title="批量替换域名" @click="openReplaceDialog" />
          <!-- 列设置 -->
          <el-dropdown trigger="click" :hide-on-click="false">
            <el-button class="icon-btn" :icon="Setting" circle title="列设置" />
            <template #dropdown>
              <el-dropdown-menu class="column-setting-menu">
                <div class="column-setting-header">
                  <span>列设置</span>
                  <el-button link type="primary" size="small" @click="resetColumns">重置</el-button>
                </div>
                <el-scrollbar max-height="350px">
                  <div
                    v-for="(col, index) in columns"
                    :key="col.key"
                    class="column-item"
                    :class="{ 'column-required': col.required, 'dragging': draggingIndex === index }"
                    draggable="true"
                    @dragstart="handleDragStart(index)"
                    @dragover.prevent="handleDragOver(index)"
                    @dragend="handleDragEnd"
                  >
                    <div class="column-drag-handle">
                      <svg viewBox="0 0 24 24">
                        <path d="M11 18c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm-2-8c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0-6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm6 4c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"/>
                      </svg>
                    </div>
                    <el-checkbox :model-value="col.visible" :disabled="col.required" @change="(val) => toggleColumn(col, val)">
                      {{ col.label }}
                    </el-checkbox>
                  </div>
                </el-scrollbar>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </div>
    </div>

    <!-- 数据表格 -->
    <div class="table-container">
      <el-table ref="tableRef" :data="tableData" v-loading="loading" class="google-table" stripe border style="width: 100%">
        <template v-for="col in columns" :key="col.key">
          <el-table-column
            v-if="col.visible"
            :label="col.label"
            :prop="col.prop"
            :width="col.width"
            :min-width="col.minWidth"
            :align="col.align"
            :show-overflow-tooltip="col.showOverflowTooltip"
            :class-name="col.className"
          >
            <!-- Lander 名称列: 外部 LP(is_external=1)名称开头内联"外部"标识(像名称前缀, 非左右分列);
                 行尾行为入口图标(全部行显示; 有数据=浅蓝, 无数据=灰) -->
            <template v-if="col.key === 'name'" #default="{ row }">
              <span class="name-cell"><el-tag v-if="row.is_external === 1" type="warning" size="small" effect="plain" class="ext-badge">外部</el-tag>{{ row.name }}
                <el-icon
                  class="lp-events-btn"
                  :class="{ 'has-data': lidHasData(row.id) }"
                  :title="lidHasData(row.id) ? '用户行为' : '暂无行为数据'"
                  @click.stop="openLpEventsDialog(row)"
                >
                  <DataLine />
                </el-icon>
              </span>
            </template>
            <!-- 截图列 -->
            <template v-else-if="col.key === 'screenshot'" #default="{ row }">
              <div class="shot-wrap">
                <el-image
                  v-if="getImageUrl(row)"
                  :src="getImageUrl(row)"
                  :preview-src-list="[getImageUrl(row)]"
                  fit="cover"
                  preview-teleported
                  hide-on-click-modal
                  class="shot-img"
                />
                <div v-else class="shot-empty">
                  <span class="shot-empty-text">暂无截图</span>
                </div>
                <!-- 唯一的截图入口：悬停时在预览图/暂无截图占位右上角出现的上传图标（与 clickflare 落地页列表一致） -->
                <button
                  class="shot-upload-btn"
                  :disabled="!!uploadLoading[row.id]"
                  :title="uploadLoading[row.id] ? '上传中...' : '上传截图'"
                  @click.stop="triggerUpload(row)"
                >
                  <svg v-if="!uploadLoading[row.id]" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                    <path d="M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z"/>
                  </svg>
                  <svg v-else class="shot-spin" viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                    <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z"/>
                  </svg>
                </button>
              </div>
            </template>
            <!-- URL 地址 -->
            <template v-else-if="col.key === 'url'" #default="{ row }">
              <span v-if="row.url" class="url-link">
                <span class="url-text">{{ row.url }}</span>
                <a class="external-link-btn" title="打开落地页" @click="handleOpenUrlWithLog(row.url)">
                  <svg viewBox="0 0 24 24" class="external-icon">
                    <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
                  </svg>
                </a>
              </span>
              <span v-else>-</span>
            </template>
            <!-- EF 创建时间 -->
            <template v-else-if="col.key === 'created_at'" #default="{ row }">
              <span class="date-text">{{ fmtTime(row.created_at) }}</span>
            </template>
          </el-table-column>
        </template>
        <template #empty>
          <el-empty description="暂无数据" />
        </template>
      </el-table>
      <div class="pagination-wrapper">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
          class="google-pagination"
        />
      </div>
    </div>

    <!-- 批量替换域名弹窗 -->
    <el-dialog
      v-model="replaceDialogVisible"
      title="批量替换落地页域名"
      width="560px"
      :close-on-click-modal="false"
    >
      <el-form label-width="110px">
        <el-form-item label="要替换的域名">
          <el-input v-model="replaceForm.old" placeholder="例如：old.com" clearable />
        </el-form-item>
        <el-form-item label="替换后的域名">
          <el-input v-model="replaceForm.new" placeholder="例如：new.com（留空 = 删除该子串）" clearable />
        </el-form-item>
      </el-form>

      <!-- 预览结果 -->
      <div v-if="previewList !== null" class="preview-area">
        <div class="preview-summary">
          将影响 <b>{{ previewCount }}</b> 条落地页
          <span v-if="previewCount === 0" class="preview-none">（没有匹配的 url）</span>
        </div>
        <div v-if="previewList.length" class="preview-list">
          <div v-for="item in previewList" :key="item.id" class="preview-item">
            <div class="preview-id">#{{ item.id }}</div>
            <div class="preview-url">
              <!-- 点击 URL 新窗口打开预览（带 go=1 签名参数）；只影响打开的字符串，不影响实际替换。
                   span 行内元素：修改前/修改后同一行显示，URL 过长再自然折行 -->
              <span class="before" title="点击在新窗口打开（仅预览）" @click="handleOpenUrl(item.before)">{{ item.before }}</span>
              <span class="after" title="点击在新窗口打开（仅预览）" @click="handleOpenUrl(item.after)">→ {{ item.after }}</span>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <el-button @click="replaceDialogVisible = false">取消</el-button>
        <el-button @click="handlePreview" :loading="previewLoading">预览影响</el-button>
        <el-button type="primary" @click="handleReplace" :loading="replaceLoading" :disabled="!replaceForm.old.trim()">替换</el-button>
      </template>
    </el-dialog>

    <!-- 新建落地页弹窗（谷歌风; 直接插 ab_landers, is_external 由切换按钮控制） -->
    <el-dialog v-model="createDialogVisible" width="520px" :close-on-click-modal="false" class="google-dialog">
      <template #header><div class="g-dialog-header">新建落地页</div></template>
      <div class="g-form">
        <div class="g-form-item">
          <label class="g-label">Lander 名称</label>
          <input v-model="createForm.name" class="g-input" :placeholder="namePlaceholder" maxlength="255" />
        </div>
        <div class="g-form-item">
          <label class="g-label">URL 地址</label>
          <input v-model="createForm.url" class="g-input" placeholder="https://..." />
        </div>
        <div class="g-form-item">
          <label class="g-label">LP 归属</label>
          <div class="g-switch-row">
            <button type="button" class="g-switch" :class="{ active: !createForm.isExternal }" @click="createForm.isExternal = false">eftracker</button>
            <button type="button" class="g-switch" :class="{ active: createForm.isExternal }" @click="createForm.isExternal = true">外部系统</button>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="google-btn google-btn-secondary" @click="createDialogVisible = false">取消</button>
        <button class="google-btn google-btn-primary" @click="handleCreate" :disabled="createLoading || !createForm.name.trim() || !createForm.url.trim()">{{ createLoading ? '创建中…' : '创建' }}</button>
      </template>
    </el-dialog>

    <!-- LP 行为数据弹窗(共享组件; clickflare 落地页列表同款) -->
    <lp-events-dialog
      v-model="lpEventsDialogVisible"
      :lid="lpEventsTarget.lid"
      :lander-name="lpEventsTarget.name"
      :is-external="lpEventsTarget.isExternal"
      :preview-url="lpEventsTarget.previewUrl"
      :lp-url="lpEventsTarget.lpUrl"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Search, Setting, Edit, Plus, DataLine } from '@element-plus/icons-vue'
import SparkMD5 from 'spark-md5'
import { getLanders, getEfLanderScreenshots, uploadEfLanderScreenshot, createLander, getLpEvents } from '@/services/main/ef-tracker'
import LpEventsDialog from './lp-events-dialog.vue'
import { previewEfManualReplace, efManualReplace } from '@/services/main/webpage/landers'
import { createOperationLog } from '@/services/main/system/operation-log'
import { BASE_URL } from '@/services/request/config'
import useLoginStore from '@/stores/login/login'

// ===== 按钮权限（与 clickflare 落地页列表同机制：menu 表 type=3 节点收集的权限码） =====
const loginStore = useLoginStore()
const userPermissions = computed(() => loginStore.permissions || [])
// ef 批量替换域名：权限码 system:ef-tracker:batch，未分配该节点的角色不显示按钮
const hasEfBatchReplacePermission = computed(() => userPermissions.value.includes('system:ef-tracker:batch'))
// 新建落地页（2026-11-13）独立权限码；LP行为字典已独立成页（网页管理菜单），列表不再放入口
const hasCreateLanderPermission = computed(() => userPermissions.value.includes('system:ef-tracker:lander-create'))

const loading = ref(false)
const tableData = ref([])
const total = ref(0)
const tableRef = ref(null)

const pagination = reactive({
  page: 1,
  pageSize: 50
})

// 时区固定 +8（接口按 tz 返回带偏移的 ISO 串；页面不再提供时区选择）
const TZ_PLUS_8 = 8

const filters = reactive({
  keyword: ''
})

// ===== LP 行为入口(2026-11-13): 行自带 lid, 点击弹共享行为数据弹窗 =====
const lpEventsDialogVisible = ref(false)
const lpEventsTarget = reactive({ lid: 0, name: '', isExternal: false, previewUrl: '', lpUrl: '' })

// 入口图标配色(2026-11-16): 每页行的 lid 拉一次 size=1 计数(会话内缓存), >0=浅蓝
const lidEventCounts = reactive({}) // { [lid]: total }

function lidHasData(lid) {
  return (lidEventCounts[lid] || 0) > 0
}

async function fetchLidCounts(lids) {
  const missing = lids.filter((l) => l > 0 && lidEventCounts[l] === undefined)
  if (!missing.length) return
  await Promise.all(
    missing.map(async (lid) => {
      try {
        const res = await getLpEvents({ lid, size: 1 })
        lidEventCounts[lid] = res?.total ?? 0
      } catch {
        lidEventCounts[lid] = 0
      }
    })
  )
}

// 表格数据变化(翻页/搜索/刷新)后, 给本页行补计数
watch(tableData, (rows) => {
  fetchLidCounts((rows || []).map((r) => r.id).filter(Boolean))
})

function openLpEventsDialog(row) {
  if (!row.id) return
  lpEventsTarget.lid = row.id
  lpEventsTarget.name = row.name
  lpEventsTarget.isExternal = row.is_external === 1
  lpEventsTarget.previewUrl = getImageUrl(row) || '' // 弹窗左侧预览图(11-17)
  lpEventsTarget.lpUrl = row.url || ''               // "查看"新窗口打开 LP(带签名参数)
  lpEventsDialogVisible.value = true
}

// 上传按钮的 per-row loading 状态
const uploadLoading = reactive({})

// ===== 列设置（参考 网页管理 > 落地页列表：可勾选显隐 + 拖拽排序 + 重置） =====
// 截图为必选（required）不可关闭
const defaultColumns = [
  { key: 'screenshot', label: '预览图', width: 200, align: 'center', visible: true, required: true },
  { key: 'name', label: 'Lander 名称', prop: 'name', minWidth: 160, align: 'center', showOverflowTooltip: false, className: 'cell-pad', visible: true },
  { key: 'url', label: 'URL 地址', prop: 'url', minWidth: 280, align: 'center', showOverflowTooltip: false, className: 'cell-pad', visible: true },
  { key: 'created_at', label: 'EF 创建时间', prop: 'created_at', width: 200, align: 'center', visible: true }
]
const columns = ref(defaultColumns.map((c) => ({ ...c })))
const draggingIndex = ref(-1)

function toggleColumn(col, val) {
  col.visible = val
}

function resetColumns() {
  columns.value = defaultColumns.map((c) => ({ ...c }))
  draggingIndex.value = -1
}

function handleDragStart(index) {
  draggingIndex.value = index
}

function handleDragOver(index) {
  if (index === draggingIndex.value) return
  const cols = [...columns.value]
  const [moved] = cols.splice(draggingIndex.value, 1)
  cols.splice(index, 0, moved)
  columns.value = cols
  draggingIndex.value = index
}

function handleDragEnd() {
  draggingIndex.value = -1
}

// 拼接截图完整 URL（截图存在本地 domain-api 的 /uploads 下，与外部 /query 无关）
function getFullImageUrl(url) {
  if (!url) return ''
  return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`
}

// 预览图取值：优先对方 ab_landers.preview_url（截图/上传成功时已由后端回写，本身即完整地址），
// 没有再回退本地 ef_lander_screenshots 缓存的相对路径
function getImageUrl(row) {
  if (row.preview_url) return row.preview_url
  if (row.screenshot_url && row.screenshot_status === 'success') return getFullImageUrl(row.screenshot_url)
  return ''
}

// 打开落地页：前端拼 eflp 访问签名（与 clickflare 同一套门禁，逻辑复制自 网页管理>落地页列表）
function handleOpenUrl(url) {
  if (!url) return
  const t = Math.floor(Date.now() / 10000)
  const n = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const raw = `eflp${t}${n}`
  const s = SparkMD5.hash(raw).substring(0, 10)
  const sep = url.includes('?') ? '&' : '?'
  window.open(`${url}${sep}go=1&t=${t}&n=${n}&s=${s}&w=1`, '_blank')
}

// URL 地址列的跳转图标：记录操作日志后打开
// （批量替换弹窗预览里的 URL 点击不记日志，仍走上面的纯打开 handleOpenUrl）
function handleOpenUrlWithLog(url) {
  if (!url) return
  createOperationLog({
    module: 'ef-lander',
    operation: 'open_url',
    description: `链接: ${url}`,
    details: { url: url }
  }).catch(err => console.error('记录日志失败:', err))
  handleOpenUrl(url)
}

// 列表加载后，按当前页 lander id 批量取已缓存的截图，合并到行上
async function fetchScreenshots() {
  const ids = tableData.value.map((r) => r.id)
  if (ids.length === 0) return
  try {
    const res = await getEfLanderScreenshots(ids)
    const map = res?.data || {}
    tableData.value.forEach((r) => {
      const s = map[r.id]
      if (s) {
        r.screenshot_url = s.screenshot_url
        r.screenshot_status = s.screenshot_status
      }
    })
  } catch (e) {
    // 取截图失败不阻塞列表展示
  }
}

// 手动上传截图（点击预览图右上角按钮，弹文件选择）
function triggerUpload(row) {
  if (!row?.id) return
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/jpeg,image/png,image/gif,image/webp'
  input.onchange = async () => {
    const file = input.files && input.files[0]
    if (file) await uploadScreenshot(row, file)
  }
  input.click()
}

async function uploadScreenshot(row, file) {
  uploadLoading[row.id] = true
  try {
    const formData = new FormData()
    formData.append('screenshot', file)
    formData.append('lander_id', row.id)
    formData.append('lander_url', row.url || '')
    const res = await uploadEfLanderScreenshot(formData)
    if (res?.code === 0 && res.data?.screenshot_url) {
      row.screenshot_url = res.data.screenshot_url
      row.screenshot_status = 'success'
      if (res.data.preview_url) row.preview_url = res.data.preview_url
      ElMessage.success('上传成功')
    } else {
      ElMessage.error(res?.message || '上传失败')
    }
  } catch (error) {
    ElMessage.error('上传失败: ' + (error?.message || '网络错误'))
  } finally {
    uploadLoading[row.id] = false
  }
}

// 时间显示：接口固定按 +8 返回（tz=8），T 换空格、去掉毫秒和尾部的时区偏移（+08:00），不标 +8 字样
function fmtTime(s) {
  if (!s) return '-'
  return String(s).replace('T', ' ').replace(/\.\d+/, '').replace(/([+-])(\d{2}):(\d{2})$/, '').replace(/Z$/, '')
}

function buildParams() {
  const p = {
    page: pagination.page,
    size: pagination.pageSize,
    tz: TZ_PLUS_8
  }
  if (filters.keyword) p.keyword = filters.keyword
  return p
}

async function loadData() {
  loading.value = true
  try {
    const result = await getLanders(buildParams())
    tableData.value = result?.list || []
    total.value = result?.total ?? 0
    await fetchScreenshots()
  } catch (error) {
    ElMessage.error('加载失败: ' + (error?.response?.data?.error || error?.message || '网络错误'))
  } finally {
    loading.value = false
  }
}

// 将表格滚动回顶部：等 nextTick（DOM 渲染完新数据后）再重置，
// 复用 el-table 内部 scrollbar（与 clickflare 落地页列表一致）
async function scrollToTableTop() {
  await nextTick()
  tableRef.value?.scrollBarRef?.setScrollTop(0)
}

async function handleSearch() {
  pagination.page = 1

  // 搜索记录操作日志（关键词为空 = 查全部，不记录；记录失败静默，不影响搜索）
  const keyword = filters.keyword.trim()
  if (keyword) {
    createOperationLog({
      module: 'ef-lander',
      operation: 'search',
      description: `关键词: "${keyword}"`,
      details: { keyword }
    }).catch(err => console.error('记录日志失败:', err))
  }

  await loadData()
  await scrollToTableTop()
}

function handleReset() {
  filters.keyword = ''
  pagination.page = 1
  loadData()
}

function handleSizeChange(size) {
  pagination.pageSize = size
  pagination.page = 1
  loadData()
  scrollToTableTop()
}

function handleCurrentChange(page) {
  pagination.page = page
  loadData()
  scrollToTableTop()
}

onMounted(() => {
  loadData()
})

// ===== 新建落地页（POST /landers/create，直接插 ab_landers；is_external 开关控制归属） =====
const createDialogVisible = ref(false)
const createLoading = ref(false)
const createForm = reactive({ name: '', url: '', isExternal: false })

// 名称占位随归属切换: 外部系统加【external】前缀提示(运营命名惯例)
const NAME_TPL = '【rapidsupplys】Cashapp [V9 cashdeposit] # S3 # s3/1/cashapp/v3'
const namePlaceholder = computed(() => createForm.isExternal ? `【external】${NAME_TPL}` : NAME_TPL)

function openCreateDialog() {
  createForm.name = ''
  createForm.url = ''
  createForm.isExternal = false
  createDialogVisible.value = true
}

async function handleCreate() {
  createLoading.value = true
  try {
    const res = await createLander({
      name: createForm.name.trim(),
      url: createForm.url.trim(),
      is_external: createForm.isExternal ? 1 : 0
    })
    ElMessage.success(`创建成功：id=${res.id}（${createForm.isExternal ? '外部' : '本系统'}）${createForm.isExternal ? '，接入码 data-lid=' + res.id : ''}`)
    createDialogVisible.value = false
    pagination.page = 1
    loadData()
    // 记操作日志（与打开 URL 同机制）
    createOperationLog({
      module: 'ef-lander',
      operation: 'create_lander',
      description: `新建落地页 #${res.id}: ${createForm.name.trim()} (is_external=${createForm.isExternal ? 1 : 0})`,
      details: { id: res.id, name: createForm.name.trim(), url: createForm.url.trim(), is_external: createForm.isExternal ? 1 : 0 }
    }).catch(() => {})
  } catch (e) {
    // 409=同名已存在, 后端 error 信息原样透出
    ElMessage.error('创建失败: ' + (e?.response?.data?.error || e?.message || '网络错误'))
  } finally {
    createLoading.value = false
  }
}

// ===== 批量替换域名（POST /landers/replace-url） =====
const replaceDialogVisible = ref(false)
const replaceForm = reactive({ old: '', new: '' })
const previewLoading = ref(false)
const replaceLoading = ref(false)
const previewList = ref(null) // null = 未预览
const previewCount = ref(0)

function openReplaceDialog() {
  replaceForm.old = ''
  replaceForm.new = ''
  previewList.value = null
  previewCount.value = 0
  replaceDialogVisible.value = true
}

// ===== 批量替换域名：走 domain-api 手动替换接口（与域名替换页同一入口），
// 正式执行会在「域名替换」页生成一条 eftracker 记录 =====
async function handlePreview() {
  if (!replaceForm.old.trim()) {
    ElMessage.warning('请输入要替换的域名')
    return
  }
  previewLoading.value = true
  try {
    const res = await previewEfManualReplace(replaceForm.old.trim(), replaceForm.new.trim())
    if (res.code === 0) {
      previewList.value = res.data?.list || []
      previewCount.value = res.data?.count ?? 0
      if (previewCount.value === 0) ElMessage.info('没有匹配的落地页 url')
    } else {
      ElMessage.error(res.message || '预览失败')
    }
  } catch (e) {
    ElMessage.error('预览失败: ' + (e?.message || '网络错误'))
  } finally {
    previewLoading.value = false
  }
}

async function handleReplace() {
  if (!replaceForm.old.trim()) {
    ElMessage.warning('请输入要替换的域名')
    return
  }
  try {
    await ElMessageBox.confirm(
      `确定把所有包含「${replaceForm.old.trim()}」的落地页 url 替换为「${replaceForm.new.trim() || '(空，删除该子串)'}」吗？此操作不可撤销，建议先点「预览影响」核对。`,
      '确认替换',
      { confirmButtonText: '确定替换', cancelButtonText: '取消', type: 'warning' }
    )
  } catch {
    return
  }
  replaceLoading.value = true
  try {
    const res = await efManualReplace(replaceForm.old.trim(), replaceForm.new.trim())
    if (res.code === 0) {
      ElMessage.success(`已替换 ${res.data?.affectedCount ?? 0} 条落地页，已生成替换记录`)
      replaceDialogVisible.value = false
      loadData()
    } else {
      ElMessage.error(res.message || '替换失败')
    }
  } catch (e) {
    ElMessage.error('替换失败: ' + (e?.message || '网络错误'))
  } finally {
    replaceLoading.value = false
  }
}
</script>

<style lang="less" scoped>
/* 页面外壳：对齐 网页管理 > 落地页列表 的风格（灰底 + 白色搜索/表格卡片） */
.landers-container {
  background: #f8f9fa;
  width: 100%;
  box-sizing: border-box;
  height: 100%;
  display: flex;
  flex-direction: column;
  // padding: 12px;

  .search-bar {
    padding: 12px;
    background: #fff;
    border-radius: 12px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
    margin-bottom: 12px;

    .search-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;

      .search-inputs {
        display: flex;
        align-items: center;
        gap: 16px;
        flex: 1;
        flex-wrap: wrap;

        .search-item {
          display: flex;
          align-items: center;
          gap: 8px;

          label {
            font-size: 13px;
            color: #202124;
            white-space: nowrap;
          }

          .search-input {
            width: 200px;

            :deep(.el-input__wrapper) {
              border-radius: 4px;
              border: 1px solid #dadce0;
              box-shadow: none;

              &:hover {
                border-color: #1a73e8;
              }

              &.is-focused {
                border-color: #1a73e8;
                box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.1);
              }
            }
          }
        }

        .search-actions {
          display: flex;
          gap: 6px;
          flex-shrink: 0;

          .el-button {
            height: 32px;
            padding: 0 12px;
            border-radius: 4px;
            font-size: 12px;
            font-weight: 500;
          }
        }
      }

      .toolbar-actions {
        display: flex;
        gap: 4px;
        flex-shrink: 0;
        align-items: center;

        .icon-btn {
          width: 32px;
          height: 32px;
          padding: 0;
          border: 1px solid #dadce0;
          background: #fff;
          color: #5f6368;

          &:hover {
            background: #fff;
            border-color: #1a73e8;
            color: #1a73e8;
          }
        }
      }
    }
  }

  .table-container {
    padding: 0;
    background: #fff;
    border-radius: 8px;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    overflow: hidden;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;

    .pagination-wrapper {
      display: flex;
      justify-content: flex-end;
      margin: 12px 12px 12px 0;
      flex-shrink: 0;
    }

    :deep(.google-table) {
      width: 100%;
      flex: 1;
      display: flex;
      flex-direction: column;

      .el-table__inner-wrapper {
        display: flex;
        flex-direction: column;
        flex: 1;
      }

      .el-table__body-wrapper {
        overflow-x: auto;
        overflow-y: auto;
        flex: 1;
      }

      thead th {
        background: #f8f9fa;
        color: #3c4043;
        font-weight: 500;
        font-size: 13px;
        border-bottom: 1px solid #e8eaed;
        padding: 0 14px;
        height: 40px;

        .cell {
          padding: 0;
          text-align: center;
        }
      }

      tbody tr {
        &:hover {
          background: #f8f9fa;

          td {
            background: #f8f9fa;
          }
        }

        td {
          color: #202124;
          font-size: 13px;
          padding: 0 14px;
          height: 230px;
          vertical-align: middle;
          border-bottom: 1px solid #e8eaed;

          .cell {
            padding: 0;
            white-space: normal;
            word-break: break-all;
            line-height: 1.5;
          }
        }

        td.cell-pad .cell {
          padding: 0 10px;
        }
      }
    }
  }
}

/* 分页按钮样式（与 网页管理 > 落地页列表 一致） */
:deep(.google-pagination) {
  flex-wrap: wrap;

  .el-pagination__total {
    color: #5f6368;
    font-size: 13px;
  }

  .el-pagination__sizes {
    .el-select {
      .el-input__wrapper {
        border-radius: 4px;
        border: 1px solid #dadce0;

        &:hover {
          border-color: #1a73e8;
        }
      }
    }
  }

  .btn-prev,
  .btn-next {
    border-radius: 4px;
    border: 1px solid #dadce0;
    color: #5f6368;
    background: #fff;

    &:hover:not(:disabled) {
      background-color: #f1f3f4;
      color: #1a73e8;
    }

    &:disabled {
      opacity: 0.4;
    }
  }

  .el-pager li {
    border-radius: 4px;
    margin: 0 2px;
    color: #5f6368;
    font-weight: 500;
    min-width: 32px;
    height: 32px;
    line-height: 32px;

    &:hover {
      background-color: #f1f3f4;
    }

    &.is-active {
      background-color: #1a73e8;
      color: #fff;
    }
  }
}

.date-text {
  color: #5f6368;
  font-size: 13px;
}

/* url 单元格：地址文字 + 紧跟其后的跳出图标（inline 流式，图标贴着文字） */
.url-link {
  display: inline;
  word-break: break-all;
  white-space: normal;

  .external-link-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    vertical-align: middle;
    width: 18px;
    height: 18px;
    margin-left: 7px;
    color: #5f6368;
    cursor: pointer;
    border-radius: 4px;
    transition: all 0.2s;

    .external-icon {
      width: 15px;
      height: 15px;
      fill: currentColor;
    }

    &:hover {
      color: #1a73e8;
      background: #e8f0fe;
    }
  }
}

@keyframes btn-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 截图列 */
.shot-wrap {
  position: relative;
  width: 100%;
  height: 230px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
  box-sizing: border-box;
}

.shot-img {
  width: 85%;
  height: 100%;
  border-radius: 4px;
  border: 1px solid #e8eaed;
}

.shot-empty {
  width: 85%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f8f9fa;
  border-radius: 4px;
  border: 1px solid #e8eaed;

  .shot-empty-text {
    color: #9aa0a6;
    font-size: 12px;
  }
}

.shot-upload-btn {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 10;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s, background 0.2s;

  &:hover:not(:disabled) {
    background: rgba(26, 115, 232, 0.9);
  }

  &:disabled {
    cursor: not-allowed;
  }
}

.shot-wrap:hover .shot-upload-btn {
  opacity: 1;
}

.shot-spin {
  animation: btn-spin 0.8s linear infinite;
}

/* 批量替换域名弹窗 */
.preview-area {
  margin-top: 4px;
  padding: 12px;
  background: #f8f9fa;
  border-radius: 8px;
  border: 1px solid #e8eaed;
}

.preview-summary {
  font-size: 13px;
  color: #3c4043;
  margin-bottom: 8px;

  b {
    color: #1a73e8;
  }
}

.preview-none {
  color: #9aa0a6;
}

.preview-list {
  max-height: 260px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.preview-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  background: #fff;
  border: 1px solid #e8eaed;
  border-radius: 6px;
}

.preview-id {
  color: #9aa0a6;
  font-size: 12px;
  flex-shrink: 0;
  padding-top: 2px;
}

.preview-url {
  flex: 1;
  min-width: 0;
  font-size: 12px;

  .before {
    color: #9aa0a6;
    text-decoration: line-through;
    word-break: break-all;
    cursor: pointer;
    margin-right: 6px;

    &:hover {
      color: #5f6368;
    }
  }

  .after {
    color: #1e8e3e;
    word-break: break-all;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }
}

:deep(.el-loading-mask) {
  background-color: rgba(255, 255, 255, 0.8);
  z-index: 1 !important;

  .el-loading-spinner {
    .circular {
      stroke: #1a73e8;
    }

    .el-loading-text {
      color: #5f6368;
      font-size: 13px;
    }
  }
}
</style>

<style>
/* 预览查看器图片尺寸（全局，因为 preview-teleported 把它挂到 body 下） */
.el-image-viewer__canvas {
  .el-image-viewer__img {
    max-width: 65vw !important;
    max-height: 75vh !important;
  }
}

/* 列设置下拉（el-dropdown 会被传送到 body 下，故放全局） */
.column-setting-menu {
  padding: 8px;
  min-width: 200px;
}

.column-setting-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 8px 8px;
  border-bottom: 1px solid #e8eaed;
  margin-bottom: 4px;
  font-size: 13px;
  font-weight: 500;
  color: #202124;
}

.column-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 4px;
  cursor: default;

  &:hover {
    background: #f1f3f4;
  }

  &.dragging {
    opacity: 0.5;
    background: #e8f0fe;
  }

  .column-drag-handle {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    color: #9aa0a6;
    cursor: grab;
    display: flex;
    align-items: center;
    justify-content: center;

    &:active {
      cursor: grabbing;
    }

    svg {
      width: 14px;
      height: 14px;
      fill: currentColor;
    }
  }

  .el-checkbox {
    flex: 1;
  }
}

/* 名称列: "外部"标识内联在名称开头, 像名称前缀(非 flex 布局, 长名称换行时标识仍在文本首行开头) */
.name-cell {
  display: inline;

  .ext-badge {
    margin-right: 4px;
    vertical-align: middle;
  }

  /* LP 行为入口图标: 名称后内联, 默认灰(无数据), 有数据=浅蓝 */
  .lp-events-btn {
    margin-left: 6px;
    font-size: 15px;
    color: #bdc1c6;
    cursor: pointer;
    vertical-align: middle;
    transition: transform 0.2s;

    &.has-data {
      color: #1a73e8;
    }

    &:hover {
      transform: scale(1.15);
    }
  }
}

/* ===== 谷歌风弹窗（新建落地页 / 事件字典, 2026-11-13）: 与 clicks 面板同一设计语言 ===== */

/* 谷歌按钮（从 clicks-panel 同款复制） */
.google-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 16px;
  height: 32px;
  border: none;
  border-radius: 4px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;
  transition: background-color 0.2s;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.google-btn-primary {
  background-color: #1a73e8;
  color: #fff;

  &:hover:not(:disabled) {
    background-color: #1557b0;
  }
}

.google-btn-secondary {
  background-color: #fff;
  color: #5f6368;
  border: 1px solid #dadce0;

  &:hover:not(:disabled) {
    background-color: #f1f3f4;
    color: #202124;
  }
}

/* 弹窗容器: 谷歌标题(左对齐/中字重)+圆角; el-dialog 只当遮罩与关闭行为用 */
:deep(.google-dialog) {
  border-radius: 12px;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;

  .el-dialog__header {
    padding: 18px 24px 8px;
  }

  .el-dialog__body {
    padding: 8px 24px 16px;
  }

  .el-dialog__footer {
    padding: 8px 24px 18px;
    display: flex;
    justify-content: flex-end;
    gap: 16px;
  }
}

.g-dialog-header {
  font-size: 18px;
  font-weight: 500;
  color: #202124;
}

/* 谷歌风表单原子 */
.g-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.g-form-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.g-label {
  font-size: 12px;
  font-weight: 500;
  color: #5f6368;
}

.g-input {
  height: 34px;
  padding: 0 12px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  font-size: 13px;
  color: #202124;
  outline: none;
  transition: border-color 0.2s;
  font-family: inherit;

  &::placeholder { color: #9aa0a6; }
  &:focus { border-color: #1a73e8; box-shadow: 0 0 0 1px #1a73e8 inset; }
  &:disabled { background: #f1f3f4; color: #80868b; cursor: not-allowed; }
}

/* 归属切换(本系统/外部): 分段按钮, 选中蓝底白字 */
.g-switch-row {
  display: inline-flex;
  border: 1px solid #dadce0;
  border-radius: 6px;
  overflow: hidden;
  width: fit-content;
}

.g-switch {
  padding: 7px 16px;
  border: none;
  background: #fff;
  color: #5f6368;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;

  &.active { background: #1a73e8; color: #fff; }
  &:not(.active):hover { background: #f1f3f4; }
}

/* 浅蓝信息条 */
.g-alert {
  background: #e8f0fe;
  color: #174ea6;
  font-size: 12px;
  line-height: 1.7;
  padding: 10px 14px;
  border-radius: 8px;
}
</style>
