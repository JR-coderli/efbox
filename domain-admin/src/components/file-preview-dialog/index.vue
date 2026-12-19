<template>
  <!-- 图片(无论列表全为图片还是混合类型, 只要当前项是图片): 始终走 Element Plus 全屏图片查看器,
       保持原本干净无白底的全屏预览体验(缩放/旋转/拖动/ESC 关闭);
       多附件时原生显示左右切换箭头、底部序号+文件名指示器, 支持键盘 ←/→ 切换;
       切到非图片(PDF/表格等)时通过 @switch 自动无缝切换至下方弹窗预览 -->
  <el-image-viewer
    v-if="viewerVisible"
    :url-list="viewerUrlList"
    :initial-index="activeIndex"
    :show-progress="hasMultiple"
    :z-index="10010"
    teleported
    hide-on-click-modal
    close-on-press-escape
    @switch="onViewerSwitch"
    @close="closeViewer"
  >
    <template v-if="hasMultiple" #progress="{ activeIndex: vIdx, total }">
      <div class="fp-viewer-progress">
        <span class="fp-viewer-counter">{{ vIdx + 1 }} / {{ total }}</span>
        <span v-if="fileList[vIdx]?.filename" class="fp-viewer-name" :title="fileList[vIdx].filename">
          {{ fileList[vIdx].filename }}
        </span>
      </div>
    </template>
  </el-image-viewer>

  <!-- 非图片(PDF / xlsx·xls·csv 表格 / 其他): 白色底页内弹窗, 替代 window.open 新窗口。
       固定高度 + 弹性布局: 顶边距 4vh + 82vh < 100vh 不出滚动条; destroy-on-close 关闭即卸载 iframe / 大表格 DOM -->
  <el-dialog
    v-model="visible"
    :z-index="10010"
    width="86%"
    top="4vh"
    style="max-width: 1400px;"
    class="file-preview-dialog"
    destroy-on-close
    @closed="onDialogClosed"
  >
    <template #header>
      <div class="fp-header">
        <span class="fp-title" :title="file.filename">{{ file.filename }}</span>
        <span v-if="hasMultiple" class="fp-header-indicator">{{ activeIndex + 1 }} / {{ fileList.length }}</span>
      </div>
    </template>

    <!-- 多附件左右切换指示箭头（对齐 el-image-viewer 视觉风格，置于弹窗两侧不遮挡内容） -->
    <template v-if="hasMultiple">
      <button
        type="button"
        class="fp-nav-btn fp-nav-prev"
        title="上一个附件 (←)"
        aria-label="上一个附件"
        @click.stop="goPrev"
      >
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" fill="currentColor" />
        </svg>
      </button>
      <button
        type="button"
        class="fp-nav-btn fp-nav-next"
        title="下一个附件 (→)"
        aria-label="下一个附件"
        @click.stop="goNext"
      >
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" fill="currentColor" />
        </svg>
      </button>
    </template>

    <!-- 表格: sheet 切换 + 行数提示 -->
    <div v-if="kind === 'sheet' && !loading" class="fp-toolbar">
      <div v-if="sheetNames.length > 1" class="fp-sheet-tabs">
        <button
          v-for="(name, i) in sheetNames"
          :key="i"
          class="fp-sheet-tab"
          :class="{ active: i === activeSheet }"
          type="button"
          :title="name"
          @click="switchSheet(i)"
        >{{ name }}</button>
      </div>
      <span class="fp-hint">{{ sheetHint }}</span>
    </div>

    <div ref="stageRef" class="fp-stage">
      <div v-if="loading" class="fp-center">加载中…</div>
      <iframe
        v-else-if="kind === 'pdf'"
        :key="file.url"
        :src="file.url"
        class="fp-pdf"
        title="PDF preview"
      />
      <template v-else-if="kind === 'sheet'">
        <table v-if="rows.length" class="fp-sheet">
          <tbody>
            <tr v-for="(row, r) in rows" :key="r">
              <td v-for="(cell, c) in row" :key="c" :title="cell">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
        <div v-else class="fp-center">表格为空或无法解析，请 <a :href="file.url" target="_blank" rel="noopener">在新窗口打开</a></div>
      </template>
      <div v-else class="fp-center">该文件类型暂不支持页内预览，请 <a :href="file.url" target="_blank" rel="noopener">在新窗口打开</a></div>
    </div>

    <template #footer>
      <div class="fp-footer">
        <div v-if="hasMultiple" class="fp-footer-nav">
          <button type="button" class="fp-footer-nav-btn" title="上一个附件 (←)" @click="goPrev">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" fill="currentColor" />
            </svg>
            <span>上一个</span>
          </button>
          <span class="fp-footer-counter">{{ activeIndex + 1 }} / {{ fileList.length }}</span>
          <button type="button" class="fp-footer-nav-btn" title="下一个附件 (→)" @click="goNext">
            <span>下一个</span>
            <svg viewBox="0 0 24 24" width="16" height="16">
              <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" fill="currentColor" />
            </svg>
          </button>
        </div>
        <div class="fp-footer-actions">
          <a class="fp-open-new" :href="file.url" target="_blank" rel="noopener">在新窗口打开</a>
          <el-button @click="visible = false">关闭</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, computed, nextTick, watch, onUnmounted } from 'vue'

