import test from 'node:test'
import assert from 'node:assert/strict'
import { reactive, computed } from 'vue'
import { normalizeComment, updateCommentLike, createCommentPageState, mergeCommentPage } from '../src/utils/commentContext.js'

const deferred = () => {
  let resolve, reject
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail })
  return { promise, resolve, reject }
}

test('server like state survives loading, including legacy fields and empty totals', () => {
  assert.equal(normalizeComment({ commentId: 1, isLiked: true }).liked, true)
  assert.equal(normalizeComment({ commentId: 1, liked: true }).liked, true)
  assert.equal(normalizeComment({ commentId: 1, isLiked: false, liked: true }).liked, false)
  for (const likeTotal of [undefined, null, '', -1]) {
    assert.equal(normalizeComment({ commentId: 1, likeTotal }).likeTotal, 0)
  }
  assert.equal(normalizeComment({ commentId: 1, likeTotal: '12' }).likeTotal, 12)
})

test('a loaded liked comment cancels, relikes and cancels with reactive feedback', async () => {
  const comment = reactive(normalizeComment({ commentId: 1, isLiked: true, likeTotal: '3' }))
  const buttonLiked = computed(() => comment.liked)
  const requests = []
  for (const liked of [false, true, false]) {
    const flight = deferred()
    const operation = updateCommentLike(comment, liked, id => {
      requests.push({ id, liked })
      return flight.promise
    })
    assert.equal(buttonLiked.value, liked)
    assert.equal(comment.likeTotal, liked ? 3 : 2)
    assert.equal(comment.likeLoading, true)
    flight.resolve({ success: true })
    await operation
    assert.equal(comment.likeLoading, false)
  }
  assert.deepEqual(requests, [{ id: '1', liked: false }, { id: '1', liked: true }, { id: '1', liked: false }])
})

test('rapid repeated clicks send only one request for the same comment', async () => {
  const comment = reactive(normalizeComment({ commentId: 1 }))
  const flight = deferred()
  let calls = 0
  const request = () => { calls += 1; return flight.promise }
  const operation = updateCommentLike(comment, true, request)
  await updateCommentLike(comment, true, request)
  await updateCommentLike(comment, false, request)
  assert.equal(calls, 1)
  assert.equal(comment.likeTotal, 1)
  flight.resolve({ success: true })
  await operation
})

test('business failures restore both button and count, and permit retry', async () => {
  for (const initiallyLiked of [true, false]) {
    const comment = normalizeComment({ commentId: 1, isLiked: initiallyLiked, likeTotal: 2 })
    await assert.rejects(updateCommentLike(comment, !initiallyLiked, async () => ({ success: false, message: '操作失败，请重试' })), /操作失败，请重试/)
    assert.equal(comment.liked, initiallyLiked)
    assert.equal(comment.likeTotal, 2)
    assert.equal(comment.likeLoading, false)
    await updateCommentLike(comment, !initiallyLiked, async () => ({ success: true }))
    assert.equal(comment.liked, !initiallyLiked)
  }
})

test('network failures restore state and show a Chinese retry message', async () => {
  const comment = normalizeComment({ commentId: 1, isLiked: true, likeTotal: 1 })
  await assert.rejects(updateCommentLike(comment, false, async () => { throw new Error('Network Error') }), /取消点赞失败，请重试/)
  assert.equal(comment.liked, true)
  assert.equal(comment.likeTotal, 1)
  assert.equal(comment.likeLoading, false)
})

test('canceling never creates a negative total when the asynchronous counter is still zero', async () => {
  const comment = normalizeComment({ commentId: 1, isLiked: true, likeTotal: 0 })
  await updateCommentLike(comment, false, async () => ({ success: true }))
  assert.equal(comment.liked, false)
  assert.equal(comment.likeTotal, 0)
})

test('a delayed page response preserves the pending like and its original reactive object', async () => {
  const paging = reactive(createCommentPageState())
  const page = (isLiked, likeTotal) => ({ success: true, pageNo: 1, totalPage: 1, totalCount: 1, data: [{ commentId: 1, isLiked, likeTotal }] })
  mergeCommentPage(paging, page(false, 2))
  const comment = paging.pages[1][0]
  const flight = deferred()
  const operation = updateCommentLike(comment, true, () => flight.promise)
  mergeCommentPage(paging, page(false, 2))
  assert.equal(paging.pages[1][0], comment)
  assert.equal(comment.liked, true)
  assert.equal(comment.likeTotal, 3)
  flight.reject(new Error('Network Error'))
  await assert.rejects(operation)
  assert.equal(comment.liked, false)
  assert.equal(comment.likeTotal, 2)
})

test('a stale failure leaves the new session comment untouched', async () => {
  const oldComment = normalizeComment({ commentId: 1, isLiked: false, likeTotal: 0 })
  const newComment = normalizeComment({ commentId: 1, isLiked: true, likeTotal: 8 })
  const flight = deferred()
  let current = true
  const operation = updateCommentLike(oldComment, true, () => flight.promise, () => current)
  current = false
  flight.reject(new Error('Session changed'))
  await assert.rejects(operation)
  assert.equal(newComment.liked, true)
  assert.equal(newComment.likeTotal, 8)
  assert.equal(oldComment.likeLoading, false)
})
