// 整理相关评论及回复的展示数据
export function mapRelatedComments(context) {
  if (!context?.target) {
    return []
  }
  const root = context.root || context.target
  const normalize = item => ({
    ...item,
    commentId: String(item.commentId),
    replyUserName: item.replyUserName || '',
    likeTotal: Number(item.likeTotal || 0),
    childCommentTotal: 0,
    hasMoreChildComments: false
  })
  const children = [context.repliedTo, context.target].filter(Boolean)
    .filter((item, index, items) => String(item.commentId) !== String(root.commentId) && items.findIndex(other => String(other.commentId) === String(item.commentId)) === index)
    .map(item => ({
      ...normalize(item),
      replyUserName: item.replyUserId && String(item.replyUserId) === String(root.userId) ? root.nickname : item === context.target ? context.repliedTo?.nickname || '' : ''
    }))
  return [{
    ...normalize(root),
    childComments: children,
    childCommentTotal: children.length
  }]
}

// 获取幂等 Token 前保存评论内容和所属会话，避免等待期间输入发生变化
export function captureCommentSubmission({ noteId, content, imageUrl, reply, profile, session, generation, mode }) {
  return {
    noteId: String(noteId),
    content,
    imageUrl,
    reply: reply ? { ...reply } : null,
    profile: { ...profile },
    session,
    generation,
    mode
  }
}

// 初始化评论分页状态
export const createCommentPageState = () => ({
  pages: {},
  totalPages: 0,
  totalCount: 0
})

// 统一评论 ID 和点赞状态
export function normalizeComment(comment) {
  const normalized = {
    ...comment,
    commentId: String(comment.commentId),
    liked: !!(comment.isLiked ?? comment.liked),
    likeTotal: Math.max(0, Number(comment.likeTotal) || 0)
  }
  for (const key of ['noteId', 'userId', 'parentId', 'replyCommentId', 'replyUserId']) {
    if (comment[key] !== null && comment[key] !== undefined) {
      normalized[key] = String(comment[key])
    }
  }
  return normalized
}

// 点赞立即反馈，请求失败时恢复原状态；同一评论请求期间禁止重复提交
export async function updateCommentLike(comment, liked, request, isCurrent = () => true) {
  if (comment.likeLoading || comment.liked === liked) return
  const previousLiked = !!comment.liked
  const previousTotal = Math.max(0, Number(comment.likeTotal) || 0)
  comment.likeLoading = true
  comment.liked = liked
  comment.likeTotal = Math.max(0, previousTotal + (liked ? 1 : -1))
  let errorMessage = liked ? '点赞失败，请重试' : '取消点赞失败，请重试'
  try {
    const response = await request(comment.commentId)
    if (!response.success) {
      errorMessage = response.message || errorMessage
      throw new Error(errorMessage)
    }
  } catch (error) {
    if (isCurrent()) {
      comment.liked = previousLiked
      comment.likeTotal = previousTotal
    }
    throw new Error(errorMessage)
  } finally {
    comment.likeLoading = false
  }
}

// 合并评论分页数据，保留已加载评论的对象
export function mergeCommentPage(paging, response, mapItem = normalizeComment) {
  if (!response.success) {
    throw new Error(response.message || '评论加载失败，请重试')
  }
  const pageNo = Number(response.pageNo)
  if (!Number.isInteger(pageNo) || pageNo < 1) {
    throw new Error('评论加载失败，请重试')
  }
  const existing = new Map(Object.values(paging.pages).flat().map(item => [String(item.commentId), item]))
  paging.pages[pageNo] = (response.data || []).map(item => {
    const previous = existing.get(String(item.commentId))
    const next = mapItem(item, previous)
    if (previous?.likeLoading) {
      next.liked = previous.liked
      next.likeTotal = previous.likeTotal
    }
    return previous ? Object.assign(previous, next) : next
  })
  paging.totalPages = Math.max(0, Number(response.totalPage) || 0)
  paging.totalCount = Math.max(0, Number(response.totalCount) || 0)
}