/**
 * 文件页内预览。付款管理 / 收款管理共用。
 * 用法: <FilePreviewDialog ref="fpRef" />
 *   单文件: fpRef.value.open({ url, filename, mimetype? })
 *   多文件: fpRef.value.open({ list: [{ url, filename, mimetype? }, ...], index? })
 *     - 当前附件为图片 → 干净无白底的全屏图片查看器(el-image-viewer)
 *     - 当前附件为 PDF / xlsx·xls·csv / 其他 → 白色底页内预览弹窗(el-dialog)
 *     - 多附件时两种视图均支持左右指示器箭头、序号提示及键盘 ←/→ 切换，跨图片与非图片自动互切
 */

// 非图片项在 el-image-viewer 的占位图(1x1 透明像素), 保证 urlList 长度与完整附件列表一致以启用左右箭头,
// 同时切到非图片项时立刻通过 @switch 卸载 viewer 转入弹窗, 避免发出无效图片请求或闪现裂图
const EMPTY_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

const viewerVisible = ref(false)
const visible = ref(false)
const fileList = ref([])
const activeIndex = ref(0)
const kind = ref('other') // image | pdf | sheet | other
const loading = ref(false)

// el-image-viewer 仅在内部 hide() 时恢复 body.style.overflow, 若由父组件 v-if 卸载(如切往 PDF 弹窗)需手动恢复
let savedBodyOverflow = ''

const file = computed(() => fileList.value[activeIndex.value] || { url: '', filename: '', mimetype: '' })
const hasMultiple = computed(() => fileList.value.length > 1)
const viewerUrlList = computed(() =>
  fileList.value.map(item => (detectKind(item) === 'image' ? item.url : EMPTY_PIXEL))
)

// ===== 类型识别 =====
const IMG_EXT = /\.(jpe?g|png|gif|webp|bmp|svg|avif)$/i
const SHEET_EXT = /\.(xlsx|xlsm|xls|csv)$/i
function detectKind(f) {
  const name = f?.filename || ''
  const mime = f?.mimetype || ''
  if (IMG_EXT.test(name) || mime.startsWith('image/')) return 'image'
  if (/\.pdf$/i.test(name) || mime === 'application/pdf') return 'pdf'
  if (SHEET_EXT.test(name)) return 'sheet'
  return 'other'
}

