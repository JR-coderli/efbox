<template>
  <div class="google-content">
    <!-- 内容卡片 -->
    <div class="content-card">
      <!-- 搜索栏 -->
      <div class="filter-section">
        <div class="filter-row">
          <div class="filter-items">
            <el-form :inline="true" class="filter-form" @submit.prevent>
              <el-form-item label="时区">
                <el-select v-model="tz" style="width: 130px" @change="handleSearch">
                  <el-option v-for="o in tzOptions" :key="o.value" :label="o.label" :value="o.value" />
                </el-select>
              </el-form-item>
              <el-form-item label="日期">
                <el-date-picker
                  v-model="dateRange"
                  type="daterange"
                  start-placeholder="开始日期"
                  end-placeholder="结束日期"
                  clearable
                  style="width: 240px"
                  @change="handleSearch"
                />
              </el-form-item>
              <!-- mid/tid/oid/lid/path_code 的精确查询已集成到多级表头第二行，此处不再重复放输入框 -->
            </el-form>
          </div>
          <div class="filter-actions">
            <!-- 漏斗筛选指示已移入漏斗列表头(2026-11-20): 不在按钮区旁显示 -->
            <el-popover
              trigger="click"
              placement="bottom-end"
              :width="260"
              popper-class="clicks-col-popover"
              @after-enter="onPanelShown"
              @hide="onPanelHidden"
            >
              <template #reference>
                <button class="google-btn google-btn-secondary" title="配置列（显示 / 排序）">
                  <svg class="btn-icon" viewBox="0 0 24 24">
                    <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
                  </svg>
                </button>
              </template>
              <div class="col-config-panel">
                <div class="col-config-header">
                  <span>列配置</span>
                  <button class="col-reset-btn" @click="resetColumns">重置</button>
                </div>
                <ul ref="colListRef" class="col-config-list">
                  <li v-for="col in columns" :key="col.key" class="col-config-item" :class="{ 'is-hidden': !col.visible }">
                    <span class="col-drag-handle" title="拖拽排序">
                      <svg class="grip-icon" viewBox="0 0 10 16"><circle cx="2.5" cy="3" r="1.2"/><circle cx="2.5" cy="8" r="1.2"/><circle cx="2.5" cy="13" r="1.2"/><circle cx="7.5" cy="3" r="1.2"/><circle cx="7.5" cy="8" r="1.2"/><circle cx="7.5" cy="13" r="1.2"/></svg>
                    </span>
                    <el-checkbox v-model="col.visible" @change="persistColumns">{{ col.label }}</el-checkbox>
                  </li>
                </ul>
              </div>
            </el-popover>
            <button
              class="google-btn"
              :class="timelineVisible ? 'google-btn-primary' : 'google-btn-secondary'"
              @click="toggleTimeline"
              title="时间桶点击量统计：排查负载告警时用，看点击量按时间的分布"
            >
              <span>时间线</span>
            </button>
            <button class="google-btn google-btn-secondary" @click="handleRefresh" :disabled="loading || refreshCountdown > 0">
              <svg class="btn-icon" :class="{ 'is-loading': loading }" viewBox="0 0 24 24">
                <path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/>
              </svg>
              <span>{{ refreshCountdown > 0 ? `刷新中 ${refreshCountdown}s` : '刷新' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 时间桶点击量统计弹层（时间线按钮触发，排查负载告警用） -->
      <div v-if="timelineVisible" class="timeline-panel" v-loading="timelineLoading">
        <div class="timeline-header">
          <span class="timeline-title">时间桶点击量统计</span>
          <div class="timeline-ranges">
            <button
              v-for="r in TIMELINE_RANGES"
              :key="r.key"
              class="timeline-range-btn"
              :class="{ active: timelineRange === r.key }"
              @click="switchTimelineRange(r.key)"
            >{{ r.label }}</button>
          </div>
          <span class="timeline-meta" v-if="timelineData">{{ timelineData.start }} ~ {{ timelineData.end }} · 桶 {{ timelineData.bucket }}</span>
          <div class="timeline-buckets">
            <button
              v-for="b in timelineBuckets"
              :key="b"
              class="timeline-bucket-btn"
              :class="{ active: timelineBucket === b }"
              @click="switchTimelineBucket(b)"
            >{{ b }}</button>
            <!-- 四个视图开关: 总点击(clicks) / 独立点击(u_clicks) / LP展示(到达的点击数) / LP到达率(%)
                 任一 LP 开关开启 → 请求带 with_lp=1；用于发现域名被标记 / LP 服务器挂导致的到达率断崖 -->
            <button
              class="timeline-bucket-btn lp-toggle"
              :class="{ active: timelineShowTotal }"
              @click="toggleTimelineSeries('total')"
              title="总点击：clicks（不去重的点击行数，与点击日志页一致）"
            >总点击</button>
            <button
              class="timeline-bucket-btn"
              :class="{ active: timelineShowUnique }"
              @click="toggleTimelineSeries('unique')"
              title="独立点击：u_clicks（media_click_id 去重）"
            >独立点击</button>
            <button
              class="timeline-bucket-btn"
              :class="{ active: timelineShowLP }"
              @click="toggleTimelineSeries('lp')"
              title="LP展示：到达的点击数（着陆按系统点击 id 去重），开启后请求带 with_lp"
            >LP展示</button>
            <button
              class="timeline-bucket-btn"
              :class="{ active: timelineShowRate }"
              @click="toggleTimelineSeries('rate')"
              title="LP到达率：到达率% = 到达的点击数 ÷ 点击数（分母不去重、分子按点击去重）"
            >LP到达率</button>
          </div>
        </div>
        <div ref="timelineChartRef" class="timeline-chart"></div>
        <div class="timeline-hint">{{ timelineHint }}</div>
      </div>

      <!-- 表格 -->
      <div class="table-wrapper" ref="tableWrapperRef">
        <!-- 加载蒙版：盖在表格上，每行行首一枚「圆环+Loading」动画（不受 td 宽度限制） -->
        <div v-if="loading" class="rows-loading-mask">
          <div v-for="i in pagination.pageSize" :key="i" class="rows-loading-row">
            <cell-loading />
          </div>
        </div>
        <el-table ref="tableRef" :data="tableData" class="google-table" border :max-height="tableMaxHeight" :tooltip-options="{ popperClass: 'clicks-overflow-tooltip' }">
          <template v-for="col in visibleColumns" :key="col.key">
            <!-- 所有列统一两级表头（多级表头）：第一行列名、第二行过滤行——type=filter 列内嵌精确查询输入框，其余列空白，形似 Clickflare -->
            <el-table-column :label="col.label" :align="col.align">
            <!-- 漏斗列: 多级表头第二行 = 筛选状态提示(2026-11-20 用户拍板: 提示放本列表头, 不放别处) -->
            <el-table-column
              v-if="col.type === 'funnel'"
              :min-width="col.minWidth"
              :align="col.align"
              class-name="col-funnel"
            >
              <template #header>
                <div v-if="funnelStepFilter" class="funnel-filter-chip" @click.stop>
                  {{ funnelStepLabel }}
                  <span class="chip-close" title="取消该过滤" @click="filterByFunnelStep(funnelStepFilter)">×</span>
                </div>
              </template>
              <template #default="{ row }">
                <!-- 老用户描框(2026-12-03 改版, 用户要求与 cloak 同款): 命中老用户重定向(is_returning=1)时整条漏斗链外
                     蓝色描框 + 顶部可点击标签"老用户"(点击 = funnel_step=returning 筛选)。框全程——它影响的是起点决策 -->
                <span v-if="row.funnel" class="returning-group" :class="{ 'is-returning': row.is_returning === 1 }">
                  <span
                    v-if="row.is_returning === 1"
                    class="cloak-label returning-label funnel-clickable"
                    data-tip="老用户: 命中老用户重定向, 送到指定 LP+Offer(不参与正常加权)。点击筛选全部老用户点击"
                    @click="filterByFunnelStep('returning')"
                  >老用户</span>
                <div
                  class="funnel-chain"
                  @mouseover="onStepOver"
                  @mousemove="onStepMove"
                  @mouseout="onStepOut"
                >
                  <template v-if="isDirectPath(row.funnel)">
                    <!-- 路径2：媒体点击 › Offer › 转化 › 下发（直连，未经 LP）-->
                    <span class="funnel-step fs-ok" :data-tip="stepBoolTitle('媒体点击', true, row.created_at)">媒体点击</span>
                    <span class="funnel-arrow">›</span>
                    <span
                      class="funnel-step fs-ok funnel-clickable"
                      data-tip="Offer: 直连路径 (未经 LP)"
                      @click="filterByFunnelStep('direct')"
                    >Offer</span>
                    <span class="funnel-arrow">›</span>
                    <span
                      class="funnel-step"
                      :class="[stepBoolClass(row.funnel.converted), 'funnel-clickable']"
                      :data-tip="stepBoolTitle('转化', row.funnel.converted, row.funnel.converted_at)"
                      @click="filterByFunnelStep('converted')"
                    >转化</span>
                    <span class="funnel-arrow">›</span>
                    <span
                      class="funnel-step funnel-clickable"
                      :class="dispatchClass(row.funnel)"
                      :data-tip="dispatchTitle(row.funnel)"
                      @click="filterByFunnelStep('postback')"
                    >{{ dispatchLabel(row.funnel) }}</span>
                  </template>
                  <template v-else>
                    <!-- 路径1：媒体点击 › LP展示 › LP点击 › 转化 › 下发（Lead/Sales 并行结果单节点合并展示）-->
                    <span class="funnel-step fs-ok" :data-tip="stepBoolTitle('媒体点击', true, row.created_at)">媒体点击</span>
                    <span class="funnel-arrow">›</span>
                    <!-- 真实/未分类都按原节点亮起; 安全页仅在 LP 两段外描框并标注 cloak(标签可点击 = 筛 funnel_step=lp_visit_safe) -->
                    <span class="lp-stage-group" :class="{ 'is-cloak': isCloakFunnel(row.funnel) }">
                      <span
                        v-if="isCloakFunnel(row.funnel)"
                        class="cloak-label funnel-clickable"
                        data-tip="cloak 拦截: 用户被送到安全页(未看到真实 LP)。点击筛选全部被拦截的点击"
                        @click="filterByFunnelStep('lp_visit_safe')"
                      >cloak拦截:安全页</span>
                      <span
                        class="funnel-step"
                        :class="[stepBoolClass(row.funnel.reached_lp), 'funnel-clickable']"
                        :data-tip="stepBoolTitle('到达落地页', row.funnel.reached_lp, row.funnel.reached_lp_at)"
                        @click="filterByFunnelStep('lp_visit')"
                      >LP展示</span>
                      <span class="funnel-arrow">›</span>
                      <span
                        class="funnel-step"
                        :class="[stepBoolClass(row.funnel.lp_click), 'funnel-clickable']"
                        :data-tip="stepBoolTitle('点击 Offer', row.funnel.lp_click, row.funnel.lp_click_at)"
                        @click="filterByFunnelStep('lp_click')"
                      >LP点击</span>
                    </span>
                    <span class="funnel-arrow">›</span>
                    <span
                      class="funnel-step"
                      :class="[stepBoolClass(row.funnel.converted), 'funnel-clickable']"
                      :data-tip="stepBoolTitle('转化', row.funnel.converted, row.funnel.converted_at)"
                      @click="filterByFunnelStep('converted')"
                    >转化</span>
                    <span class="funnel-arrow">›</span>
                    <span
                      class="funnel-step funnel-clickable"
                      :class="dispatchClass(row.funnel)"
                      :data-tip="dispatchTitle(row.funnel)"
                      @click="filterByFunnelStep('postback')"
                    >{{ dispatchLabel(row.funnel) }}</span>
                  </template>
                </div>
                </span>
                <span v-else>-</span>
              </template>
            </el-table-column>
            <!-- 浏览器语言(2026-12-03, docs/56): 单元格显示主语言, 悬浮显示原始 Accept-Language; 表头第二行精确筛选 -->
            <el-table-column
              v-else-if="col.type === 'language'"
              :prop="col.prop"
              :width="col.width"
              :align="col.align"
              :label-class-name="isColFiltered(col) ? 'th-filtered' : ''"
            >
              <template #header>
                <!-- 按中文名或语言码模糊建议(12-03), 点选按代码精确过滤; 输入任意 2~3 字母回车也按代码过滤(不限列表) -->
                <el-autocomplete
                  v-model="languageInput"
                  size="small"
                  :fetch-suggestions="fetchLanguageSuggest"
                  :debounce="200"
                  :placeholder="col.label"
                  clearable
                  popper-class="clicks-code-popper"
                  class="header-filter-input"
                  @keyup.enter="onLanguageEnter"
                  @clear="onLanguageClear"
                  @select="onLanguageSelect"
                >
                  <template #default="{ item }">
                    <div class="recent-code-item">
                      <span class="recent-code-value">{{ item.name }}</span>
                      <span class="recent-code-time">{{ item.code }}</span>
                    </div>
                  </template>
                </el-autocomplete>
              </template>
              <template #default="{ row }">
                <span v-if="row.language" :title="row.accept_language || row.language">{{ row.language }} - {{ languageName(row.language) }}</span>
                <span v-else class="lang-empty" title="请求未带 Accept-Language（非浏览器客户端特征）">-</span>
              </template>
            </el-table-column>
            <!-- 国家(2026-12-03, docs/56): 单元格显示中文国家名, 悬浮显示 ISO 代码; 表头输入按中文名/代码模糊建议, 点选按代码过滤 -->
            <el-table-column
              v-else-if="col.type === 'country'"
              :prop="col.prop"
              :width="col.width"
              :align="col.align"
              :label-class-name="isColFiltered(col) ? 'th-filtered' : ''"
            >
              <template #header>
                <el-autocomplete
                  v-model="countryInput"
                  size="small"
                  :fetch-suggestions="fetchCountrySuggest"
                  :debounce="200"
                  :placeholder="col.label"
                  clearable
                  popper-class="clicks-code-popper"
                  class="header-filter-input"
                  @keyup.enter="onCountryEnter"
                  @clear="onCountryClear"
                  @select="onCountrySelect"
                >
                  <template #default="{ item }">
                    <div class="recent-code-item">
                      <span class="recent-code-value">{{ item.name }}</span>
                      <span class="recent-code-time">{{ item.code }}</span>
                    </div>
                  </template>
                </el-autocomplete>
              </template>
              <template #default="{ row }">
                <span v-if="row.country" :title="row.country">{{ row.country }} - {{ regionName(row.country) }}</span>
                <span v-else class="lang-empty" title="未经 Cloudflare 的请求（本机/监控）无国家信息">-</span>
              </template>
            </el-table-column>
            <!-- 城市(2026-12-04, docs/56 §十四): 库里存小写, 显示首字母大写; 表头前缀模糊筛选; 空值淡色 - -->
            <el-table-column
              v-else-if="col.type === 'city'"
              :prop="col.prop"
              :min-width="col.minWidth"
              :show-overflow-tooltip="col.overflow"
              :label-class-name="isColFiltered(col) ? 'th-filtered' : ''"
            >
              <template #header>
                <el-input
                  v-model="filters[col.filterKey]"
                  size="small"
                  :placeholder="col.label"
                  clearable
                  class="header-filter-input"
                  @input="(v) => onFilterInput(col, v)"
                  @keyup.enter="handleSearch"
                  @clear="handleSearch"
                />
              </template>
              <template #default="{ row }">
                <span v-if="row.city" :title="row.city">{{ cityLabel(row.city) }}</span>
                <span v-else class="lang-empty">-</span>
              </template>
            </el-table-column>
            <!-- 总用时（媒体点击 → 最远已完成步骤的时间差）-->
            <el-table-column
              v-else-if="col.type === 'duration'"
              :width="col.width"
              :align="col.align"
            >
              <template #default="{ row }">
                <span>{{ totalDuration(row) }}</span>
              </template>
            </el-table-column>
            <!-- 创建时间（格式化） -->
            <el-table-column
              v-else-if="col.type === 'time'"
              :prop="col.prop"
              :width="col.width"
            >
              <template #default="{ row }">
                <span class="date-text">{{ fmtTime(row.created_at) }}</span>
              </template>
            </el-table-column>
            <!-- names 名称映射列（row.names[nameKey]） -->
            <el-table-column
              v-else-if="col.type === 'names'"
              :prop="col.prop"
              :min-width="col.minWidth"
              :show-overflow-tooltip="col.overflow"
              :label-class-name="isColFiltered(col) ? 'th-filtered' : ''"
            >
              <template #header>
                <!-- suggest='entity'(Tracker/Offer/Lander_name 列, 2026-12-02)：表头输入框按名称模糊建议
                     (/query/entity-suggest), 点选后按 id 走 tid/oid/lid 精确过滤; 输入框显示名称, filters 存 id。
                     el-autocomplete debounce=300 节流; 用户清空输入 = 清掉对应 id 过滤。 -->
                <el-autocomplete
                  v-if="col.suggest === 'entity'"
                  v-model="nameInputs[col.nameKey]"
                  size="small"
                  :fetch-suggestions="(qs, cb) => fetchEntitySuggest(col, qs, cb)"
                  :debounce="300"
                  :placeholder="col.label"
                  clearable
                  popper-class="clicks-code-popper"
                  class="header-filter-input"
                  @keyup.enter="onEntityEnter(col)"
                  @clear="onEntityClear(col)"
                  @select="(item) => onEntitySelect(col, item)"
                >
                  <template #default="{ item }">
                    <div class="recent-code-item">
                      <span class="recent-code-value entity-name">{{ item.name }}</span>
                      <span class="recent-code-time">#{{ item.id }}</span>
                    </div>
                  </template>
                </el-autocomplete>
              </template>
              <template #default="{ row }">
                <span>{{ row.names?.[col.nameKey] || '-' }}</span>
              </template>
            </el-table-column>
            <!-- 预览图：仅「到达过真实 LP」的行显示该 lander 的缓存截图(cloak 只进安全页的不显示)；点击缩略图可大图预览。
                 td 右上角的跳转图标 = 原 preview_url 列的入口(该列已去掉)：lander_url 去查询串 + eflp 签名，新窗口打开落地页。
                 图标绝对定位在 td 右上角(class-name=col-shot 让 .cell 成为定位容器), 不占文档流, 行高与无截图行一致 -->
            <el-table-column
              v-else-if="col.type === 'screenshot'"
              :width="col.width"
              :min-width="col.minWidth"
              :align="col.align"
              class-name="col-shot"
            >
              <template #default="{ row }">
                <template v-if="showShotFor(row) && shotOf(row.lid).screenshot_url && shotOf(row.lid).screenshot_status === 'success'">
                  <el-image
                    class="click-shot"
                    :src="getFullImageUrl(shotOf(row.lid).screenshot_url)"
                    :preview-src-list="[getFullImageUrl(shotOf(row.lid).screenshot_url)]"
                    :preview-teleported="true"
                    :hide-on-click-modal="true"
                    fit="cover"
                  />
                  <button
                    v-if="row.lander_url"
                    class="shot-open-btn"
                    type="button"
                    title="新窗口打开落地页预览"
                    @click.stop="openPreview(row.lander_url)"
                  >
                    <svg viewBox="0 0 24 24"><path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/></svg>
                  </button>
                </template>
                <span v-else class="shot-empty">-</span>
              </template>
            </el-table-column>
            <!-- 表头精确查询列（type=filter）：第二行表头为输入框，走专用查询串（非 keyword） -->
            <el-table-column
              v-else-if="col.type === 'filter'"
              :prop="col.prop"
              :width="col.width"
              :min-width="col.minWidth"
              :class-name="col.cellClass"
              :label-class-name="isColFiltered(col) ? 'th-filtered' : ''"
              :show-overflow-tooltip="col.overflow"
            >
              <template #header>
                <!-- suggest='recent'(code 列)：聚焦弹出"最近创建的 code+创建时间"快捷面板，点选即填入并搜索 -->
                <el-autocomplete
                  v-if="col.suggest === 'recent'"
                  ref="codeSuggestRef"
                  v-model="filters[col.filterKey]"
                  size="small"
                  :fetch-suggestions="fetchRecentPathCodes"
                  :debounce="300"
                  :placeholder="col.label"
                  clearable
                  popper-class="clicks-code-popper"
                  class="header-filter-input"
                  @keyup.enter="handleSearch"
                  @clear="handleSearch"
                  @select="handleSearch"
                >
                  <template #default="{ item }">
                    <div class="recent-code-item">
                      <span class="recent-code-value">{{ item.code }}</span>
                      <span class="recent-code-time">{{ fmtTime(item.created_at) }}</span>
                    </div>
                  </template>
                </el-autocomplete>
                <el-input
                  v-else
                  v-model="filters[col.filterKey]"
                  size="small"
                  :placeholder="col.label"
                  clearable
                  class="header-filter-input"
                  @input="(v) => onFilterInput(col, v)"
                  @keyup.enter="handleSearch"
                  @clear="handleSearch"
                />
              </template>
              <template v-if="col.dupGroup" #default="{ row }">
                <span class="mcid-cell" :class="dupCellClass(col.key, row[col.prop])">{{ row[col.prop] }}</span>
              </template>
            </el-table-column>
            <!-- 普通字段列 -->
            <el-table-column
              v-else
              :prop="col.prop"
              :width="col.width"
              :min-width="col.minWidth"
              :align="col.align"
              :class-name="col.cellClass"
              :show-overflow-tooltip="col.overflow"
            >
              <!-- dupGroup 列(2026-12-04): 当前页内同值 ≥2 次的单元格按重复组染底色, 各列各自分组互不关联 -->
              <template v-if="col.dupGroup" #default="{ row }">
                <span class="mcid-cell" :class="dupCellClass(col.key, row[col.prop])">{{ row[col.prop] }}</span>
              </template>
            </el-table-column>
            </el-table-column>
          </template>

          <template #empty>
            <el-empty description="暂无数据" />
          </template>
        </el-table>
      </div>

      <!-- 分页 -->
      <div class="pagination-wrapper">
        <el-pagination
          v-model:current-page="pagination.page"
          v-model:page-size="pagination.pageSize"
          :page-sizes="[10, 20, 50, 100]"
          :total="total"
          layout="total, sizes, prev, pager, next"
          class="google-pagination"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </div>
    <!-- 漏斗徽章悬浮提示（跟随鼠标的自定义浮层）-->
    <div v-if="tip.visible" class="funnel-tip" :style="{ left: tip.x + 'px', top: tip.y + 'px' }">{{ tip.text }}</div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import Sortable from 'sortablejs'
import useSystemStore from '@/stores/main/system/system'
// keyword 关键词搜索框已于 2026-11-11 移除：6 列 ILIKE 模糊扫性能差，且全部字段已有
// 表头专属精确查询框（campaign/adset/creative/ip/两个 click_id），keyword 无独占价值。
// 后端 keyword 参数保留（对外 API 兼容），仅前端不再提供入口。
import { getClicks, getEfLanderScreenshots, getClicksTimeline, getRecentPathCodes, getEntitySuggest } from '@/services/main/ef-tracker'
import { cityZh } from './city-zh'
import { BASE_URL } from '@/services/request/config'
import SparkMD5 from 'spark-md5'
import CellLoading from './cell-loading.vue'
import * as echarts from 'echarts'

const loading = ref(false)
const tableData = ref([])
const total = ref(0)

// 预览图：按 lander id(lid) 缓存的截图（来源 ef_lander_screenshots，与落地页列表同源）
// 仅「有 LP展示(reached_lp)」的行才取；同一 lander 共用一张图。每次列表加载重建——
// 在落地页列表手动上传更新后，这里下次加载即生效；对方改域名不会自动重截（沿用旧图）
const screenshotMap = reactive({})

// 服务端分页：page 从 1 开始，size 上限 100
const pagination = reactive({
  page: 1,
  pageSize: 10
})

// 表格高度自适应：动态测量表格 wrapper 顶部到视口底部的距离，表格恰好占满剩余页面高度
// （表头吸顶、表体在表格内部滚动，页面本身不出滚动条）。能自动适应筛选区换行、Tab 栏等占位变化。
// 时间线展开时不再压缩表格（保持 min 下限），页面整体超出视口允许出滚动条
const tableWrapperRef = ref(null)
const tableMaxHeight = ref(undefined) // undefined → 不限高，首帧避免收缩闪烁
const TABLE_MIN_HEIGHT = 420 // 展开时间线后表格最低保留的高度（低于此表格太挤）
function calcTableHeight() {
  const el = tableWrapperRef.value
  if (!el) return
  const top = el.getBoundingClientRect().top // 表格上方（Tab 栏 + 筛选区 + 时间线弹层）实际占位
  const bottomReserve = 60 // 分页栏 + 外边距
  tableMaxHeight.value = Math.max(TABLE_MIN_HEIGHT, window.innerHeight - top - bottomReserve)
}

// 时区：默认 +8；切路由 / 刷新都会重建组件 → 回到 +8；分页不修改 tz → 保留当前选择
const tz = ref(8)
const tzOptions = [
  { label: 'UTC+8', value: 8 },
  { label: 'UTC+0', value: 0 },
  { label: 'UTC-5', value: -5 }
]

// 该表精确过滤参数（全部可选，不传即不过滤）
// mid/tid/oid/lid 仅允许数字：输入时实时剔除非数字字符（接口对非法值会返回 400）
const filters = reactive({
  mid: '',
  tid: '',
  oid: '',
  lid: '',
  path_code: '',
  media_click_id: '',   // 表头精确查询：走 media_click_id 查询串（非 keyword）
  system_click_id: '',  // 表头精确查询：走 system_click_id 查询串（非 keyword）
  campaign_name: '',    // 表头精确查询：广告系列名（2026-09-03 接口新增的专属查询串）
  adset_name: '',       // 表头精确查询：广告组名（同上）
  creative_name: '',    // 表头精确查询：广告创意名（同上）
  ip_address: '',        // 表头查询：客户端 IP（2026-11-11 起模糊, 可搜网段前缀）
  language: '',          // 表头精确：浏览器主语言(zh/en, 后端大小写不敏感, docs/56)
  country: '',           // 表头精确：IP 国家(US/CN, 后端大小写不敏感, docs/56)
  city: ''               // 表头前缀模糊：IP 城市(库里小写, 后端大小写不敏感, docs/56 §十四)
})

// 表头过滤输入框统一入口：digits 列（mid/tid/oid/lid）只保留数字，其余原样
function onFilterInput(col, v) {
  filters[col.filterKey] = col.digits ? String(v ?? '').replace(/\D/g, '') : v
}

// 该列是否设了筛选 → 二级表头(输入框行)边框高亮, 列被横向滚出视野后滚回来也能一眼识别
// names 列(suggest='entity')看独立的 entityIds
function isColFiltered(col) {
  if (col.type === 'filter') {
    return col.filterKey && String(filters[col.filterKey] ?? '').trim() !== ''
  }
  if (col.type === 'names' && col.suggest === 'entity') {
    return String(entityIds[col.nameKey] ?? '').trim() !== ''
  }
  return false
}

// ===== 第一行表头（列名行）自定义列宽拖动（事件委托实现）=====
// EP 的拖动只对叶子列表头生效，组列表头（我们的第一行）拖不了；且组列的 #header 插槽渲染不可靠。
// 改为直接给表头容器挂原生监听：鼠标移到第一行某个 th 右缘 8px 内 → col-resize 光标；
// 按下拖动 → 按 th 在第一行中的位置反查列配置，新宽度写回 col.width（模板 :width 响应式生效）。
const tableRef = ref(null)
const codeSuggestRef = ref(null) // code 列表头 autocomplete(suggest='recent' 全表仅此一列)
const colDrag = { col: null, startX: 0, startWidth: 0, active: false }
let headerWrapEl = null

// 任何滚动(表格内部 el-scrollbar__wrap / .table-wrapper / 页面本身)都收起 code 列下拉:
// popper 挂在 body 上随输入框的几何位置走, 输入框被滚出视口右侧时弹层也会跑到视口外,
// 不收起会把整个页面撑出水平滚动条
function onBodyScrollCloseSuggest() {
  const ac = codeSuggestRef.value
  if (!ac) return
  ac.close()
  // close 只关弹层、焦点仍在输入框上, 已聚焦的输入框再次点击不会触发 focus(下拉重开不了) → 顺手失焦
  const input = ac.$el?.querySelector('input')
  if (input && document.activeElement === input) input.blur()
}

// 页面级横向滚动兜底: 本页表格在内部自滚动, 页面本身不需要横向滚动;
// overflow-x:hidden 会传播到视口, 弹层即便溢出视口右侧也撑不出页面水平滚动条
let prevBodyOverflowX = ''

// 反查：事件 target 所在的第一行 th → visibleColumns 中同下标的列配置
function row1ColOf(e) {
  const th = e.target?.closest?.('th')
  if (!th || !headerWrapEl) return null
  const thead = headerWrapEl.querySelector('thead')
  if (!thead || th.parentElement !== thead.rows[0]) return null // 只处理第一行（组表头行）
  const idx = Array.prototype.indexOf.call(th.parentElement.children, th)
  return visibleColumns.value[idx] || null
}

function onHeaderMouseMove(e) {
  if (colDrag.active) return
  const th = e.target?.closest?.('th')
  const col = row1ColOf(e)
  if (!th || !col) {
    if (th) th.style.cursor = ''
    colDrag.col = null
    return
  }
  const rect = th.getBoundingClientRect()
  const nearRight = rect.width > 12 && rect.right - e.clientX < 8
  th.style.cursor = nearRight ? 'col-resize' : ''
  colDrag.col = nearRight ? col : null
  colDrag.startWidth = rect.width
}

function onHeaderMouseLeave() {
  if (colDrag.active) return
  if (headerWrapEl) {
    headerWrapEl.querySelectorAll('th').forEach((th) => (th.style.cursor = ''))
  }
  colDrag.col = null
}

function onHeaderMouseDown(e) {
  if (!colDrag.col) return
  const col = colDrag.col
  const th = e.target?.closest?.('th')
  colDrag.active = true
  colDrag.startX = e.clientX
  e.preventDefault()
  // 拖动中禁用文本选择(整表 user-select:none), 否则鼠标划过单元格会高亮选中文字
  const tableEl = tableRef.value?.$el
  if (tableEl) tableEl.classList.add('is-col-resizing')
  document.body.style.cursor = 'col-resize'

  // 性能(2026-12-04 修"拖动很卡"): 拖动过程**不写 col.width**——那是响应式, 每次 mousemove 都会让
  // el-table 重算全部列宽并重渲染几十列(每秒几十次全表重排)。改为直接改该列所有 th/td 的 DOM 宽度
  // (浏览器只重排这一列, 其余列不动), 松手时才把最终宽度写回 col.width 一次。
  const cells = [] // 该列在表头+表体的所有单元格(拖动前一次性收集, 拖动中不查询 DOM)
  if (tableEl) {
    const idx = visibleColumns.value.indexOf(col)
    // el-table 每行单元格顺序 = visibleColumns 顺序; 用 col 的下标取每行第 idx 个 td/th
    tableEl.querySelectorAll('thead tr:first-child th, tbody td').forEach((cell) => {
      // 用 cellIndex 匹配(el-table 没有 selection/expand 列, cellIndex 与 visibleColumns 对齐)
      if (cell.cellIndex === idx) cells.push(cell)
    })
  }
  let lastW = 0
  let rafId = 0
  const applyDom = () => {
    rafId = 0
    for (const cell of cells) cell.style.width = lastW + 'px'
  }
  const onMove = (ev) => {
    const w = Math.max(60, Math.round(colDrag.startWidth + ev.clientX - colDrag.startX))
    if (w === lastW) return
    lastW = w
    if (!rafId) rafId = requestAnimationFrame(applyDom) // 每帧最多写一次 DOM
  }
  const onUp = () => {
    if (rafId) cancelAnimationFrame(rafId)
    colDrag.active = false
    colDrag.col = null
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    document.body.style.cursor = ''
    if (tableEl) tableEl.classList.remove('is-col-resizing')
    // 清掉 DOM 内联宽, 交还给 el-table 的 :width 响应式驱动(否则与下次响应式布局打架)
    for (const cell of cells) cell.style.width = ''
    if (lastW) {
      col.width = lastW // 松手才写一次响应式, el-table 做一次正式重排
      col.widthTouched = true // 用户主动拖过: 只有这种列的宽度才随设置存库
    }
    persistColumns() // 松手即存列宽(2026-12-04): 刷新/重登后沿用, 不再重置回默认宽
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

function bindHeaderDrag() {
  unbindHeaderDrag()
  headerWrapEl = tableRef.value?.$el?.querySelector('.el-table__header-wrapper')
  if (!headerWrapEl) return
  headerWrapEl.addEventListener('mousemove', onHeaderMouseMove)
  headerWrapEl.addEventListener('mousedown', onHeaderMouseDown)
  headerWrapEl.addEventListener('mouseleave', onHeaderMouseLeave)
}

function unbindHeaderDrag() {
  if (!headerWrapEl) return
  headerWrapEl.removeEventListener('mousemove', onHeaderMouseMove)
  headerWrapEl.removeEventListener('mousedown', onHeaderMouseDown)
  headerWrapEl.removeEventListener('mouseleave', onHeaderMouseLeave)
  headerWrapEl = null
}

onMounted(() => {
  nextTick(bindHeaderDrag) // 等 el-table 渲染出表头 DOM 再挂委托监听
})

// 日期范围（el-date-picker daterange，元素为 Date 对象）
// 默认选「近三天」(前天~今天)：不带时间过滤时后端要对整张分区表全表 COUNT，列表要 10s+
// daysAgo(0)=今天 0 点、daysAgo(2)=前天 0 点；rangeToParams 会对 end 再 +1 天，恰好盖住今天全天
function daysAgo(n) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - n)
  return d
}
const dateRange = ref([daysAgo(2), daysAgo(0)])

// 时间显示：接口已按 tz 返回带偏移的 ISO 串，这里只把 T 换成空格方便阅读
function fmtTime(s) {
  if (!s) return '-'
  return String(s).replace('T', ' ').replace(/\.\d+/, '').replace(/([+-])(\d{2}):(\d{2})$/, (_m, sign, h, min) => ' ' + sign + parseInt(h, 10) + (parseInt(min, 10) ? ':' + parseInt(min, 10) : '')).replace(/Z$/, ' +0')
}

// 总用时：媒体点击(created_at) → 漏斗里最远一个已完成步骤的时间差
// 步骤优先级：下发 > 转化 > LP点击 > LP展示（取最远那个有时间戳的）；都没有则显示 -
function lastStepAt(f) {
  if (!f) return null
  return f.media_postback_at || f.converted_at || f.lp_click_at || f.reached_lp_at || null
}
function fmtDuration(ms) {
  if (ms == null || ms < 0 || Number.isNaN(ms)) return '-'
  if (ms < 1000) return parseFloat((ms / 1000).toFixed(2)) + 's' // 不足 1 秒：两位小数四舍五入并去末尾 0（0.43s / 0.99s / 0.5s / 1s）
  const s = Math.round(ms / 1000)
  if (s < 60) return s + 's'
  const m = Math.floor(s / 60)
  const rest = s % 60
  if (m < 60) return rest ? `${m}m ${rest}s` : `${m}m`
  const h = Math.floor(m / 60)
  const mm = m % 60
  return mm ? `${h}h ${mm}m` : `${h}h`
}
function totalDuration(row) {
  const last = lastStepAt(row.funnel)
  if (!last || !row.created_at) return '-'
  return fmtDuration(new Date(last) - new Date(row.created_at))
}

// 落地页预览(预览图列下方的跳转图标)：lander_url 去掉原查询串（只留域名+路径）+ eflp 访问签名
// 签名点击时实时生成（t/n 最新，保证门禁放行），逻辑复制自 落地页列表 handleOpenUrl
function buildEflpQuery() {
  const t = Math.floor(Date.now() / 10000)
  const n = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  const s = SparkMD5.hash(`eflp${t}${n}`).substring(0, 10)
  return `go=1&t=${t}&n=${n}&s=${s}&w=1`
}
function openPreview(url) {
  if (!url) return
  window.open(`${url.split('?')[0]}?${buildEflpQuery()}`, '_blank')
}

// 截图存本地 domain-api 的 /uploads 下（相对路径），拼 BASE_URL 得到完整地址
function getFullImageUrl(url) {
  if (!url) return ''
  return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`
}
// 取某 lid 的缓存截图信息（无则空对象；模板按 reached_lp + success 判定是否渲染）
function shotOf(lid) {
  return screenshotMap[lid] || {}
}

// 该行是否应显示真实 LP 预览图（2026-12-02）：要求「到达过真实 LP」。
// cloak 场景: Go 302 到真实 LP URL(lid=真实 LP), PHP cloak 判定中文/非移动时吐 safe.html——
// 同一 URL 同一 lid, 安全页脚本 /visit 上报 lid=真实 LP、lp_type=2(docs/47 设计), 后端 funnel 给
// reached_lp=true + reached_lp_safe=true + reached_lp_real=false。用户实际看到的是安全页,
// 若只看 reached_lp 会显示真实 LP 的截图, 视觉误导(线上已实证: 只进安全页的点击显示 LP 预览图)。
// 兼容老后端: 无 reached_lp_real/reached_lp_safe 字段时(undefined)按原逻辑 reached_lp 判定。
function showShotFor(row) {
  const f = row?.funnel
  if (!f?.reached_lp || row.lid == null) return false
  // 老后端(无 real/safe 字段): 按原逻辑显示
  if (f.reached_lp_real === undefined && f.reached_lp_safe === undefined) return true
  // 新后端: 只有**明确只进了安全页**才不显示(reached_lp_safe 且未到过真实页)。
  // "未分类"(reached_lp_unknown, 老版 LP 脚本不带 lp_type, 如 lid=37 近 7 天 4.5 万次着陆全 unknown)
  // 应与真实页同样显示——12-02 首版写成 `reached_lp_real === true` 把 unknown 也挡了, 12-04 修。
  if (f.reached_lp_real === true) return true
  if (f.reached_lp_safe === true && f.reached_lp_real !== true) return false
  return true
}

// 列表加载后，对「到达过真实 LP」的行按 lid 去重批量取缓存截图，填充 screenshotMap
async function fetchScreenshots() {
  const lids = []
  const seen = new Set()
  for (const row of tableData.value) {
    if (showShotFor(row) && !seen.has(row.lid)) {
      seen.add(row.lid)
      lids.push(row.lid)
    }
  }
  // 清空旧映射，避免上一页残留
  Object.keys(screenshotMap).forEach((k) => delete screenshotMap[k])
  if (lids.length === 0) return
  try {
    const res = await getEfLanderScreenshots(lids)
    const map = res?.data || {}
    for (const [lid, info] of Object.entries(map)) {
      if (info) screenshotMap[lid] = info
    }
  } catch (e) {
    // 取图失败不阻塞列表展示
  }
}

// ===== 归因漏斗（funnel）徽章渲染 =====
// funnel 由外部接口 with_funnel=true 返回：reached_lp / lp_click / converted / lead_sent（布尔）
// + media_postback（枚举，= Sales 转化的下发状态；Lead 下发 = lead_sent 布尔）
// 布尔阶段用 绿(完成)/灰(未完成) 两态；下发为 Lead/Sales 的**并行结果**(非先后链, 2026-11-20 二版
// 由两节点合并为单节点三态)，标签=实际发出的部分，tooltip 两段带全量细节。
const PB_LABEL = {
  none: '未下发',
  pending: '待发',
  sent: '已下发',
  deducted: '已扣量',
  success: '成功',
  failed: '失败',
  error: '错误'
}

// 下发节点标签：实际发出的部分(下发Lead / 下发Sales / 下发Lead、Sales)；
// 什么都没发出时按 Sales 状态兜底(待发=应发未发 / 已扣量=故意不发 / 下发=无转化, 灰显)。
function dispatchLabel(f) {
  const parts = []
  if (f.lead_sent) parts.push('Lead')
  if (f.media_postback === 'sent') parts.push('Sales')
  if (parts.length) return '下发' + parts.join('、')
  if (f.media_postback === 'pending') return '待发'
  if (f.media_postback === 'deducted') return '已扣量'
  return '下发'
}

// 下发节点颜色优先级：已扣量(红)>待发(橙)>有实际发出(绿)>未下发(灰)——
// 扣量/待发即使 Lead 已发出也优先展示(对运营更值得注意), 细节看 tooltip。
function dispatchClass(f) {
  if (f.media_postback === 'deducted') return 'fs-bad'
  if (f.media_postback === 'pending') return 'fs-wait'
  if (f.lead_sent || f.media_postback === 'sent') return 'fs-ok'
  return 'fs-no'
}

// 下发节点 tooltip：Lead 与 Sales 两段并列, 各带状态与时间; 状态词汇统一(已下发/未下发/待发/已扣量)。
function dispatchTitle(f) {
  const lead = `下发Lead：${f.lead_sent ? '已下发' : '未下发'}${f.lead_sent_at ? ' · ' + fmtTime(f.lead_sent_at) : ''}`
  const sales = `下发Sales：${PB_LABEL[f.media_postback] || f.media_postback || '-'}${f.media_postback_at ? ' · ' + fmtTime(f.media_postback_at) : ''}`
  return lead + ' ｜ ' + sales
}
function stepBoolClass(ok) {
  return ok ? 'fs-ok' : 'fs-no'
}
function stepBoolTitle(label, ok, at) {
  return `${label}：${ok ? '是' : '否'}${at ? ' · ' + fmtTime(at) : ''}`
}

// 仅安全页需要 cloak 描框; 真实/未分类/旧后端都保持原 LP 节点显示。
function isCloakFunnel(f) {
  return !!(f && (f.reached_lp_safe || f.lp_click_safe))
}

// 直连路径判定（2026-11-11 起用配置事实）：优先读后端 funnel.path_destination
//   0=经 LP（路径1），1=直跳 Offer（路径2），-1=path 查不到（老数据）回退启发式
// 启发式兜底（旧响应/查不到）：已转化但完全没碰 LP → 按直连渲染
//   （缺陷：未转化的直跳点击会被判成路径1，仅作兜底，正常情况都走配置事实）
function isDirectPath(f) {
  if (!f) return false
  if (typeof f.path_destination === 'number') {
    if (f.path_destination === -1) {
      return !!(f.converted && !f.reached_lp && !f.lp_click)
    }
    return f.path_destination === 1
  }
  return !!(f.converted && !f.reached_lp && !f.lp_click)
}

// 漏斗徽章悬浮提示：事件委托在 funnel-chain 上，单浮层跟随鼠标（比原生 title 醒目，不限行数）
const tip = reactive({ visible: false, text: '', x: 0, y: 0 })
function positionTip(e) {
  const pad = 14
  const w = 240
  // 靠近视口右边缘时改到鼠标左侧，避免浮层超出屏幕
  tip.x = e.clientX + pad + w > window.innerWidth ? e.clientX - pad - w : e.clientX + pad
  tip.y = e.clientY + pad
}
function onStepOver(e) {
  const step = e.target.closest('.funnel-step')
  if (!step) return
  const text = step.dataset.tip
  if (!text) return
  tip.text = text
  tip.visible = true
  positionTip(e)
}
function onStepMove(e) {
  if (tip.visible) positionTip(e)
}
function onStepOut(e) {
  // 移向的目标仍是某个徽章（徽章间切换）则不隐藏
  const to = e.relatedTarget
  if (!to || !to.closest || !to.closest('.funnel-step')) {
    tip.visible = false
  }
}

// 漏斗徽章点击 → 按该步骤筛选列表（走 /query/clicks 的 funnel_step 参数，2026-09-07 接口新增）。
// 徽章与接口值的映射：LP展示→lp_visit、LP点击→lp_click、转化→converted、下发→postback(已实际下发,扣量/待发不算)。
// 点击即筛选（回到第 1 页）；再点一次同步骤 = 取消筛选（恢复全量）。
const funnelStepFilter = ref('') // '' = 不按漏斗步骤过滤

// 步骤值 → 中文标签（筛选指示条显示用）
const FUNNEL_STEP_LABEL = { lp_visit: 'LP展示', lp_visit_safe: 'cloak拦截:安全页', lp_click: 'LP点击', converted: '转化', postback: '下发', direct: '直跳Offer', returning: '老用户' }
const funnelStepLabel = computed(() => FUNNEL_STEP_LABEL[funnelStepFilter.value] || funnelStepFilter.value)

function filterByFunnelStep(step) {
  funnelStepFilter.value = funnelStepFilter.value === step ? '' : step
  pagination.page = 1
  loadData()
}

// ===== 列配置（数据驱动，配合齿轮面板做显隐 / 拖拽排序）=====
// type：plain 纯字段 / time 时间格式化 / names 名称映射(row.names[nameKey]) / funnel 漏斗
// 持久化：存数据库 ui_settings（按用户+页面，与付款追踪列设置同一套接口）；
// 代码里的 DEFAULT_COLUMNS 是列全集权威，库中只存用户偏好（顺序+可见性），加载时合并：
// 新增列自动按默认值补进（可见）、删除的列自动剔除，用户不用重置
// defaultHidden: true → 该列默认隐藏（可在齿轮面板里手动勾开）
const DEFAULT_COLUMNS = [
  // 110: ID 已到 8 位(10958200), 80 时会折成两行; 留出 9 位余量。
  // legacyWidths: 旧默认宽 80 —— 老设置记录把所有列宽都原样存了库, 等于旧默认值的视为"没拖过", 回落到新默认
  { key: 'id', label: 'ID', type: 'plain', prop: 'id', width: 110, align: 'center', legacyWidths: [80] },
  { key: 'created_at', label: '创建时间', type: 'time', prop: 'created_at', width: 200 },
  { key: 'ip', label: 'ip', type: 'filter', prop: 'ip_address', filterKey: 'ip_address', minWidth: 140, overflow: true, defaultHidden: true, dupGroup: true },
  // 浏览器语言(2026-12-03, docs/56): 主语言小写(zh/en/...), 表头可精确筛选(后端 language 参数大小写不敏感); 悬浮显示原始 Accept-Language
  { key: 'language', label: '语言', type: 'language', prop: 'language', filterKey: 'language', width: 120, align: 'center', defaultHidden: true },
  // 国家(2026-12-03, docs/56): 单元格显示中文国家名(悬浮代码); 表头 el-autocomplete 按中文名或 ISO 代码模糊建议,
  // 点选按代码精确过滤(后端 country 参数大小写不敏感)。名称来自浏览器原生 Intl.DisplayNames(["zh"]), 无需数据表
  { key: 'country', label: '国家', type: 'country', prop: 'country', filterKey: 'country', width: 150, align: 'center', defaultHidden: true },
  // 城市(2026-12-04, docs/56 §十四): 库里存小写(taipei), 显示时首字母大写; 表头前缀模糊(后端大小写不敏感); 未开 CF 规则的域名为空
  { key: 'city', label: '城市', type: 'city', prop: 'city', filterKey: 'city', minWidth: 180, overflow: true, defaultHidden: true },
  { key: 'funnel', label: '漏斗', type: 'funnel', minWidth: 400, align: 'center' }, // 400: cloak 描框略增宽, 其余保持原布局
  { key: 'total_time', label: '总用时', type: 'duration', width: 90, align: 'center' },
  { key: 'preview_img', label: '预览图', type: 'screenshot', width: 120, align: 'center' },
  // type=filter：多级表头精确查询（第一行列名、第二行输入框），走专用查询串，不走 keyword
  { key: 'system_click_id', label: 'system_click_id', type: 'filter', prop: 'system_click_id', filterKey: 'system_click_id', minWidth: 230, overflow: true },
  { key: 'media_click_id', label: 'media_click_id', type: 'filter', prop: 'media_click_id', filterKey: 'media_click_id', minWidth: 180, overflow: true, dupGroup: true },
  // type=filter：表头第二行为精确查询输入框，走专用查询串（mid/tid/oid/lid/path_code + 两个 click_id，共 7 个）
  // digits=true 的列输入时只保留数字
  { key: 'mid', label: 'mid', type: 'filter', prop: 'mid', filterKey: 'mid', digits: true, width: 110, align: 'center', defaultHidden: true },
  { key: 'tid', label: 'tid', type: 'filter', prop: 'tid', filterKey: 'tid', digits: true, width: 110, align: 'center', defaultHidden: true },
  { key: 'oid', label: 'oid', type: 'filter', prop: 'oid', filterKey: 'oid', digits: true, width: 110, align: 'center', defaultHidden: true },
  { key: 'lid', label: 'lid', type: 'filter', prop: 'lid', filterKey: 'lid', digits: true, width: 110, align: 'center', defaultHidden: true },
  { key: 'cost', label: 'cost', type: 'plain', prop: 'cost', width: 100, align: 'right', cellClass: 'col-money' },
  { key: 'names.media', label: 'Media_name', type: 'names', nameKey: 'media', prop: 'names.media', minWidth: 110, overflow: true },
  // suggest='entity'(2026-12-02): 表头第二行放名称搜索框, 下拉建议来自 /query/entity-suggest, 点选按 tid/oid/lid 精确过滤
  { key: 'names.tracker', label: 'Tracker_name', type: 'names', nameKey: 'tracker', prop: 'names.tracker', minWidth: 210, overflow: true, suggest: 'entity' },
  { key: 'names.lander', label: 'Lander_name', type: 'names', nameKey: 'lander', prop: 'names.lander', minWidth: 210, overflow: true, suggest: 'entity' },
  { key: 'names.offer', label: 'Offer_name', type: 'names', nameKey: 'offer', prop: 'names.offer', minWidth: 210, overflow: true, suggest: 'entity' },
  // suggest='recent'：表头输入框聚焦时弹出最近创建的 5 个 code 快捷面板(/query/path-codes)
  { key: 'path_code', label: 'code', type: 'filter', prop: 'path_code', filterKey: 'path_code', suggest: 'recent', width: 140, overflow: true, defaultHidden: true },
  // campaign_name/adset_name/creative_name/ip_address：2026-09-03 接口新增的专属查询串 → 表头过滤列;
  // 2026-11-11 起接口为**模糊(包含)**匹配, 两个 click_id 仍精确
  { key: 'campaign_name', label: 'campaign_name', type: 'filter', prop: 'campaign_name', filterKey: 'campaign_name', minWidth: 160, overflow: true, defaultHidden: true },
  { key: 'campaign_id', label: 'campaign_id', type: 'plain', prop: 'campaign_id', minWidth: 120, overflow: true, defaultHidden: true },
  { key: 'adset_name', label: 'adset_name', type: 'filter', prop: 'adset_name', filterKey: 'adset_name', minWidth: 140, overflow: true, defaultHidden: true },
  { key: 'adset_id', label: 'adset_id', type: 'plain', prop: 'adset_id', minWidth: 100, overflow: true, defaultHidden: true },
  { key: 'creative_name', label: 'creative_name', type: 'filter', prop: 'creative_name', filterKey: 'creative_name', minWidth: 140, overflow: true, defaultHidden: true },
  { key: 'creative_id', label: 'creative_id', type: 'plain', prop: 'creative_id', minWidth: 100, overflow: true, defaultHidden: true },
  { key: 'subid', label: 'subid', type: 'plain', prop: 'subid', minWidth: 100, overflow: true, defaultHidden: true },
  { key: 's1', label: 's1', type: 'plain', prop: 's1', minWidth: 90, overflow: true, defaultHidden: true },
  { key: 's2', label: 's2', type: 'plain', prop: 's2', minWidth: 90, overflow: true, defaultHidden: true },
  { key: 's3', label: 's3', type: 'plain', prop: 's3', minWidth: 90, overflow: true, defaultHidden: true },
  { key: 's4', label: 's4', type: 'plain', prop: 's4', minWidth: 90, overflow: true, defaultHidden: true },
  { key: 's5', label: 's5', type: 'plain', prop: 's5', minWidth: 90, overflow: true, defaultHidden: true },
  { key: 'user_agent', label: 'user_agent', type: 'plain', prop: 'user_agent', minWidth: 220, overflow: true, defaultHidden: true, dupGroup: true },
  { key: 'lander_url', label: 'lander_url', type: 'plain', prop: 'lander_url', minWidth: 220, overflow: true },
  // offer_url 列(2026-12-14): 最终 Offer 地址(占位符已替换)。后端 /query/clicks 的 final_offer_url 已把两种流程合并——
  // 直跳=点击行的 offer_url; 经 LP=该点击最新一条 LP 点击的 offer_url; 未点 CTA / 回写未完成为空。
  // 已有列设置的用户由 mergeColumns 自动把新列补在末尾(默认可见), 不用手动开启。
  { key: 'offer_url', label: 'offer_url', type: 'plain', prop: 'final_offer_url', minWidth: 260, overflow: true },
  // preview_url 列已去掉(2026-12-03): 打开落地页预览的入口并入预览图列的跳转图标; 库中残留的该列设置由 mergeColumns 自动剔除
  { key: 'referer', label: 'referer', type: 'plain', prop: 'referer', minWidth: 220, overflow: true, defaultHidden: true }
]

// 工作副本：齿轮面板只改它（visible / 顺序），不影响 DEFAULT_COLUMNS
// 初始为默认配置；数据库设置异步加载回来后覆盖（加载期间先渲染默认列，避免空白）
const columns = ref(DEFAULT_COLUMNS.map((c) => ({ ...c, visible: !c.defaultHidden })))
const visibleColumns = computed(() => columns.value.filter((c) => c.visible))

// ===== 持久化（数据库 ui_settings，按用户+页面）=====
const COLUMN_SETTINGS_PAGE_KEY = 'ef_tracker_clicks'
const systemStore = useSystemStore()

// 将库中设置（可能缺列/多列/乱序）与当前 DEFAULT_COLUMNS 对齐：
// 库里没有的新列 → 按默认值追加到尾部；库里多余的死键 → 丢弃
function mergeColumns(saved) {
  const defaults = DEFAULT_COLUMNS
  const defByKey = new Map(defaults.map((c) => [c.key, c]))
  const seen = new Set()
  const merged = []
  for (const item of saved || []) {
    const def = defByKey.get(item.key)
    if (!def) continue // 代码里已删除的列
    // width(2026-12-04 起): 用户拖拽过的列宽随设置存库; 只接受 ≥60 的整数, 非法/缺省回落代码默认宽。
    // 2026-12-21 起只有 widthTouched=true(用户拖过)的列才存宽度, 这样代码里的默认宽度改了能直接生效
    // (此前所有列宽都被原样存库, ID 列默认 80→110 用户根本看不到变化)。
    // 兼容老记录(没有 widthTouched 字段、所有列都带 width): 宽度等于该列旧默认值(def.legacyWidths)的
    // 视为"只是被冻结的默认值", 其余当作用户拖过的保留。
    const savedWidth = Number(item.width)
    const validWidth = Number.isFinite(savedWidth) && savedWidth >= 60 ? Math.round(savedWidth) : null
    const legacyDefaults = Array.isArray(def.legacyWidths) ? def.legacyWidths : []
    const userSetWidth =
      validWidth !== null &&
      (item.widthTouched === true || (!('widthTouched' in item) && !legacyDefaults.includes(validWidth)))
    merged.push({
      ...def,
      width: userSetWidth ? validWidth : def.width,
      widthTouched: userSetWidth,
      visible: item.visible !== false
    })
    seen.add(def.key)
  }
  for (const def of defaults) {
    if (!seen.has(def.key)) {
      merged.push({ ...def, visible: !def.defaultHidden }) // 新列按默认可见性补进
    }
  }
  return merged
}

// 当前列顺序+可见性+列宽 → 存库（静默失败，不阻塞面板操作）
function persistColumns() {
  systemStore
    .saveUiColumnSettingsAction(
      COLUMN_SETTINGS_PAGE_KEY,
      columns.value.map((c) => ({
        key: c.key,
        visible: c.visible !== false,
        widthTouched: c.widthTouched === true,
        width: c.widthTouched ? c.width : undefined // 没拖过的不存, 让代码默认宽度始终生效
      }))
    )
    .catch(() => {})
}

async function loadColumns() {
  try {
    const saved = await systemStore.getUiColumnSettingsAction(COLUMN_SETTINGS_PAGE_KEY)
    if (Array.isArray(saved) && saved.length > 0) {
      columns.value = mergeColumns(saved)
    }
  } catch {
    // 读库失败保持默认配置，不影响使用
  }
}

// 齿轮配置面板
const colListRef = ref(null)
let sortableInstance = null

// 重置 = 删除库中记录，回到 DEFAULT_COLUMNS 默认顺序与可见性
function resetColumns() {
  systemStore.removeUiColumnSettingsAction(COLUMN_SETTINGS_PAGE_KEY).catch(() => {})
  columns.value = DEFAULT_COLUMNS.map((c) => ({ ...c, visible: !c.defaultHidden }))
}

// 面板展开后挂 Sortable（幂等）。popover 内容 teleported 且关闭即卸载，
// 故每次 @after-enter 重新挂载、@hide 销毁，保证绑定的始终是当前 DOM。
function ensureSortable() {
  if (!colListRef.value) return
  if (sortableInstance) sortableInstance.destroy()
  sortableInstance = Sortable.create(colListRef.value, {
    animation: 150,
    handle: '.col-drag-handle',
    ghostClass: 'col-sortable-ghost',
    chosenClass: 'col-sortable-chosen',
    onEnd: ({ oldIndex, newIndex }) => {
      if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return
      const arr = [...columns.value]
      const [moved] = arr.splice(oldIndex, 1)
      arr.splice(newIndex, 0, moved)
      columns.value = arr // 同步回数据，Vue 按 key(col.key) 重排便表格列顺序
      persistColumns()
    }
  })
}

function onPanelShown() {
  nextTick(ensureSortable)
}

function onPanelHidden() {
  if (sortableInstance) {
    sortableInstance.destroy()
    sortableInstance = null
  }
}

// daterange → start/end。end 为排除上界（<），因此 +1 天以包含结束日整天
function rangeToParams(range) {
  if (!range || range.length !== 2) return {}
  const [d1, d2] = range
  const pad = (n) => String(n).padStart(2, '0')
  const fmt = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} 00:00:00`
  const end = new Date(d2.getTime())
  end.setDate(end.getDate() + 1)
  return { start: fmt(d1), end: fmt(end) }
}

// code 列筛选框的快捷选项(2026-11-11)：
//   空输入聚焦 = 最近创建的 5 个 code（按 tz 缓存，切时区重拉一次）；
//   键入内容   = 实时请求**全量模糊匹配**的 code(/query/path-codes?kw=, 按创建时间倒序最多 20 条)，
//               点选某条即精确按该 code 搜索（el-autocomplete 的 debounce=300 防抖已够，表仅数百行）。
let recentPathCodes = null
let recentPathCodesTz = null
function toSuggestItems(res) {
  return (res?.list || []).map(r => ({ value: r.code, code: r.code, created_at: r.created_at }))
}
function fetchRecentPathCodes(qs, cb) {
  const kw = String(qs || '').trim()
  if (kw) {
    getRecentPathCodes({ tz: tz.value, kw, limit: 20 })
      .then(res => cb(toSuggestItems(res)))
      .catch(() => cb([]))
    return
  }
  if (recentPathCodes && recentPathCodesTz === tz.value) {
    cb(recentPathCodes)
    return
  }
  getRecentPathCodes({ tz: tz.value })
    .then(res => {
      recentPathCodesTz = tz.value
      recentPathCodes = toSuggestItems(res)
      cb(recentPathCodes)
    })
    .catch(() => {
      recentPathCodesTz = tz.value
      recentPathCodes = []
      cb([])
    })
}


// ===== 国家列(2026-12-03, docs/56): 中文名显示 + 按中文名/代码模糊建议 =====
// ISO 3166-1 alpha-2 全集(249 个, 稳定标准, 内嵌); 中文名运行时用浏览器原生 Intl.DisplayNames(["zh"]) 翻译
// (跟随浏览器 CLDR 更新, 不硬编码名称表)。Intl 对 CF 的特殊码 "T1"(Tor) 会抛错, 一律 try/catch 回退显示原码。
const ISO_COUNTRY_CODES = [
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AQ", "AR", "AS", "AT", "AU", "AW",
  "AX", "AZ", "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN",
  "BO", "BQ", "BR", "BS", "BT", "BV", "BW", "BY", "BZ", "CA", "CC", "CD", "CF", "CG",
  "CH", "CI", "CK", "CL", "CM", "CN", "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ",
  "DE", "DJ", "DK", "DM", "DO", "DZ", "EC", "EE", "EG", "EH", "ER", "ES", "ET", "FI",
  "FJ", "FK", "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GF", "GG", "GH", "GI", "GL",
  "GM", "GN", "GP", "GQ", "GR", "GS", "GT", "GU", "GW", "GY", "HK", "HM", "HN", "HR",
  "HT", "HU", "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT", "JE", "JM",
  "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN", "KP", "KR", "KW", "KY", "KZ", "LA",
  "LB", "LC", "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME",
  "MF", "MG", "MH", "MK", "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU",
  "MV", "MW", "MX", "MY", "MZ", "NA", "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP",
  "NR", "NU", "NZ", "OM", "PA", "PE", "PF", "PG", "PH", "PK", "PL", "PM", "PN", "PR",
  "PS", "PT", "PW", "PY", "QA", "RE", "RO", "RS", "RU", "RW", "SA", "SB", "SC", "SD",
  "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS", "ST", "SV",
  "SX", "SY", "SZ", "TC", "TD", "TF", "TG", "TH", "TJ", "TK", "TL", "TM", "TN", "TO",
  "TR", "TT", "TV", "TW", "TZ", "UA", "UG", "UM", "US", "UY", "UZ", "VA", "VC", "VE",
  "VG", "VI", "VN", "VU", "WF", "WS", "YE", "YT", "ZA", "ZM", "ZW"
]
// 城市显示: 库里小写 "taipei" / "san antonio" → "Taipei" / "San Antonio"(每个空格分隔词首字母大写)
// 城市显示: "Los Angeles - 洛杉矶"(字典有中文名) / "Elkin"(长尾无翻译只显英文)。
// 库里存小写; 每个空格分隔词首字母大写。注意正则必须是 \s(空白)——首版被转义吃掉成 s 会把 kansas 变 KansAs。
function cityLabel(c) {
  const en = String(c || '').replace(/(^|\s)([a-z])/g, (m, sp, ch) => sp + ch.toUpperCase())
  const zh = cityZh(c)
  return zh ? `${en} - ${zh}` : en
}
const regionDisplay = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["zh"], { type: "region" }) : null
function regionName(code) {
  if (!code) return ""
  if (!regionDisplay) return code
  try {
    const n = regionDisplay.of(code)
    return n && n !== code ? n : code
  } catch {
    return code
  }
}
// 语言中文名(12-03 用户要求 "en - 英语" 格式): 同样用 Intl.DisplayNames(type:language); 列里存的是主语言小写(en/zh),
// 带地区的会显示"美国英语"之类——列里只有主语言, 不会出现。非法码回退原值。
const languageDisplay = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["zh"], { type: "language" }) : null
function languageName(code) {
  if (!code) return ""
  if (!languageDisplay) return code
  try {
    const n = languageDisplay.of(code)
    return n && n !== code ? n : code
  } catch {
    return code
  }
}
// 语言列建议(12-03): 常见 30 个语言码内嵌(点击表 language 列实际出现的集合; Intl 无枚举 API), 中文名运行时翻译;
// 用户输入不在列表里的 2~3 字母码按代码直接过滤(回车路径), 不被列表限制
const LANGUAGE_CODES = ["en","zh","es","fr","de","pt","ja","ko","ru","ar","hi","nl","sv","it","pl","tr","id","vi","th","tl","ms","fa","he","uk","cs","da","fi","no","el","hu","ro"]
const LANGUAGE_LIST = LANGUAGE_CODES.map(c => ({ code: c, name: languageName(c) }))
const languageInput = ref("")
function fetchLanguageSuggest(qs, cb) {
  const kw = String(qs || "").trim()
  if (!kw) { cb(LANGUAGE_LIST.filter(l => ["en","zh","es","fr","de","pt","ja","ko","ru","ar"].includes(l.code))); return }
  const low = kw.toLowerCase()
  const byName = [], byCode = []
  for (const l of LANGUAGE_LIST) {
    if (l.name.includes(kw)) byName.push({ value: l.name, ...l })
    else if (l.code.startsWith(low) || l.code.includes(low)) byCode.push({ value: l.name, ...l })
  }
  cb([...byName, ...byCode].slice(0, 20))
}
function applyLanguage(item) {
  languageInput.value = item.name
  filters.language = item.code
  handleSearch()
}
function onLanguageSelect(item) { applyLanguage(item) }
function onLanguageEnter() {
  const kw = languageInput.value.trim()
  if (!kw) { onLanguageClear(); return }
  const low = kw.toLowerCase()
  // 任意 2~3 字母都按代码过滤(列表外的语言也能搜); 非代码输入取第一条建议
  if (/^[a-z]{2,3}$/.test(low)) {
    const nm = languageName(low)
    applyLanguage({ code: low, name: nm !== low ? nm : low })
    return
  }
  let first = null
  fetchLanguageSuggest(kw, (list) => { first = list[0] || null })
  if (first) applyLanguage(first)
  else { filters.language = ""; handleSearch() }
}
function onLanguageClear() {
  languageInput.value = ""
  filters.language = ""
  handleSearch()
}
// 预计算 [code, name] 一次, 建议时按"中文名包含 或 代码前缀/包含"过滤, 最多 20 条; 空 = 常用 20 个(按点击量)
const COUNTRY_LIST = ISO_COUNTRY_CODES.map(c => ({ code: c, name: regionName(c) }))
const countryInput = ref("")
function fetchCountrySuggest(qs, cb) {
  const kw = String(qs || "").trim()
  if (!kw) { cb(COUNTRY_LIST.filter(c => ["US","CA","GB","AU","DE","FR","JP","BR","MX","IN","CN","KR","IT","ES","NL","SE","NG","ZA","AE","SG"].includes(c.code))); return }
  const up = kw.toUpperCase()
  const byName = [], byCode = []
  for (const c of COUNTRY_LIST) {
    if (c.name.includes(kw)) byName.push({ value: c.name, ...c })
    else if (c.code.startsWith(up) || c.code.includes(up)) byCode.push({ value: c.name, ...c })
  }
  cb([...byName, ...byCode].slice(0, 20))
}
function applyCountry(item) {
  countryInput.value = item.name
  filters.country = item.code
  handleSearch()
}
function onCountrySelect(item) { applyCountry(item) }
// 回车不点选: 输入本身是合法 2 字母代码 → 直接按代码; 否则取第一条建议; 都没有 → 不过滤
function onCountryEnter() {
  const kw = countryInput.value.trim()
  if (!kw) { onCountryClear(); return }
  const up = kw.toUpperCase()
  if (up.length === 2 && ISO_COUNTRY_CODES.includes(up)) {
    applyCountry({ code: up, name: regionName(up) })
    return
  }
  let first = null
  fetchCountrySuggest(kw, (list) => { first = list[0] || null })
  if (first) applyCountry(first)
  else { filters.country = ""; handleSearch() }
}
function onCountryClear() {
  countryInput.value = ""
  filters.country = ""
  handleSearch()
}