// 按页码整理评论列表，过滤重复项和已删除评论
export function flattenCommentPages(paging, deletedIds = new Set()) {
  const seen = new Set()
  return Object.keys(paging.pages).map(Number).sort((a, b) => a - b).flatMap(pageNo => paging.pages[pageNo]).filter(item => {
    const id = String(item.commentId)
    if (seen.has(id) || deletedIds.has(id)) {
      return false
    }
    seen.add(id)
    return true
  })
}

// 查找第一个未加载的评论页码
export function nextMissingCommentPage(paging) {
  for (let pageNo = 1; pageNo <= paging.totalPages; pageNo += 1) {
    if (!Object.hasOwn(paging.pages, pageNo)) {
      return pageNo
    }
  }
  return null
}

// 跳转到目标评论时保留中间未加载的分页，供用户继续加载
export function commentPageSections(paging, items) {
  const visible = new Map(items.map(item => [String(item.commentId), item]))
  const seen = new Set()
  let previousPage = 0
  return Object.keys(paging?.pages || { 0: items }).map(Number).sort((a, b) => a - b).map(pageNo => {
    const firstMissingPage = pageNo > previousPage + 1 ? previousPage + 1 : null
    previousPage = Math.max(previousPage, pageNo)
    const comments = (paging?.pages[pageNo] || items).filter(item => {
      const id = String(item.commentId)
      if (!visible.has(id) || seen.has(id)) {
        return false
      }
      seen.add(id)
      return true
    }).map(item => visible.get(String(item.commentId)))
    return { pageNo, firstMissingPage, comments }
  })
}

// 定位返回的页码仅作参考，评论删除或排序变化后需要重新查找
export function createCommentTargetNavigator({ api, sessionOwner, getRoots, getRootPaging, loadRootPage, loadChildPage, onState, onFound }) {
  let generation = 0
  let controller = null
  const cancel = () => {
    generation += 1
    controller?.abort()
    controller = null
  }
  const locate = async (noteId, commentId, ownsView = () => true) => {
    cancel()
    if (!commentId) {
      onState({
        loading: false,
        error: '',
        unavailableReason: ''
      })
      return
    }
    const version = generation
    const session = sessionOwner.captureSession()
    const ownController = new AbortController()
    controller = ownController
    const current = () => version === generation && sessionOwner.isCurrentSession(session) && ownsView()
    const request = {
      options: {
        signal: ownController.signal,
        session
      },
      isCurrent: current
    }
    const targetId = String(commentId)
    let contextKnown = false
    onState({
      loading: true,
      error: '',
      unavailableReason: ''
    })
    try {
      const response = await api.getCommentContext(String(noteId), targetId, request.options)
      if (!current()) {
        return
      }
      if (!response.success) {
        throw new Error()
      }
      const context = response.data
      if (!context?.target || context.unavailableReason) {
        onState({
          loading: false,
          error: '',
          unavailableReason: context?.unavailableReason || 'COMMENT_UNAVAILABLE'
        })
        return
      }
      contextKnown = true
      const rootId = String(context.rootCommentId ?? context.root?.commentId ?? context.target.commentId)
      const findRoot = () => getRoots().find(root => String(root.commentId) === rootId)
      const rootHint = Number(context.rootPageNo)
      if (!findRoot() && Number.isInteger(rootHint) && rootHint > 0) {
        await loadRootPage(rootHint, request)
        if (!current()) {
          return
        }
      }
      while (!findRoot()) {
        const missingPage = nextMissingCommentPage(getRootPaging())
        if (missingPage === null) {
          break
        }
        await loadRootPage(missingPage, request)
        if (!current()) {
          return
        }
      }
      const root = findRoot()
      if (!root) {
        throw new Error()
      }
      const findTarget = () => targetId === rootId ? root : root.childComments?.find(child => String(child.commentId) === targetId)
      const childHint = Number(context.childPageNo)
      if (!findTarget() && Number.isInteger(childHint) && childHint > 0) {
        await loadChildPage(root, childHint, request)
        if (!current()) {
          return
        }
      }
      while (!findTarget()) {
        const missingPage = nextMissingCommentPage(root.childPaging || createCommentPageState())
        if (missingPage === null) {
          break
        }
        await loadChildPage(root, missingPage, request)
        if (!current()) {
          return
        }
      }
      if (!findTarget()) {
        throw new Error()
      }
      await onFound(targetId, current)
      if (current()) {
        onState({
          loading: false,
          error: '',
          unavailableReason: ''
        })
      }
    } catch {
      if (!current()) {
        return
      }
      // 定位后目标评论可能已被删除，再次查询确认当前状态
      if (contextKnown) {
        try {
          const latest = await api.getCommentContext(String(noteId), targetId, request.options)
          if (!current()) {
            return
          }
          if (latest.success && (!latest.data?.target || latest.data.unavailableReason)) {
            onState({
              loading: false,
              error: '',
              unavailableReason: latest.data?.unavailableReason || 'COMMENT_UNAVAILABLE'
            })
            return
          }
        } catch {
          if (!current()) {
            return
          }
        }
      }
      onState({
        loading: false,
        error: '相关评论暂时无法定位，请重试',
        unavailableReason: ''
      })
    } finally {
      if (controller === ownController) {
        controller = null
      }
    }
  }
  return { locate, cancel }
}