// ===== 对外: open({ url, filename, mimetype } | { list, index }) =====
function open(payload) {
  reset()
  if (!payload) return

  let items = []
  let startIdx = 0

  if (Array.isArray(payload.list) && payload.list.length > 0) {
    const rawIdx = typeof payload.index === 'number' ? payload.index : 0
    let mappedIdx = 0
    for (let i = 0; i < payload.list.length; i++) {
      const item = payload.list[i]
      if (!item || !item.url) continue
      if (i === rawIdx) mappedIdx = items.length
      items.push({
        url: item.url,
        filename: item.filename || '',
        mimetype: item.mimetype || ''
      })
    }
    startIdx = Math.max(0, Math.min(mappedIdx, items.length - 1))
  } else if (payload.url) {
    items = [{
      url: payload.url,
      filename: payload.filename || '',
      mimetype: payload.mimetype || ''
    }]
    startIdx = 0
  }

  if (!items.length) return

  fileList.value = items
  activeIndex.value = startIdx
  showCurrentItem()
}

function isOpen() {
  return viewerVisible.value || visible.value
}
defineExpose({ open, isOpen })

// 按当前索引对应文件的类型决定使用全屏图片查看器还是白底弹窗
function showCurrentItem() {
  const cur = file.value
  if (!cur?.url) return

  const curKind = detectKind(cur)
  if (curKind === 'image') {
    kind.value = 'image'
    visible.value = false
    if (!viewerVisible.value) {
      savedBodyOverflow = document.body.style.overflow
      viewerVisible.value = true
    }
    return
  }

  // 非图片: 若先前在图片查看器中, 先卸载查看器并恢复 body overflow, 再打开弹窗
  if (viewerVisible.value) {
    viewerVisible.value = false
    document.body.style.overflow = savedBodyOverflow
  }
  visible.value = true
  loadCurrentDialogFile()
}

function onViewerSwitch(idx) {
  activeIndex.value = idx
  const cur = fileList.value[idx]
  if (!cur) return
  if (detectKind(cur) !== 'image') {
    // 切到了 PDF / 表格等非图片附件: 立即切到白底弹窗预览
    viewerVisible.value = false
    document.body.style.overflow = savedBodyOverflow
    visible.value = true
    loadCurrentDialogFile()
  }
}

function closeViewer() {
  viewerVisible.value = false
  if (!visible.value) {
    reset()
  }
}

function onDialogClosed() {
  // 若是从弹窗切到全屏图片查看器(或已重新打开), 不要清空状态
  if (viewerVisible.value || visible.value) return
  reset()
}

// ===== 弹窗模式多附件切换 =====
function goPrev() {
  if (!hasMultiple.value) return
  const len = fileList.value.length
  activeIndex.value = (activeIndex.value - 1 + len) % len
  showCurrentItem()
}

function goNext() {
  if (!hasMultiple.value) return
  const len = fileList.value.length
  activeIndex.value = (activeIndex.value + 1) % len
  showCurrentItem()
}

let loadSeq = 0
function loadCurrentDialogFile() {
  const cur = file.value
  loadSeq++
  loading.value = false
  rows.value = []
  sheetNames.value = []
  activeSheet.value = 0
  totalRows.value = 0
  workbook = null

  if (!cur?.url) {
    kind.value = 'other'
    return
  }

  kind.value = detectKind(cur)
  if (kind.value === 'sheet') {
    loadWorkbook(cur.url, cur.filename, loadSeq)
  }
  nextTick(() => {
    const st = stageRef.value
    if (st) {
      st.scrollLeft = 0
      st.scrollTop = 0
    }
  })
}

function reset() {
  loadSeq++
  if (viewerVisible.value) {
    viewerVisible.value = false
    document.body.style.overflow = savedBodyOverflow
  }
  fileList.value = []
  activeIndex.value = 0
  kind.value = 'other'
  loading.value = false
  rows.value = []
  sheetNames.value = []
  activeSheet.value = 0
  totalRows.value = 0
  workbook = null
}

// ===== 弹窗模式键盘 ← / → 切换 =====
function onDialogKeydown(e) {
  if (!visible.value || !hasMultiple.value) return
  const tag = e.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
  if (e.key === 'ArrowLeft') {
    e.preventDefault()
    goPrev()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    goNext()
  }
}

watch(visible, (val) => {
  if (val) {
    window.addEventListener('keydown', onDialogKeydown)
  } else {
    window.removeEventListener('keydown', onDialogKeydown)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onDialogKeydown)
  if (viewerVisible.value) {
    document.body.style.overflow = savedBodyOverflow
  }
})

