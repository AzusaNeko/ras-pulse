const MERCARI_ORIGIN = 'https://jp.mercari.com'
const SHOPS_ITEM_TYPE = 'ITEM_TYPE_BEYOND'
const SHOPS_THUMBNAIL_HOST = 'assets.mercari-shops-static.com'

interface MercariItemLinkSource {
  id: string
  itemType?: string
  thumbnail?: string
}

function hasLegacyShopsThumbnail(thumbnail?: string): boolean {
  if (!thumbnail) return false
  try {
    return new URL(thumbnail).hostname === SHOPS_THUMBNAIL_HOST
  } catch {
    return false
  }
}

export function buildMercariItemUrl(item: MercariItemLinkSource): string {
  const encodedId = encodeURIComponent(item.id)
  const isShopsItem = item.itemType === SHOPS_ITEM_TYPE
    || (item.itemType == null && hasLegacyShopsThumbnail(item.thumbnail))
  return isShopsItem
    ? `${MERCARI_ORIGIN}/shops/product/${encodedId}`
    : `${MERCARI_ORIGIN}/item/${encodedId}`
}