// 将目标评论滚动到可视区域中间
export function scrollCommentIntoContainer(container, target, behavior = 'auto') {
  const targetRect = target.getBoundingClientRect()
  // 一级评论包含回复列表，滚动定位时只计算评论自身的内容高度
  const actions = target.querySelector(':scope > .comment-item__body > .comment-item__actions')
  const targetHeight = actions ? actions.getBoundingClientRect().bottom - targetRect.top : targetRect.height
  const visibleHeight = container.clientHeight
  const offset = (visibleHeight - Math.min(targetHeight, visibleHeight)) / 2
  const top = container.scrollTop + targetRect.top - container.getBoundingClientRect().top - container.clientTop - offset
  const maxTop = Math.max(0, container.scrollHeight - visibleHeight)
  container.scrollTo({ top: Math.max(0, Math.min(top, maxTop)), behavior })
}

// 图片加载期间保持目标评论位置，用户主动滚动时停止定位
export function createCommentScrollAnchor({ ResizeObserverClass = globalThis.ResizeObserver, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let cleanup = () => {}
  const stop = () => cleanup()
  const start = (container, target, { isCurrent = () => true, reducedMotion = false } = {}) => {
    stop()
    if (!container || !target || !isCurrent()) {
      return false
    }
    let observer
    let timer
    let stopped = false
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown']
    const adjust = () => {
      if (!isCurrent()) {
        finish()
        return
      }
      if (!stopped) {
        scrollCommentIntoContainer(container, target)
      }
    }
    const finish = () => {
      if (stopped) {
        return
      }
      stopped = true
      observer?.disconnect()
      clearTimer(timer)
      events.forEach(event => container.removeEventListener(event, finish, true))
      container.removeEventListener('load', adjust, true)
      cleanup = () => {}
    }
    cleanup = finish
    events.forEach(event => container.addEventListener(event, finish, {
      capture: true,
      passive: true
    }))
    container.addEventListener('load', adjust, true)
    if (ResizeObserverClass) {
      observer = new ResizeObserverClass(adjust)
      observer.observe(container)
      observer.observe(target)
      for (const child of container.children) {
        observer.observe(child)
      }
    }
    timer = setTimer(() => {
      // 评论缩略图已预留高度，其他图片未加载完成时延长定位等待时间
      if ([...container.querySelectorAll('img')].some(image => !image.complete)) {
        timer = setTimer(finish, 11000)
      } else {
        finish()
      }
    }, 4000)
    scrollCommentIntoContainer(container, target, reducedMotion ? 'auto' : 'smooth')
    target.focus?.({ preventScroll: true })
    return true
  }
  return { start, stop }
}