// ===== 表格预览(xlsx / xls / csv) =====
// SheetJS 用动态 import 懒加载: 只有真的预览表格时才拉这个包(独立 chunk, 不进首屏)。
// 解析完全在浏览器内完成, 文件不经过任何第三方在线预览服务(财务文件不出本机)。
// raw:false 取单元格"显示文本"(日期/数字按表格里的格式), blankrows:false 跳过空行
const rows = ref([])
const sheetNames = ref([])
const activeSheet = ref(0)
const totalRows = ref(0)
const stageRef = ref(null)
let workbook = null
let xlsxMod = null
const MAX_PREVIEW_ROWS = 2000 // 超大表只渲染前 N 行, 避免几万个 <td> 卡死弹窗
const sheetHint = computed(() => {
  if (!totalRows.value) return ''
  return totalRows.value > MAX_PREVIEW_ROWS
    ? `共 ${totalRows.value} 行，仅显示前 ${MAX_PREVIEW_ROWS} 行`
    : `共 ${totalRows.value} 行`
})

async function loadWorkbook(url, filename, seq) {
  loading.value = true
  try {
    const [mod, res] = await Promise.all([import('xlsx'), fetch(url)])
    if (seq !== loadSeq) return
    if (!res.ok) throw new Error('HTTP ' + res.status)
    xlsxMod = mod
    const buf = await res.arrayBuffer()
    if (seq !== loadSeq) return
    // CSV 是纯文本: SheetJS 对无 BOM 的字节数组默认按 Latin-1 解码, 中文会乱码 → 自己解码后以字符串传入;
    // xlsx / xls 是二进制(内部 UTF-8 / UTF-16), 直接 arrayBuffer
    workbook = /\.csv$/i.test(filename || '')
      ? xlsxMod.read(decodeText(buf), { type: 'string' })
      : xlsxMod.read(buf, { type: 'array' })
    sheetNames.value = workbook.SheetNames.slice()
    activeSheet.value = 0
    renderActiveSheet()
  } catch (err) {
    if (seq !== loadSeq) return
    console.error('[file-preview] 表格解析失败:', err)
    rows.value = []
  } finally {
    if (seq === loadSeq) {
      loading.value = false
    }
  }
}

// 文本解码: 先按 UTF-8 严格解码(含非法字节序列则抛错), 失败再按 GBK——
// 中文 Windows 的 Excel "另存为 CSV" 默认是 GBK 编码, 两种来源的 CSV 都要能正常显示
function decodeText(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    try {
      return new TextDecoder('gbk').decode(buf)
    } catch {
      return new TextDecoder().decode(buf)
    }
  }
}

function renderActiveSheet() {
  if (!workbook || !xlsxMod || !sheetNames.value.length) { rows.value = []; totalRows.value = 0; return }
  const ws = workbook.Sheets[sheetNames.value[activeSheet.value]]
  if (!ws || !ws['!ref']) { rows.value = []; totalRows.value = 0; return }
  const all = xlsxMod.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false })
  totalRows.value = all.length
  rows.value = all.slice(0, MAX_PREVIEW_ROWS)
}

function switchSheet(i) {
  if (i === activeSheet.value) return
  activeSheet.value = i
  renderActiveSheet()
  nextTick(() => { const st = stageRef.value; if (st) { st.scrollLeft = 0; st.scrollTop = 0 } })
}
</script>

<style lang="less">
/* 全局样式(不加 scoped): el-dialog / el-image-viewer 是组件根节点且经 EP 内部 teleport 渲染, scoped 的 :deep() 拿不到祖先作用域属性,
   弹窗的固定高度等规则会静默失效。所有类名带 fp- / file-preview-dialog 前缀, 不会与其他页面冲突 */

/* 固定高度 + 弹性布局: 顶边距 4vh + 弹窗 82vh < 100vh, 不会把遮罩层撑出滚动条; 去掉 EP 默认 margin-bottom:50px。
   header/footer 不收缩, body 弹性填充 */
