import { createPublicKey, verify } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Subscription } from '../shared/types'
import { createDpop, MercariClient, parseSearchResponse } from './mercari-client'

const subscription: Subscription = {
  id: 'watch-1',
  keyword: '相机',
  excludeKeyword: '',
  enabled: true,
  intervalMs: 1_000,
  initialDisplayCount: 2,
  createdAt: 1,
  status: 'checking',
  consecutiveErrors: 0
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Mercari client', () => {
  it('creates a valid ES256 DPoP proof', () => {
    const token = createDpop('POST', 'https://api.mercari.jp/v2/entities:search', 'test-request')
    const [encodedHeader, encodedPayload, signature] = token.split('.')
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString())
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString())
    const key = createPublicKey({ key: header.jwk, format: 'jwk' })

    expect(payload.htm).toBe('POST')
    expect(payload.jti).toBe('test-request')
    expect(verify('sha256', Buffer.from(`${encodedHeader}.${encodedPayload}`), {
      key,
      dsaEncoding: 'ieee-p1363'
    }, Buffer.from(signature, 'base64url'))).toBe(true)
  })

  it('drops malformed items and maps valid results', () => {
    const result = parseSearchResponse({ items: [
      { id: 'm123', name: '相机', price: '18000', thumbnails: ['https://example.com/a.jpg'], status: 'ITEM_STATUS_ON_SALE' },
      { id: 'broken', name: '无价格' }
    ] }, { id: 'watch-1', keyword: '相机' }, 1234)

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 'm123', price: 18000, detectedAt: 1234, subscriptionId: 'watch-1' })
  })

  it('maps Mercari Shops results to the shops product route', () => {
    const result = parseSearchResponse({ items: [
      {
        id: '2JLVrjYGogvEbks8Xvz8wM',
        name: 'ブルガリ ビーゼロワン',
        price: 217_840,
        thumbnails: ['https://assets.mercari-shops-static.com/example.webp'],
        itemType: 'ITEM_TYPE_BEYOND'
      },
      {
        id: 'm123',
        name: '普通商品',
        price: 1_000,
        itemType: 'ITEM_TYPE_MERCARI'
      }
    ] }, { id: 'watch-1', keyword: '相机' }, 1234)

    expect(result.map((item) => item.url)).toEqual([
      'https://jp.mercari.com/shops/product/2JLVrjYGogvEbks8Xvz8wM',
      'https://jp.mercari.com/item/m123'
    ])
  })

  it('uses an injected fetch implementation for search requests', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('global fetch must not be used') }))
    const injectedFetch = vi.fn(async () => new Response(JSON.stringify({
      items: [{ id: 'm-proxy', name: '代理商品', price: 2_400, thumbnails: [] }]
    }), { status: 200, headers: { 'content-type': 'application/json' } }))

    const result = await new MercariClient(injectedFetch).search(subscription)

    expect(injectedFetch).toHaveBeenCalledOnce()
    expect(injectedFetch).toHaveBeenCalledWith('https://api.mercari.jp/v2/entities:search', expect.objectContaining({
      method: 'POST',
      signal: expect.any(AbortSignal)
    }))
    expect(result).toMatchObject([{ id: 'm-proxy', name: '代理商品', subscriptionId: 'watch-1' }])
  })

  it('reports an actionable error when the request timeout aborts', async () => {
    vi.useFakeTimers()
    const abortingFetch = vi.fn((_input: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('This operation was aborted', 'AbortError')))
    }))
    vi.stubGlobal('fetch', abortingFetch)

    const request = new MercariClient(abortingFetch, 5).search(subscription)
    const result = request.catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(8_000)

    expect(await result).toMatchObject({ message: 'Mercari 请求超时，请检查网络或系统代理' })
  })

  it('preserves HTTP errors instead of reporting them as timeouts', async () => {
    const rejectedFetch = vi.fn(async () => new Response('rate limited', { status: 429 }))

    await expect(new MercariClient(rejectedFetch).search(subscription))
      .rejects.toThrow('Mercari API 429: rate limited')
  })
})
