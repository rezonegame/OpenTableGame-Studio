<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import deck from '../../../assets/studio-deck.svg'
import OcButton from '../../../components/base/OcButton.vue'
import WelcomeCoverWall, { type WelcomeCoverWallCover } from './WelcomeCoverWall.vue'

defineOptions({ name: 'WelcomePageContent' })

const emit = defineEmits<{
  'new-project': []
  'continue-project': []
  tour: []
  'open-project': []
  'update:backgroundVisible': [value: boolean]
}>()

const props = withDefaults(defineProps<{
  /** 最近打开项目的封面；背景封面墙会与内置素材混合展示。 */
  covers?: readonly WelcomeCoverWallCover[]
  /** 侧栏"最近打开的项目"选中的项目 Key，用于突出对应封面。 */
  highlightKeys?: readonly string[]
  /** 欢迎页背景效果（桌游封面墙 + 引力背景）是否显示；由欢迎页从设置里读出。 */
  backgroundVisible?: boolean
  recentPath?: string
}>(), {
  covers: () => [],
  highlightKeys: () => [],
  backgroundVisible: true,
})

const { t, locale } = useI18n()
</script>

<template>
  <section class="page-empty-state" :aria-label="t('app.welcome.title')">
    <Transition name="welcome-cover-wall">
      <div v-if="props.backgroundVisible" class="page-empty-state__background">
        <WelcomeCoverWall v-if="props.covers.length" :covers="props.covers" :highlight-keys="props.highlightKeys" />
      </div>
    </Transition>
    <div class="page-empty-state__content">
      <img v-if="props.backgroundVisible" :src="deck" alt="" class="studio-print" draggable="false" />
      <h1>OpenCard</h1>
      <p>{{ locale.startsWith("zh") ? "设计卡牌，管理整副牌组，导出印刷稿。" : "Design cards, manage your deck and prepare it for print." }}</p>
      <div class="page-empty-state__actions">
        <OcButton data-oc-tutorial="welcome.new-project" icon="mdiPlus" variant="solid" size="lg" @click="emit('new-project')">
          {{ t('app.menu.newProject') }}
        </OcButton>
        <OcButton icon="mdiFolderOpenOutline" variant="outline" size="lg" @click="emit('open-project')">
          {{ t('sidebar.openProject') }}
        </OcButton>
      </div>
      <div class="welcome-links">
        <button v-if="props.recentPath" :title="props.recentPath" @click="emit('continue-project')">{{ locale.startsWith("zh") ? "继续编辑" : "Resume" }} · {{ props.recentPath.split("/").pop() }}</button>
        <button @click="emit('tour')">{{ locale.startsWith("zh") ? "界面导览" : "Take a tour" }} ↗</button>
      </div>
    </div>
    <!-- 左下角的小按钮：控制背景封面墙显隐；开关状态由浅色底表达，同时通过 aria-pressed 暴露给辅助技术。 -->
    <OcButton
      class="page-empty-state__wall-toggle"
      icon="mdiPanoramaVariantOutline"
      icon-only
      :variant="props.backgroundVisible ? 'soft' : 'ghost'"
      :aria-pressed="props.backgroundVisible"
      :aria-label="t('app.welcome.backgroundToggle')"
      :data-tooltip="t('app.welcome.backgroundToggle')"
      @click="emit('update:backgroundVisible', !props.backgroundVisible)"
    />
  </section>
</template>

<style scoped src="./welcome.css"></style>