.file-preview-dialog {
  height: 82vh;
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  position: relative;

  .el-dialog__header,
  .el-dialog__footer { flex-shrink: 0; }
  .el-dialog__body { flex: 1; min-height: 0; padding: 10px 16px; display: flex; flex-direction: column; }
}

.fp-header {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding-right: 28px;
}

.fp-title {
  font-size: 16px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fp-header-indicator {
  flex-shrink: 0;
  padding: 2px 10px;
  border-radius: 12px;
  background: #e8f0fe;
  color: #1a73e8;
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
}

/* 弹窗两侧左右切换箭头（与 el-image-viewer__prev/__next 视觉统一） */
.fp-nav-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 50%;
  background-color: rgba(96, 98, 102, 0.85);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 20;
  transition: background-color 0.15s, transform 0.15s;

  &:hover {
    background-color: rgba(32, 33, 36, 0.92);
    transform: translateY(-50%) scale(1.06);
  }

  &:active {
    transform: translateY(-50%) scale(0.96);
  }
}

.fp-nav-prev { left: -56px; }
.fp-nav-next { right: -56px; }

@media (max-width: 960px) {
  .fp-nav-prev { left: 10px; }
  .fp-nav-next { right: 10px; }
}

/* 全屏图片查看器的进度指示器胶囊 */
.el-image-viewer__progress {
  border-radius: 16px !important;
  opacity: 1 !important;
}

.fp-viewer-progress {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 14px;
  border-radius: 16px;
  background: rgba(32, 33, 36, 0.78);
  color: #fff;
  font-size: 13px;
  line-height: 1.4;
  white-space: nowrap;
  max-width: 72vw;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}

.fp-viewer-counter {
  font-weight: 600;
  flex-shrink: 0;
}

.fp-viewer-name {
  opacity: 0.88;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 图片查看器里图片最大占 65vw × 75vh —— 与落地页列表(landers.vue 的全局规则)一致, 这里再声明一份保证未进过该页时也生效 */
.el-image-viewer__canvas .el-image-viewer__img {
  max-width: 65vw !important;
  max-height: 75vh !important;
}

.fp-toolbar {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  margin-bottom: 8px;
}

.fp-hint {
  margin-left: auto;
  font-size: 12px;
  color: #9aa0a6;
}

.fp-sheet-tabs {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  max-width: 70%;
}

.fp-sheet-tab {
  height: 26px;
  padding: 0 10px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: #fff;
  color: #5f6368;
  font-size: 12px;
  cursor: pointer;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &:hover { background: #f1f3f4; }
  &.active { background: #e8f0fe; border-color: #1a73e8; color: #1a73e8; }
}

.fp-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: auto;
  position: relative;
  background: #f8f9fa;
  border: 1px solid #e8eaed;
  border-radius: 6px;
}

.fp-pdf {
  flex: 1;
  width: 100%;
  border: 0;
  background: #fff;
}

.fp-sheet {
  margin: auto;
  border-collapse: collapse;
  background: #fff;
  font-size: 12px;
  font-family: ui-monospace, "JetBrains Mono", "SF Mono", Consolas, Menlo, monospace;
  flex-shrink: 0;

  td {
    border: 1px solid #e0e0e0;
    padding: 4px 8px;
    white-space: nowrap;
    max-width: 360px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.fp-center {
  margin: auto;
  color: #909399;
  font-size: 14px;

  a { color: var(--el-color-primary); }
}

.fp-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.fp-footer-nav {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.fp-footer-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: #fff;
  color: #3c4043;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s, color 0.15s, background-color 0.15s;

  &:hover {
    border-color: #1a73e8;
    color: #1a73e8;
    background: #f0f5ff;
  }
}

.fp-footer-counter {
  font-size: 13px;
  font-weight: 500;
  color: #5f6368;
  min-width: 44px;
  text-align: center;
  user-select: none;
}

.fp-footer-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
}

.fp-open-new {
  margin-right: 12px;
  font-size: 13px;
  color: var(--el-color-primary);
  text-decoration: none;

  &:hover { text-decoration: underline; }
}
</style>
