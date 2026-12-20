<template>
  <div class="app-shell">
    <AppHeader />

    <div class="app-body">
      <AppSidebar />

      <main class="app-main">
        <div class="app-container" :class="{ 'app-container--flush-bottom': isAiPage }">
          <!-- 页面切换：out-in 避免两个页面同时存在；不带 key，打开笔记详情浮层
              时底层页面仍是同一个组件实例，不会被重新挂载 -->
          <router-view v-slot="{ Component }">
            <Transition name="page-swap" mode="out-in">
              <keep-alive :include="['AiAssistant']">
                <component :is="Component" />
              </keep-alive>
            </Transition>
          </router-view>
        </div>
      </main>
    </div>

    <!-- 移动端底部导航：桌面端由 CSS 隐藏 -->
    <AppTabBar />
  </div>
</template>

<script setup>
import AppHeader from '@/components/layout/AppHeader.vue'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppTabBar from '@/components/layout/AppTabBar.vue'
import { useRoute } from 'vue-router'
import { computed } from 'vue'

const route = useRoute()
const isAiPage = computed(() => route.path.startsWith('/ai'))
</script>

<style scoped>
.app-shell {
  min-height: 100vh;
  padding-top: var(--header-h);
  background: var(--color-canvas);
}

.app-main {
  padding-left: var(--sidebar-w);
  min-width: 0;
}

.app-container {
  max-width: var(--container-max);
  margin: 0 auto;
  padding: 20px 24px 72px;
}

.app-container--flush-bottom {
  padding-bottom: 0;
}

@media (min-width: 1536px) {
  .app-container {
    padding-left: 32px;
    padding-right: 32px;
  }
}

@media (max-width: 1023px) {
  .app-main {
    padding-left: 0;
  }

  .app-container {
    /* 底部留白 = 底部导航高度 + 安全区，避免内容最后一行被导航遮住 */
    padding: 16px 20px calc(var(--tabbar-h) + 20px + env(safe-area-inset-bottom));
  }

  .app-container--flush-bottom {
    padding-bottom: 0;
  }
}

@media (max-width: 767px) {
  .app-container {
    padding: 12px 16px calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom));
  }

  .app-container--flush-bottom {
    padding-bottom: 0;
  }
}
</style>
