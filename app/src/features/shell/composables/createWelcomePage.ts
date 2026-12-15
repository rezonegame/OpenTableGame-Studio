import { computed } from 'vue'
import { useAppStateStore } from '../../app-state/store/appStateStore'
import { recentProjectKey } from './useRecentProjectSnapshots'
import { useProjectStore } from '../../workspace/store/projectStore'
import { useAppSettingsStore } from '../../settings/store/appSettingsStore'
import WelcomePageContent from '../components/WelcomePageContent.vue'
import type { SpacePage } from '../spacePage'
import { useAppProjectActions } from '../services/appProjectActions'
import { useShellNavigation } from './useShellNavigation'
import { useWelcomePageState } from './useWelcomePageState'
import { useTutorialStore } from '../../tutorials/tutorialStore'

export function createWelcomePage(): SpacePage {
  const settings = useAppSettingsStore()
  const tutorial = useTutorialStore()
  const app = useAppProjectActions()
  const { projectPath } = useProjectStore()
  const { isWelcome } = useShellNavigation()
  const feature = useWelcomePageState({
    projectPath, isWelcomeMode: isWelcome,
    showCovers: computed(() => settings.settings.value.workspace.showWelcomeBackground),
    openRecentProject: app.openRecentProject, relocateRecentProject: app.relocateRecentProject,
  })
  const recent = computed(() => useAppStateStore().state.value.projects.recent.find(path =>
    feature.recentProjectAvailability.value.get(recentProjectKey(path)) === true))
  return {
    key: 'welcome',
    navigation: { key: 'welcome', icon: 'mdiCardsOutline', labelKey: 'app.shell.space.welcome' },
    content: WelcomePageContent,
    contentProps: computed(() => ({
      recentPath: recent.value,
      onContinueProject: () => { if (recent.value) void app.openRecentProject(recent.value) },
      onTour: () => tutorial.start('overview'),
      covers: feature.welcomeCoverWallCovers.value,
      highlightKeys: feature.selectedRecentProjectKeys.value,
      backgroundVisible: settings.settings.value.workspace.showWelcomeBackground,
      onNewProject: app.newProject, onOpenProject: app.openProject,
      'onUpdate:backgroundVisible': (value: boolean) => settings.updateSetting('workspace.showWelcomeBackground', value),
    })),
    sidebar: computed(() => feature.section.value.map(group => ({ ...group, onAction: async key => {
      if (key === 'new-project') await app.newProject()
      else if (key === 'open-project') await app.openProject()
    } }))),
    header: computed(() => null),
  }
}