// ===== Tracker/Offer/Lander_name 三列的名称搜索框(2026-12-02) =====
// 点击行只有 tid/oid/lid 没有名称, 所以"按名称搜"= 先把名称片段解析成 id 再精确过滤。
//   nameInputs: 输入框显示的名称; entityIds: 名称框选中的 id(独立状态, **不写 filters.tid/oid/lid**——
//   那三个是 tid/oid/lid 数字列输入框的 v-model, 写了会串到数字框里); buildParams 时把 entityIds 合并进 tid/oid/lid。
//   两边都填时名称框优先(用户更可能以名称为主)。下拉建议来自 /query/entity-suggest, el-autocomplete debounce=300。
const ENTITY_FILTER_KEY = { tracker: 'tid', offer: 'oid', lander: 'lid' }
const nameInputs = reactive({ tracker: '', offer: '', lander: '' })
const entityIds = reactive({ tracker: '', offer: '', lander: '' })

function fetchEntitySuggest(col, qs, cb) {
  const kw = String(qs || '').trim()
  getEntitySuggest({ type: col.nameKey, kw, limit: 20 })
    .then(res => cb((res?.list || []).map(r => ({ value: r.name, id: r.id, name: r.name }))))
    .catch(() => cb([]))
}
function applyEntity(col, item) {
  nameInputs[col.nameKey] = item.name
  entityIds[col.nameKey] = String(item.id)
  handleSearch()
}
function onEntitySelect(col, item) { applyEntity(col, item) }
// 回车不点选: 取当前输入的第一条建议; 没有建议则不过滤该维度
function onEntityEnter(col) {
  const kw = String(nameInputs[col.nameKey] || '').trim()
  if (!kw) {
    entityIds[col.nameKey] = ''
    handleSearch()
    return
  }
  getEntitySuggest({ type: col.nameKey, kw, limit: 1 })
    .then(res => {
      const first = res?.list?.[0]
      if (first) applyEntity(col, first)
      else entityIds[col.nameKey] = ''
    })
    .finally(() => handleSearch())
}
function onEntityClear(col) {
  nameInputs[col.nameKey] = ''
  entityIds[col.nameKey] = ''
  handleSearch()
}

