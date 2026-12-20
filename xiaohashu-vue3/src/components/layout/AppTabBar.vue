<template>
  <!-- 移动端底部导航：≤1023px 显示，替代被隐藏的左侧侧边栏 -->
  <nav class="tabbar" aria-label="移动端站点导航">
    <!-- 首页 -->
    <router-link to="/discover" class="tab-item" active-class="tab-item--active">
      <span class="tab-item__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M4 10.6 12 4l8 6.6V19a1.4 1.4 0 0 1-1.4 1.4h-3.2v-5.6H10.6v5.6H5.4A1.4 1.4 0 0 1 4 19v-8.4Z"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <span class="tab-item__label">首页</span>
    </router-link>

    <!-- AI 助手：未登录时先唤起登录框 -->
    <button
      type="button"
      class="tab-item"
      :class="{ 'tab-item--active': isAiPage }"
      @click="handleAiEntry"
    >
      <span class="tab-item__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M20.5 11.4c0 3.9-3.8 7.1-8.5 7.1-.9 0-1.8-.1-2.6-.3l-4.4 2 1.2-3.6c-1.3-1.3-2.2-3.1-2.2-5.2C4 7.5 7.8 4.3 12.5 4.3s8 3.2 8 7.1Z"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M12.5 8.2l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3.9-1.9Z"
            fill="currentColor"
          />
        </svg>
      </span>
      <span class="tab-item__label">多多</span>
    </button>

    <!-- 发布：未登录时先唤起登录框 -->
    <button type="button" class="tab-item" @click="handlePublish">
      <span class="tab-item__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <rect
            x="3.6"
            y="3.6"
            width="16.8"
            height="16.8"
            rx="5"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path d="M12 8.4v7.2M8.4 12h7.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
      </span>
      <span class="tab-item__label">发布</span>
    </button>

    <!-- 通知：角标沿用全局 .notification-badge 样式 -->
    <router-link
      to="/notifications"
      class="tab-item"
      active-class="tab-item--active"
      :aria-label="unread ? `通知，${unread}条未读` : '通知'"
    >
      <span class="tab-item__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M18 8A6 6 0 1 0 6 8c0 7-3 9-3 9h18s-3-2-3-9Z"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        </svg>
      </span>
      <span class="tab-item__label">通知</span>
      <span v-if="unread > 0" class="notification-badge st-num" aria-hidden="true">{{ unread > 99 ? '99+' : unread }}</span>
    </router-link>

    <!-- 我：已登录跳个人主页，未登录唤起登录框 -->
    <router-link
      v-if="isLoggedIn"
      :to="ownProfilePath(profile)"
      class="tab-item"
      active-class="tab-item--active"
      aria-label="我的主页"
    >
      <img
        v-if="!avatarFailed"
        class="tab-item__avatar"
        :src="avatarUrl"
        alt=""
        @error="avatarFailed = true"
      />
      <span v-else class="tab-item__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle cx="12" cy="7" r="4" stroke="currentColor" stroke-width="1.7" />
        </svg>
      </span>
      <span class="tab-item__label">我</span>
    </router-link>
    <button
      v-else
      type="button"
      class="tab-item"
      aria-label="登录后查看我的主页"
      @click="handleShowLogin"
    >
      <span class="tab-item__icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path
            d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle cx="12" cy="7" r="4" stroke="currentColor" stroke-width="1.7" />
        </svg>
      </span>
      <span class="tab-item__label">我</span>
    </button>
  </nav>
</template>

<script setup>
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useNotificationStore } from '@/stores/notification'
import { ownProfilePath } from '@/utils/profileSession'
import defaultAvatar from '@/assets/avatar.png'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()
const notificationStore = useNotificationStore()

// 登录 / 发布弹窗由 App.vue 全局 provide
const showLoginModal = inject('showLoginModal')
const showPublishModal = inject('showPublishModal', null)

const isLoggedIn = computed(() => !!userStore.token)
const isAiPage = computed(() => route.path.startsWith('/ai'))
const profile = computed(() => userStore.profile || {})

// 「我」入口优先展示头像；头像加载失败时回退到人像线框图标，避免底部出现空白按钮
const avatarFailed = ref(false)
const avatarUrl = computed(() => profile.value.avatar || defaultAvatar)

// 切换账号或更新头像后，重置失败状态，让新地址重新尝试加载
watch(
  () => profile.value.avatar,
  () => {
    avatarFailed.value = false
  }
)

// 未读通知总数，用于通知入口角标
const unread = computed(() => notificationStore.summary.totalUnread)

// 未登录统一走全局登录框
const handleShowLogin = () => {
  if (showLoginModal) showLoginModal.value = true
}

// AI 助手需要登录态
const handleAiEntry = () => {
  if (!isLoggedIn.value) {
    handleShowLogin()
    return
  }
  router.push('/ai')
}

// 发布入口与侧边栏保持一致：先校验登录，再打开发布弹窗
const handlePublish = () => {
  if (!isLoggedIn.value) {
    handleShowLogin()
    return
  }
  if (showPublishModal) {
    showPublishModal.value = true
  }
}
</script>

<style scoped>
/* 桌面端不渲染底部导航，由侧边栏承担 */
.tabbar {
  display: none;
}

.tab-item {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-ink-soft);
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  transition:
    background-color var(--motion-fast) var(--ease-standard),
    color var(--motion-fast) var(--ease-standard);
}

.tab-item:active {
  color: var(--color-ink);
}

.tab-item--active {
  color: var(--color-ink);
  font-weight: 500;
}

.tab-item__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
}

.tab-item__icon svg {
  width: 22px;
  height: 22px;
}

.tab-item__avatar {
  width: 22px;
  height: 22px;
  border-radius: var(--radius-pill);
  object-fit: cover;
}

/* 角标压在图标右上角，避免与文字重叠 */
.tab-item .notification-badge {
  position: absolute;
  top: 6px;
  left: 50%;
  margin-left: 6px;
  min-width: 16px;
  min-height: 16px;
  padding: 0 4px;
  font-size: 10px;
  line-height: 16px;
}

@media (max-width: 1023px) {
  .tabbar {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 55;
    display: flex;
    align-items: stretch;
    /* 高度 = 导航本体 + iPhone 底部安全区，避免被手势条遮挡 */
    height: calc(var(--tabbar-h) + env(safe-area-inset-bottom));
    padding-bottom: env(safe-area-inset-bottom);
    background: rgb(255 255 255 / 0.96);
    backdrop-filter: saturate(180%) blur(12px);
    -webkit-backdrop-filter: saturate(180%) blur(12px);
    border-top: 1px solid var(--color-line);
  }

  /* 每项留出内缩间距，选中时才有完整的圆角色块 */
  .tab-item {
    margin: 4px 6px;
    border-radius: var(--radius-control);
  }

  /* 当前所在页面对应的入口加浅灰底色，和侧边栏的选中态保持一致 */
  .tab-item--active {
    background: var(--color-canvas-sunken);
  }
}
</style>
