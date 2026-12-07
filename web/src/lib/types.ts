// Shapes of the data the API sends back. TypeScript uses these to catch
// mistakes (like a typo in a field name) before the code ever runs.

export const CATEGORIES = ['Seating', 'Tables', 'Storage', 'Sleeping', 'Electronics', 'Other'] as const
export const CONDITIONS = ['Used - Fair', 'Used - Good', 'Used - Like New', 'Brand New'] as const
export type Category = (typeof CATEGORIES)[number]
export type Condition = (typeof CONDITIONS)[number]

export interface PublicUser {
  _id: string
  name: string
  location: string
  createdAt: string
}

export interface Me extends PublicUser {
  phone: string
  favorites?: string[]
  strikes: number
  canBid: boolean
}

export interface AppConfig {
  commitmentMode: 'confirm' | 'fee'
  commitWindowHours: number
  strikeLimit: number
}

export interface Item {
  _id: string
  seller: PublicUser
  name: string
  description: string
  location: string
  category: Category
  condition: Condition
  images: string[]
  tradeIn: boolean
  startingPrice: number
  price: number
  bidCount: number
  minNextBid: number
  expiresAt: string
  status: 'active' | 'sold' | 'expired'
  winner?: string | null
  closedAt?: string | null
  commitDueAt?: string | null
  committedAt?: string | null
  collectedAt?: string | null
  commitFee: number
  secondChance: boolean
  views: number
  createdAt: string
  sellerContact?: { phone: string }
  youAreHighestBidder?: boolean
}

export interface MyBidItem extends Item {
  myTopBid: number
  winning: boolean
  won: boolean
}

export interface ItemPage {
  items: Item[]
  page: number
  totalPages: number
  total: number
}

export interface BidEntry {
  _id: string
  amount: number
  createdAt: string
  bidder: string
}

export interface LiveBid {
  item: { _id: string; price: number; bidCount: number; minNextBid: number; expiresAt: string; extended: boolean }
  bid: BidEntry
}

export interface Activity {
  itemId: string
  name: string
  category: Category
  amount: number
  bidder: string
  at: string
  expiresAt: string
}

export interface Notification {
  _id: string
  type: 'outbid' | 'won' | 'sold' | 'expired' | 'message' | 'committed' | 'collected' | 'second-chance' | 'strike' | 'new-bid'
  text: string
  link: string
  read: boolean
  createdAt: string
}

export interface ConversationSummary {
  _id: string
  item: { _id: string; name: string; images: string[]; price: number; status: Item['status'] }
  with: PublicUser
  role: 'buyer' | 'seller'
  lastMessage: { body: string; at: string; mine: boolean } | null
  unread: number
  updatedAt: string
}

export interface ChatMessage {
  _id: string
  body: string
  createdAt: string
  mine: boolean
}

export interface Payment {
  _id: string
  item: string
  amount: number
  status: 'pending' | 'paid' | 'failed'
  mpesaReceipt: string
  resultDesc: string
  createdAt: string
  paidAt?: string
}