// 当前页内 media_click_id 重复高亮(2026-12-04 用户要求): 同一 media_click_id 在**本页**出现 ≥2 次的行,
// 该列单元格染底色, **不同重复组不同颜色**(8 色调色板按组序循环); 全部唯一则不染。
// 只看当前页(用户选 10 条就比这 10 条, 选 100 条就比 100 条), 跨页不比。
// 背景: 同一媒体点击 id 重复进来 = 刷量/重试风暴信号(与 timeline 的 u_clicks 判读同口径), 一眼看出且有几种重复。
const dupMediaClickIds = ref(new Map()) // 兼容保留(旧名): 现为 dupGroups.media_click_id 的引用, 不再单独维护
// dupGroups(2026-12-04 泛化): 列 key → Map<值, 组序号>; **每列各自分组**, ip 的第 1 组和 ua 的第 1 组
// 颜色相同(都是调色板第 1 色)但互不关联——只比本列内的重复。
const dupGroups = ref({})
function computeDupMediaClickIds() {
  const colKeys = columns.value.filter((c) => c.dupGroup).map((c) => ({ key: c.key, prop: c.prop }))
  const out = {}
  for (const { key, prop } of colKeys) {
    const cnt = new Map()
    for (const r of tableData.value) {
      const v = r?.[prop]
      if (v) cnt.set(String(v), (cnt.get(v) || 0) + 1)
    }
    const dup = new Map()
    for (const [v, n] of cnt) if (n >= 2) dup.set(v, dup.size)
    out[key] = dup
  }
  dupGroups.value = out
  dupMediaClickIds.value = out.media_click_id || new Map()
}
// 单元格 class: 唯一 → [](无背景); 重复 → ['mcid-dup', 'mcid-g<N>'](24 色循环)
// 各列颜色起始偏移(2026-12-04 用户要求"三列颜色顺序不要一样"): 同一套 24 色, 但各列从不同位置起算——
// ip 从第 1 色起, media_click_id 跳过 8 色, user_agent 跳过 16 色; 三列各自的第 1 组颜色互不相同,
// 且三列加起来正好铺满 24 色不重叠。每列内部仍按组序递增。
const DUP_COLOR_OFFSET = { ip: 0, media_click_id: 8, user_agent: 16 }
function dupCellClass(colKey, value) {
  const g = dupGroups.value[colKey]
  if (!g || value == null || value === '' || !g.has(String(value))) return []
  const off = DUP_COLOR_OFFSET[colKey] || 0
  return ['mcid-dup', 'mcid-g' + ((g.get(String(value)) + off) % 24)]
}

function buildParams() {
  const p = {
    page: pagination.page,
    size: pagination.pageSize,
    tz: tz.value
  }
  if (filters.mid) p.mid = filters.mid
  // 名称搜索框(entityIds)与 tid/oid/lid 数字框(filters)都映射到同一查询串, 名称框优先
  p.tid = entityIds.tracker || filters.tid || undefined
  p.oid = entityIds.offer || filters.oid || undefined
  p.lid = entityIds.lander || filters.lid || undefined
  if (filters.path_code) p.path_code = filters.path_code
  // 两个 click_id 走专用精确查询串（避免 keyword 模糊扫多列，性能更好）
  if (filters.media_click_id) p.media_click_id = filters.media_click_id
  if (filters.system_click_id) p.system_click_id = filters.system_click_id
  // campaign/adset/creative/ip 四个专属精确查询串（2026-09-03 接口新增）
  if (filters.campaign_name) p.campaign_name = filters.campaign_name
  if (filters.adset_name) p.adset_name = filters.adset_name
  if (filters.creative_name) p.creative_name = filters.creative_name
  if (filters.ip_address) p.ip_address = filters.ip_address
  if (filters.language) p.language = filters.language
  if (filters.country) p.country = filters.country
  if (filters.city) p.city = filters.city
  p.with_names = true // 返回 mid/tid/oid/lid 对应的名称（names 字段）
  p.with_funnel = true // 返回归因漏斗（funnel：到达LP / 点击Offer / 转化 / 媒体下发）
  if (funnelStepFilter.value) p.funnel_step = funnelStepFilter.value // 漏斗步骤筛选（点击漏斗徽章设置）
  Object.assign(p, rangeToParams(dateRange.value))
  return p
}

async function loadData() {
  loading.value = true
  // 清掉旧数据：配合 rows-loading-mask 蒙版（行首 Loading 动画盖在表格上），
  // 空表格 + 蒙版即「每页 N 行、每行行首一枚加载动画」的效果
  tableData.value = []
  try {
    const result = await getClicks(buildParams())
    tableData.value = result?.list || []
    computeDupMediaClickIds() // 重新计算各 dupGroup 列(ip / media_click_id / user_agent)的重复组
    total.value = result?.total ?? 0
    fetchScreenshots() // 异步取 reached_lp 行的 LP 预览图，不阻塞表格渲染
  } catch (error) {
    ElMessage.error('加载失败: ' + (error?.response?.data?.error || error?.message || '网络错误'))
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  pagination.page = 1
  loadData()
}

// ===== 图表tab联动(2026-11-20): 总览页点击漏斗数字跳转带 path_code(+start/end), 本面板接管过滤并加载 =====
const route = useRoute()
// 面板保活(v-show 不销毁), 再次跳转靠 watch 刷新; query 无 path_code 时不动用户手动筛选
function applyRouteQuery(q) {
  let touched = false
  if (q.path_code) { filters.path_code = String(q.path_code); touched = true }
  if (q.start && q.end) {
    const s = new Date(String(q.start).slice(0, 10) + 'T00:00:00')
    const e = new Date(String(q.end).slice(0, 10) + 'T00:00:00')
    if (!isNaN(s) && !isNaN(e)) {
      e.setDate(e.getDate() - 1) // query 的 end 是排他上界(次日0点), 回退一天对齐 datepicker 含当天语义
      dateRange.value = [s, e]
      touched = true
    }
  }
  if (touched) handleSearch()
  return touched
}
watch(() => route.query, (q) => { if (q.tab === 'clicks') applyRouteQuery(q) })

function handleSizeChange(size) {
  pagination.pageSize = size
  pagination.page = 1
  loadData()
}

function handleCurrentChange(page) {
  pagination.page = page
  loadData()
}

onMounted(() => {
  if (!applyRouteQuery(route.query)) loadData()
  loadColumns() // 异步加载库中列设置，回来后覆盖默认配置（不阻塞列表首屏）
  nextTick(calcTableHeight) // 等 DOM 渲染完再测量表格上方占位（Tab 栏 + 筛选区）
  window.addEventListener('resize', calcTableHeight)
  nextTick(() => {
    // 捕获阶段挂 window: scroll 不冒泡但可捕获, 表格内部/外层容器/页面本身的滚动全覆盖
    window.addEventListener('scroll', onBodyScrollCloseSuggest, true)
    prevBodyOverflowX = document.body.style.overflowX
    document.body.style.overflowX = 'hidden'
  })
  // 时间线：用户上次是打开状态（或首次默认）→ 直接加载图表数据
  if (timelineVisible.value) {
    loadTimeline()
  }
})

// 刷新按钮 5 秒倒计时（点击后禁用，防止频繁刷新）
const refreshCountdown = ref(0)
let refreshTimer = null

function handleRefresh() {
  if (refreshCountdown.value > 0) return
  loadData()
  refreshCountdown.value = 5
  clearInterval(refreshTimer)
  refreshTimer = setInterval(() => {
    refreshCountdown.value--
    if (refreshCountdown.value <= 0) {
      clearInterval(refreshTimer)
      refreshTimer = null
    }
  }, 1000)
}

onUnmounted(() => {
  clearInterval(refreshTimer)
  refreshTimer = null
  window.removeEventListener('resize', calcTableHeight)
  window.removeEventListener('scroll', onBodyScrollCloseSuggest, true)
  document.body.style.overflowX = prevBodyOverflowX
  unbindHeaderDrag()
  if (timelineAbort) {
    timelineAbort.abort() // 离开页面时取消在途的时间线请求(后端 ctx 跟着取消, 不白烧 DB)
    timelineAbort = null
  }
  if (timelineChart) {
    timelineChart.dispose()
    timelineChart = null
  }
})

// ===== 时间桶点击量统计（/query/stats/timeline，排查负载告警用）=====
// 弹层形式：折线图，四个视图开关独立控制画哪些线——
//   总点击   = clicks（不去重的点击行数，默认开，纯画线开关）
//   独立点击 = u_clicks（media_click_id 去重，默认开，纯画线开关）
//   LP展示   = 到达的点击数（着陆按系统点击 id 去重；开启时请求带 with_lp=1）
//   LP到达率 = 右轴到达率%（= lp_reached_clicks ÷ clicks，分母不去重分子按点击去重）——
//              用于发现域名被谷歌标记 / LP 服务器挂导致的"点了进不去"：clicks 平稳 +
//              到达率断崖 = LP 侧问题（所有 LP 一起跌=域名级，单个 LP 跌=该 LP 服务器）。
// 默认：昨天此时~现在（近 24 小时）、UTC+8、30m 桶；时间范围四个预设，桶粒度随范围联动。
// 状态（是否打开 / 时间范围 / 时间桶 / 四个视图开关）持久化到 localStorage，切走再切回保留
const TIMELINE_STATE_KEY = 'ef_clicks_timeline'

// 时间范围预设：key + 标签 + 该范围允许的桶粒度 + 默认桶（切到该范围时自动选中）
const TIMELINE_RANGES = [
  { key: '1h', label: '近 1 小时', buckets: ['1m', '5m', '10m'], defaultBucket: '1m' },
  { key: 'today', label: '今天零点 ~ 现在', buckets: ['5m', '10m', '30m', '1h'], defaultBucket: '30m' },
  { key: '24h', label: '昨天此时 ~ 现在', buckets: ['10m', '30m', '1h'], defaultBucket: '30m' },
  { key: '7d', label: '近 7 天', buckets: ['30m', '1h'], defaultBucket: '1h' }
]

function readTimelineState() {
  try {
    const saved = JSON.parse(localStorage.getItem(TIMELINE_STATE_KEY) || '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}
const savedTimeline = readTimelineState()
const savedRange = TIMELINE_RANGES.find((r) => r.key === savedTimeline.range)?.key
const savedBucket = savedRange
  ? (TIMELINE_RANGES.find((r) => r.key === savedRange)?.buckets.includes(savedTimeline.bucket)
      ? savedTimeline.bucket
      : TIMELINE_RANGES.find((r) => r.key === savedRange)?.defaultBucket)
  : null

// visible 缺省（无存档）= false：时间线默认隐藏；用户打开后按记忆恢复
const timelineVisible = ref(savedTimeline.visible === true)
const timelineLoading = ref(false)
const timelineBucket = ref(savedBucket || '30m') // 默认 30m
const timelineRange = ref(savedRange || '24h') // 默认：昨天此时 ~ 现在
// 四个视图开关：总点击(clicks) / 独立点击(u_clicks) / LP展示(到达的点击数) / LP到达率(%)
// 任一 LP 开关开启 → 请求带 with_lp=1；旧存档单开关 with_lp=true 迁移为两个 LP 开关全开
const legacyLP = savedTimeline.with_lp === true
const timelineShowTotal = ref(savedTimeline.show_total !== false && savedTimeline.show_clicks !== false) // 默认开
const timelineShowUnique = ref(savedTimeline.show_unique !== false && savedTimeline.show_clicks !== false) // 默认开
const timelineShowLP = ref(savedTimeline.show_lp === true || legacyLP)
const timelineShowRate = ref(savedTimeline.show_rate === true || legacyLP)
const timelineNeedLP = computed(() => timelineShowLP.value || timelineShowRate.value)
const timelineData = ref(null)
const timelineChartRef = ref(null)
let timelineChart = null

// 当前范围允许的桶粒度列表（模板 v-for 用）
const timelineBuckets = computed(() => {
  return TIMELINE_RANGES.find((r) => r.key === timelineRange.value)?.buckets || []
})

// 底部口径提示随视图切换：默认(流量排查) / 任一 LP 开关开启(到达侧诊断)
const timelineHint = computed(() =>
  timelineNeedLP.value
    ? '到达率 = 到达的点击数 ÷ 点击数（分母不去重、分子按点击去重）；clicks 平稳 + 到达率断崖 = LP 侧问题（所有 LP 一起跌 = 域名被标记，单个 LP 跌 = 该 LP 服务器挂）；基线本就 <100%，看相对变化；偶发单桶 >100% 是跨桶错位，属预期'
    : 'clicks 尖峰 + u_clicks 平 = 可疑流量(刷量)；两条同涨 = 真实流量上涨'
)

function saveTimelineState() {
  localStorage.setItem(TIMELINE_STATE_KEY, JSON.stringify({
    visible: timelineVisible.value,
    range: timelineRange.value,
    bucket: timelineBucket.value,
    show_total: timelineShowTotal.value,
    show_unique: timelineShowUnique.value,
    show_lp: timelineShowLP.value,
    show_rate: timelineShowRate.value
  }))
}

function toggleTimeline() {
  timelineVisible.value = !timelineVisible.value
  saveTimelineState()
  if (timelineVisible.value && !timelineData.value) {
    loadTimeline()
  }
}

// 时间线展开/收起 → 表格上方占位变化 → 重算表格高度（保持 TABLE_MIN_HEIGHT 下限，
// 展开后表格不收缩，页面整体超出视口出滚动条）
watch(timelineVisible, () => {
  nextTick(calcTableHeight)
})

// 按预设范围算出 start/end（tz 墙钟字符串），start/end 半开区间 [start, end)
function timelineWindow() {
  const pad = (n) => String(n).padStart(2, '0')
  const fmt = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`
  const now = new Date()
  if (timelineRange.value === '1h') {
    return { start: fmt(new Date(now.getTime() - 60 * 60 * 1000)), end: fmt(now) }
  }
  if (timelineRange.value === 'today') {
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    return { start: fmt(midnight), end: fmt(now) }
  }
  if (timelineRange.value === '7d') {
    return { start: fmt(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)), end: fmt(now) }
  }
  // '24h'
  return { start: fmt(new Date(now.getTime() - 24 * 60 * 60 * 1000)), end: fmt(now) }
}

// 请求代次 + 取消：24h/7d 窗的聚合要跑几秒，用户在这期间连点「切桶/切范围/切 LP 开关」会叠出
// 多条并发查询（后端各跑各的，慢的那条最后回来还会把新参数的图覆盖掉）。
// seq 只认最后一次发起的响应；AbortController 取消上一个在途请求——后端用的是
// c.Request.Context()，客户端一断查询立即取消，不会出现"前端不要了、DB 还在跑"。
let timelineSeq = 0
let timelineAbort = null

async function loadTimeline() {
  const { start, end } = timelineWindow()
  const p = { bucket: timelineBucket.value, tz: 8, start, end } // 时间线固定 UTC+8，不随页面筛选区的 tz 走
  if (timelineNeedLP.value) p.with_lp = 1
  const seq = ++timelineSeq
  if (timelineAbort) timelineAbort.abort()
  timelineAbort = new AbortController()
  timelineLoading.value = true
  try {
    const res = await getClicksTimeline(p, timelineAbort.signal)
    if (seq !== timelineSeq) return // 已被更新的请求取代：丢弃，不覆盖新图
    timelineData.value = res
    await nextTick()
    renderTimelineChart()
  } catch (error) {
    // ERR_CANCELED = 自己取消的；seq 过期 = 已被新请求取代。两种都不是错误，不弹提示。
    if (error?.code === 'ERR_CANCELED' || seq !== timelineSeq) return
    ElMessage.error('时间线加载失败: ' + (error?.response?.data?.error || error?.message || '网络错误'))
  } finally {
    if (seq === timelineSeq) timelineLoading.value = false
  }
}

function switchTimelineBucket(b) {
  timelineBucket.value = b
  saveTimelineState()
  loadTimeline()
}

// 视图开关切换：总点击/独立点击是纯画线开关（不改变请求参数，本地重画即可）；
// 两个 LP 开关改变 with_lp 参数（返回结构不同），必须重载
function toggleTimelineSeries(kind) {
  if (kind === 'total' || kind === 'unique') {
    if (kind === 'total') timelineShowTotal.value = !timelineShowTotal.value
    else timelineShowUnique.value = !timelineShowUnique.value
    saveTimelineState()
    renderTimelineChart()
    return
  }
  if (kind === 'lp') timelineShowLP.value = !timelineShowLP.value
  if (kind === 'rate') timelineShowRate.value = !timelineShowRate.value
  saveTimelineState()
  loadTimeline()
}

function switchTimelineRange(r) {
  timelineRange.value = r
  // 切范围时把桶粒度跳到该范围的默认桶（每个范围有自己的默认粒度）
  const def = TIMELINE_RANGES.find((x) => x.key === r)?.defaultBucket
  if (def) timelineBucket.value = def
  saveTimelineState()
  loadTimeline()
}

function renderTimelineChart() {
  if (!timelineChartRef.value) return
  if (!timelineChart) {
    timelineChart = echarts.init(timelineChartRef.value)
  }
  const list = timelineData.value?.list || []
  // LP 数据可用 = 任一 LP 开关开着 且 响应确实带 lp_reached_clicks（不带 with_lp 的旧响应没这字段）
  const lpReady = timelineNeedLP.value && list.some(i => i.lp_reached_clicks != null)
  // 到达率 = 到达的点击数 ÷ 点击数（%），分母为 0 的桶置 null（折线断开，不画误导性的 0%）
  const ratio = lpReady
    ? list.map(i => (i.clicks > 0 ? Math.round((i.lp_reached_clicks / i.clicks) * 1000) / 10 : null))
    : []
  const yAxis = [
    { type: 'value', axisLabel: { fontSize: 11, color: '#5f6368' }, splitLine: { lineStyle: { color: '#f1f3f4' } } }
  ]
  const series = []
  if (timelineShowTotal.value) {
    series.push({ name: 'clicks（总点击）', type: 'line', smooth: true, symbol: 'none', data: list.map(i => i.clicks), lineStyle: { color: '#1a73e8', width: 2 }, itemStyle: { color: '#1a73e8' } })
  }
  if (timelineShowUnique.value) {
    series.push({ name: 'u_clicks（独立点击）', type: 'line', smooth: true, symbol: 'none', data: list.map(i => i.u_clicks), lineStyle: { color: '#1e8e3e', width: 2 }, itemStyle: { color: '#1e8e3e' } })
  }
  if (lpReady && timelineShowLP.value) {
    series.push({ name: '到达的点击数', type: 'line', smooth: true, symbol: 'none', data: list.map(i => i.lp_reached_clicks), lineStyle: { color: '#f9ab00', width: 2 }, itemStyle: { color: '#f9ab00' } })
  }
  const rateOn = lpReady && timelineShowRate.value
  if (rateOn) {
    series.push({ name: '到达率 %', type: 'line', smooth: true, symbol: 'none', yAxisIndex: 1, data: ratio, lineStyle: { color: '#d93025', width: 2 }, itemStyle: { color: '#d93025' } })
    // 右轴百分比：正常封顶 100，偶发滞后错位超 100 时自动抬高，不裁剪
    yAxis.push({ type: 'value', min: 0, max: v => Math.max(100, Math.ceil(v.max)), axisLabel: { fontSize: 11, color: '#5f6368', formatter: '{value}%' }, splitLine: { show: false } })
  }
  timelineChart.setOption({
    grid: { top: 30, bottom: 24, left: 40, right: rateOn ? 52 : 16, containLabel: true },
    xAxis: { type: 'category', data: list.map(i => i.key), axisLabel: { fontSize: 11, color: '#5f6368' } },
    yAxis,
    tooltip: { trigger: 'axis', backgroundColor: '#2c2c2c', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    legend: { show: true, top: 0, right: 0, itemWidth: 14, itemHeight: 8, textStyle: { fontSize: 12, color: '#5f6368' } },
    series
  }, true)
}
</script>

<style lang="less" scoped>
.google-content {
  padding: 8px;
  margin: 0 auto;
}

.content-card {
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  overflow: hidden;
}

.filter-section {
  padding: 16px 20px;
  border-bottom: 1px solid #e8eaed;
  background-color: #f8f9fa;
}

.filter-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}

.filter-items {
  flex: 1;
  min-width: 0;
}

.filter-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  // padding-top: 30px;
}

.filter-form {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;

  :deep(.el-form-item) {
    margin-bottom: 0;
    margin-right: 0;
  }

  :deep(.el-form-item__label) {
    color: #5f6368;
    font-size: 13px;
    font-weight: 500;
    width: auto;
  }
}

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

.btn-icon {
  width: 16px;
  height: 16px;
  fill: currentColor;

  &.is-loading {
    animation: btn-spin 0.8s linear infinite;
  }
}

@keyframes btn-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.table-wrapper {
  overflow-x: auto;
  position: relative;
}

/* 时间桶统计弹层：卡片内嵌在筛选区与表格之间，与页面其他卡片风格一致 */
.timeline-panel {
  margin: 0 0 12px;
  padding: 14px 16px 10px;
  background: #fff;
  border: 1px solid #e8eaed;
  border-radius: 8px;
}

.timeline-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
  flex-wrap: wrap;
}

.timeline-title {
  font-size: 13px;
  font-weight: 500;
  color: #202124;
}

.timeline-meta {
  font-size: 12px;
  color: #5f6368;
}

.timeline-buckets {
  display: flex;
  gap: 4px;
  margin-left: auto;
}

/* 时间范围预设按钮（与桶粒度同风格，浅底选中态） */
.timeline-ranges {
  display: flex;
  gap: 4px;
}

.timeline-range-btn {
  padding: 0 10px;
  height: 24px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: #fff;
  color: #5f6368;
  font-size: 11px;
  cursor: pointer;

  &:hover {
    background: #f1f3f4;
  }

  &.active {
    background: #e8f0fe;
    border-color: #1a73e8;
    color: #1a73e8;
  }
}

.timeline-bucket-btn {
  padding: 0 10px;
  height: 24px;
  border: 1px solid #dadce0;
  border-radius: 4px;
  background: #fff;
  color: #5f6368;
  font-size: 11px;
  cursor: pointer;

  &:hover {
    background: #f1f3f4;
  }

  &.active {
    background: #1a73e8;
    border-color: #1a73e8;
    color: #fff;
  }
}

/* LP 到达率开关：与桶粒度按钮同排，留 8px 分隔以示"是视图开关不是粒度" */
.lp-toggle {
  margin-left: 8px;
}

.timeline-chart {
  width: 100%;
  height: 200px;
}

.timeline-hint {
  font-size: 12px;
  color: #9aa0a6;
  margin-top: 4px;
}

/* 行级加载蒙版：只盖表格表体（第一行行首一枚「圆环+Loading」，组件来自 cell-loading.vue）。
   从表头底部开始（top = 两级表头高度 ~82px），表头不加蒙版、完全可见可交互。
   行高对齐 td(48px) + 1px 分隔线 */
.rows-loading-mask {
  position: absolute;
  top: 90px; /* 两级表头实测高度：第一行列名 44 + 第二行过滤行（含 padding）~46，留余量 */
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  background: rgba(255, 255, 255, 0.9);
  pointer-events: none; /* 不拦截点击 */
  overflow: hidden; /* 加载行数=pageSize, 大页(100条)时超出容器 → 裁掉超出部分, 加载期间不出滚动条(2026-11-20) */
}

.rows-loading-row {
  height: 49px; /* 对齐数据行高 48 + 1px 分隔线 */
  display: flex;
  align-items: center;
  padding-left: 14px;
  border-bottom: 1px solid #f1f3f4; /* 与数据行分隔线一致，撑起“行”的视觉 */
  box-sizing: border-box;
}

:deep(.google-table) {
  border: none;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif;

  // border=true 仅为启用列宽拖动（EP 的拖动逻辑 gated 在 props.border 上）；
  // 视觉上维持无边框谷歌风格：去掉 EP 外框与最右竖线
  &.el-table--border {
    border: none;

    .el-table__inner-wrapper::after {
      display: none;
    }
  }

  // 省略号截断修复：Element 的 .cell.el-tooltip 自带 min-width:50px（nowrap 长内容会把
  // 省略号顶出 td 边界），取消最小宽度让 .cell 能收缩到列宽内
  .cell.el-tooltip {
    min-width: 0 !important;
  }

  .el-table__header-wrapper {
    th {
      background-color: #f1f3f4;
      border-bottom: 1px solid #e8eaed;
      color: #3c4043;
      font-weight: 500;
      font-size: 13px;
      height: 44px;

      // 列间竖向分割线（最右列不加，贴合谷歌表格风格）
      &:not(:last-child) {
        border-right: 1px solid #e8eaed;
      }

      .cell {
        padding: 0 14px;
        text-align: center !important; // 表头文字统一居中（覆盖各列 align 的继承）
      }
    }
  }

  .el-table__body-wrapper {
    .el-table__row {
      border-bottom: 1px solid #f1f3f4;

      &:hover {
        background-color: #f8f9fa;

        td {
          background-color: transparent;
        }
      }

      td {
        color: #202124;
        font-size: 13px;
        height: 48px;

        // 列间竖向分割线（最右列不加，贴合谷歌表格风格）
        &:not(:last-child) {
          border-right: 1px solid #f1f3f4;
        }

        // 横向 padding 放在 .cell 上（Element 原生模式）而非 td 上：
        // .cell 自带 overflow:hidden + ellipsis，padding 在其盒模型内部，
        // 省略号在 .cell 内截断，绝不会越过 td 边界
        .cell {
          padding: 0 14px;
        }
      }
    }
  }

  &::before,
  &::after {
    display: none;
  }
}

// 多级表头的第二行 = 精确查询输入行：白底、上下留白，与第一行（灰底列名）视觉分离，形似 Clickflare 的过滤行
:deep(.google-table) {
  .el-table__header-wrapper {
    tr:nth-child(2) th {
      background-color: #fff;
      height: auto;
      padding: 6px 10px;

      .cell {
        padding: 0;
      }
    }

    // 第一行列名是自定义拖动区域：禁止选中文字，拖动手感更干净
    tr:first-child th .cell {
      user-select: none;
    }

    // 第一行列名（所有列的表头文字）加粗黑体
    tr:first-child th .cell {
      font-weight: 700;
      color: #202124;
    }
  }
}

// 设了筛选的列(isColFiltered): 仅二级表头(输入框行)蓝色高亮整框, 一级列名行不高亮;
// inset box-shadow 不改盒模型, 不影响列宽与拖动
:deep(.google-table) {
  .el-table__header-wrapper {
    tr:nth-child(2) th.th-filtered {
      box-shadow: inset 0 0 0 2px #1a73e8;
    }
  }
}

// 表头过滤输入框撑满列宽
.header-filter-input {
  width: 100%;
}

.date-text {
  color: #5f6368;
  font-size: 13px;
}

// 金额列用等宽数字字体（tabular figures），数字对齐、便于比较金额
:deep(.google-table td.col-money .cell) {
  font-family: ui-monospace, "JetBrains Mono", "SF Mono", Consolas, Menlo, monospace;
  font-variant-numeric: tabular-nums;
}

// 归因漏斗：LP › 点击 › 转化 › 回传，每段一个状态徽章，hover 显示时间/状态
.funnel-chain {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.funnel-step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 20px;
  padding: 0 6px;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  cursor: default;
  white-space: nowrap;
}

.funnel-arrow {
  color: #bdc1c6;
  font-size: 12px;
  line-height: 1;
}

.fs-ok {
  background: #e6f4ea;
  color: #137333;
}

.fs-no {
  background: #f1f3f4;
  color: #80868b;
}

.fs-wait {
  background: #fef7e0;
  color: #b06000;
}

.fs-bad {
  background: #fce8e6;
  color: #c5221f;
}

// LP 展示+LP点击是一个整体; 仅安全页加描框, 节点名字与亮灭逻辑保持原样
.lp-stage-group {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 3px;

  &.is-cloak {
    margin: -7px -4px -4px;
    padding: 7px 4px 4px;
    border: 1px solid #b06000;
    border-radius: 8px;
  }
}

.cloak-label {
  position: absolute;
  z-index: 2; // 标签向上溢出单元格, 提层级避免被相邻内容压住(老用户外框 z:1, 内层 cloak 标签要压过它)
  top: -8px;
  left: 50%;
  transform: translateX(-50%);
  padding: 0 4px;
  background: #fff;
  color: #b06000;
  font-size: 11px;
  line-height: 12px;
  letter-spacing: 0.2px;
  white-space: nowrap;

  // 标签可点击筛选(2026-12-03): 漏斗节点的 .funnel-clickable 只给了 cursor, 这里补 hover 反馈
  &.funnel-clickable:hover {
    text-decoration: underline;
  }
}

/* 老用户描框(2026-12-03 改版, 用户要求与 cloak 同款; 原独立 pill 已去掉):
   命中老用户重定向时框住**整条漏斗链**(它影响的是起点决策), 蓝色区别于 cloak 的橙色;
   顶部标签"老用户"可点击 → funnel_step=returning 筛选。与 cloak 描框可叠加: 外蓝框 + 内橙框。 */
.returning-group {
  position: relative;
  display: inline-flex;
  align-items: center;

  &.is-returning {
    margin: -7px -4px -4px;
    padding: 7px 4px 4px;
    border: 1px solid #1a73e8;
    border-radius: 8px;
  }
}
.returning-label {
  color: #1a73e8;
  // 老用户标签靠左(用户要求): 两个描框叠加时 cloak 标签在外框正中, 老用户若也居中会重叠; 左对齐到框的左上角
  left: 6px;
  transform: none;
}

/* 语言列空值: 非浏览器客户端(无 Accept-Language)用淡色短横, 和普通 '-' 一致但带提示 */
.lang-empty {
  color: #bdc1c6;
}

/* 当前页内重复的 media_click_id(2026-12-04): 按重复组染不同淡底色(24 色循环), 一眼区分几组重复; 全页唯一则无背景 */
.mcid-cell {
  /* 必须 block + 自身省略: inline-block 会被长 id 撑开不触发 .cell 的 text-overflow(12-04 修, 超宽 id 不显省略号) */
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 4px;
}
.mcid-dup {
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);
}
.mcid-g0 { background: #fef7e0; } /* 黄 */
.mcid-g1 { background: #e6f4ea; } /* 绿 */
.mcid-g2 { background: #e8f0fe; } /* 蓝 */
.mcid-g3 { background: #fce8e6; } /* 红 */
.mcid-g4 { background: #f3e8fd; } /* 紫 */
.mcid-g5 { background: #e0f7fa; } /* 青 */
.mcid-g6 { background: #ffebee; box-shadow: inset 0 0 0 1px #f2b8bb; } /* 粉 */
.mcid-g7 { background: #efebe9; box-shadow: inset 0 0 0 1px #cfc7c1; } /* 棕灰 */
/* 12-04 扩到 24 色: 100 条/页典型 13 个重复组, 8 色会循环撞色 */
.mcid-g8 { background: #fff3e0; } /* 橙 */
.mcid-g9 { background: #e8eaf6; } /* 靛 */
.mcid-g10 { background: #f9fbe7; } /* 青柠 */
.mcid-g11 { background: #fbe9ec; } /* 玫红 */
.mcid-g12 { background: #e0f2f1; } /* 薄荷 */
.mcid-g13 { background: #fdf3e7; } /* 杏 */
.mcid-g14 { background: #e1f5fe; } /* 天蓝 */
.mcid-g15 { background: #fbe9e7; box-shadow: inset 0 0 0 1px #ffab91; } /* 珊瑚 */
.mcid-g16 { background: #ede7f6; } /* 薰衣草 */
.mcid-g17 { background: #f5f0e1; } /* 卡其 */
.mcid-g18 { background: #e0f2f1; box-shadow: inset 0 0 0 1px #80cbc4; } /* 水鸭 */
.mcid-g19 { background: #fff8e1; box-shadow: inset 0 0 0 1px #ffe082; } /* 桃 */
.mcid-g20 { background: #eceff1; box-shadow: inset 0 0 0 1px #b0bec5; } /* 石板 */
.mcid-g21 { background: #f1f8e9; box-shadow: inset 0 0 0 1px #aed581; } /* 橄榄 */
.mcid-g22 { background: #fce4ec; box-shadow: inset 0 0 0 1px #f48fb1; } /* 酒红 */
.mcid-g23 { background: #efebe9; box-shadow: inset 0 0 0 1px #a1887f; } /* 茶 */

/* 列宽拖动中(2026-12-04): 禁文本选择 + 关过渡, 拖动只改 DOM 宽不触发重排, 见 onHeaderMouseDown */
.google-table.is-col-resizing {
  user-select: none;
  cursor: col-resize;

  th,
  td {
    transition: none !important;
  }
}


// cloak 标签(top:-8px)向上超出 .cell, Element 的 .cell 自带 overflow:hidden 会把标签裁掉 → 漏斗列单独放开裁剪
:deep(.google-table td.col-funnel .cell) {
  overflow: visible;
}

.funnel-tip {
  position: fixed;
  z-index: 9999;
  max-width: 320px;
  padding: 6px 10px;
  background: #2c2c2c;
  color: #fff;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-line;
  pointer-events: none;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.funnel-clickable {
  cursor: pointer;
  transition: opacity 0.15s, box-shadow 0.15s;

  &:hover {
    opacity: 0.85;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
  }
}

/* 漏斗步骤筛选指示条：筛选中显示在筛选栏按钮区左侧（显眼位置），点 × 取消恢复全量 */
.funnel-filter-tag {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  height: 32px;
  background: #e8f0fe;
  color: #1a73e8;
  border-radius: 4px;
  font-size: 13px;
  border: 1px solid #c6dafc;

  b {
    font-weight: 500;
  }

}

/* 表头内小标签(2026-11-20 用户拍板: 不占满列宽, 小胶囊+右侧叉号):
   形态 = 「LP展示 ×」, 点 × 取消过滤; hover 叉号变红 */
.funnel-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 4px 0 10px;
  background: #e8f0fe;
  color: #1a73e8;
  border: 1px solid #c6dafc;
  border-radius: 11px;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  cursor: default;

  .chip-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    font-size: 13px;
    line-height: 1;
    color: #5f6368;
    cursor: pointer;
    transition: background-color 0.15s, color 0.15s;

    &:hover {
      background: #c5221f;
      color: #fff;
    }
  }
}

.funnel-filter-clear {
  cursor: pointer;
  color: #5f6368;
  padding: 0 2px;
  font-size: 15px;
  line-height: 1;

  &:hover {
    color: #c5221f;
  }
}

.pagination-wrapper {
  padding: 12px 16px;
  border-top: 1px solid #e8eaed;
  display: flex;
  justify-content: flex-end;
}

:deep(.google-pagination) {
  .el-pagination__total {
    color: #5f6368;
    font-size: 13px;
  }

  .el-pager li {
    border-radius: 4px;
    margin: 0 2px;
    color: #5f6368;
    font-weight: 500;
    min-width: 32px;
    height: 32px;
    line-height: 30px;

    &:hover {
      background-color: #f1f3f4;
    }

    &.is-active {
      background-color: #1a73e8;
      color: #fff;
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

/* 预览图单元格：缩略图居中；"新窗口打开落地页"图标(原 preview_url 列入口并入此处)绝对定位在 td 右上角。
   不占文档流、不额外占高, 有/无缩略图的行等高；列宽 120 内容区 92, 缩略图 66 居中后右侧留 ~13px 内边距
   +13px 空白, 图标贴着 .cell 右上角(落在留白/内边距里), 不压缩略图。缩略图点击仍走 el-image 大图预览。
   定位容器用 .cell 而非 td: .cell 自带 overflow:hidden, 锚到 td 会被它裁掉 */
:deep(td.col-shot .cell) {
  position: relative;
}

.click-shot {
  width: 66px;
  height: 44px;
  border-radius: 4px;
  border: 1px solid #e8eaed;
  display: block;
  margin: 0 auto;
  overflow: hidden;
  cursor: zoom-in;
}

.click-shot :deep(.el-image__inner) {
  width: 100%;
  height: 100%;
  display: block;
}

.shot-open-btn {
  position: absolute;
  top: 3px;
  right: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 3px;
  background: transparent;
  cursor: pointer;

  svg {
    width: 12px;
    height: 12px;
    fill: #5f6368;
  }

  &:hover {
    background: #e8f0fe;

    svg {
      fill: #1a73e8;
    }
  }
}

.shot-empty {
  color: #9aa0a6;
}
</style>

<style lang="less">
/* el-table 溢出 tooltip（已传送到 body，scoped 选不中）：限制最大宽度，避免 lander_url 等长文本超出屏幕 */
.clicks-overflow-tooltip {
  max-width: 400px;
  word-break: break-all;
}

/* 列配置面板（el-popover teleported 到 body，scoped 选不中，写在全局） */
.clicks-col-popover.el-popper {
  padding: 0 !important;
}

/* code 列"最近创建"快捷面板（el-autocomplete popper 传送到 body，写在全局）：
   code 左 + 创建时间右 同一行; 弹层按内容撑宽, 页面水平滚动由 body overflow-x:hidden + 滚动收起兜底 */
.clicks-code-popper {
  .recent-code-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 0 4px;
    white-space: nowrap;
  }

  .recent-code-value {
    font-family: ui-monospace, "JetBrains Mono", "SF Mono", Consolas, Menlo, monospace;
    font-size: 12px;
    color: #202124;
  }

  .recent-code-time {
    font-size: 11px;
    color: #9aa0a6;
  }

  /* entity 名称建议(Tracker/Offer/Lander_name 列, 2026-12-02): 名称用正文字体不用等宽, 超长截断+悬浮全名 */
  .entity-name {
    font-family: inherit;
    max-width: 360px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
