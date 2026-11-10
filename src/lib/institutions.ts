import type { ThemeKey, WalletKind } from '../types'

export type InstitutionGroup = 'Universal & commercial banks' | 'Digital banks' | 'Thrift & rural banks' | 'E-wallets' | 'Card issuers & lenders'

export interface Institution {
  /** Stable id stored on the wallet; also the logo file name (`src/assets/logos/<id>.png`). */
  id: string
  name: string
  /** Short label for the fallback monogram (2–4 characters). */
  short: string
  /** Official site, used by `scripts/fetch-logos.ts` to download the logo. */
  domain: string
  group: InstitutionGroup
  /** Wallet types this provider offers; drives the picker filter. */
  kinds: WalletKind[]
  /** Brand colour for the fallback monogram when no logo file is available. */
  color: string
  /** Closest built-in card colour, applied when the provider is picked. */
  theme: ThemeKey
  /** Philippine App Store id; its icon is used when the website has no usable logo. */
  appId?: number
}

const BANK_FULL: WalletKind[] = ['bank', 'debit', 'credit']
const BANK: WalletKind[] = ['bank', 'debit']

/**
 * Philippine banks, e-wallets and card issuers (BSP-supervised), as of 2026.
 * Wholesale-only foreign bank branches and most of the ~400 rural banks are left out;
 * pick "Other" for anything not listed.
 */
export const INSTITUTIONS: Institution[] = [
  // Universal & commercial banks
  { id: 'bdo', name: 'BDO Unibank', short: 'BDO', domain: 'bdo.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#0033a0', theme: 'ocean' },
  { id: 'bpi', name: 'BPI', short: 'BPI', domain: 'bpi.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#b11116', theme: 'crimson' },
  { id: 'metrobank', name: 'Metrobank', short: 'MB', domain: 'metrobank.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#1c4f9c', theme: 'ocean' },
  { id: 'landbank', name: 'Landbank', short: 'LBP', domain: 'landbank.com', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#00843d', theme: 'forest' },
  { id: 'pnb', name: 'Philippine National Bank', short: 'PNB', domain: 'pnb.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#0b2d6b', theme: 'midnight' },
  { id: 'securitybank', name: 'Security Bank', short: 'SB', domain: 'securitybank.com', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#0074c8', theme: 'teal' },
  { id: 'rcbc', name: 'RCBC', short: 'RCBC', domain: 'rcbc.com', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#005baa', theme: 'ocean' },
  { id: 'unionbank', name: 'UnionBank', short: 'UB', domain: 'unionbankph.com', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#f26b21', theme: 'sunset' },
  { id: 'chinabank', name: 'China Bank', short: 'CBC', domain: 'chinabank.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#c8102e', theme: 'crimson' },
  { id: 'eastwest', name: 'EastWest Bank', short: 'EW', domain: 'eastwestbanker.com', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#8a1c7c', theme: 'violet', appId: 1638249551 },
  { id: 'aub', name: 'Asia United Bank', short: 'AUB', domain: 'aub.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#c4161c', theme: 'crimson', appId: 569043312 },
  { id: 'dbp', name: 'Development Bank of the Philippines', short: 'DBP', domain: 'dbp.ph', group: 'Universal & commercial banks', kinds: BANK, color: '#0d4ea1', theme: 'ocean' },
  { id: 'bankcom', name: 'Bank of Commerce', short: 'BOC', domain: 'bankcom.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#003b71', theme: 'midnight' },
  { id: 'pbcom', name: 'PBCOM', short: 'PBC', domain: 'pbcom.com.ph', group: 'Universal & commercial banks', kinds: BANK, color: '#0a3d8f', theme: 'ocean', appId: 1481294310 },
  { id: 'philtrust', name: 'PhilTrust Bank', short: 'PTB', domain: 'philtrustbank.com', group: 'Universal & commercial banks', kinds: BANK, color: '#0b5a2a', theme: 'forest' },
  { id: 'veterans', name: 'Philippine Veterans Bank', short: 'PVB', domain: 'veteransbank.com.ph', group: 'Universal & commercial banks', kinds: BANK, color: '#1b4a8f', theme: 'ocean' },
  { id: 'maybank', name: 'Maybank Philippines', short: 'MAY', domain: 'maybank.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#ffc72c', theme: 'gold' },
  { id: 'hsbc', name: 'HSBC', short: 'HSBC', domain: 'hsbc.com.ph', group: 'Universal & commercial banks', kinds: BANK_FULL, color: '#db0011', theme: 'crimson' },
  { id: 'citibank', name: 'Citibank', short: 'CITI', domain: 'citibank.com.ph', group: 'Universal & commercial banks', kinds: BANK, color: '#003b70', theme: 'ocean' },
  { id: 'ctbc', name: 'CTBC Bank', short: 'CTBC', domain: 'ctbcbank.com.ph', group: 'Universal & commercial banks', kinds: BANK, color: '#007a6c', theme: 'teal', appId: 6448113030 },
  { id: 'sterling', name: 'Sterling Bank of Asia', short: 'SBA', domain: 'sterlingbankasia.com', group: 'Universal & commercial banks', kinds: BANK, color: '#00529b', theme: 'ocean' },
  { id: 'cimb', name: 'CIMB Bank', short: 'CIMB', domain: 'cimbbank.com.ph', group: 'Universal & commercial banks', kinds: BANK, color: '#ec1c24', theme: 'crimson' },
  { id: 'standardchartered', name: 'Standard Chartered', short: 'SC', domain: 'sc.com', group: 'Universal & commercial banks', kinds: BANK, color: '#0473ea', theme: 'teal' },

  // Digital banks (BSP digital bank licence)
  { id: 'gotyme', name: 'GoTyme Bank', short: 'GT', domain: 'gotyme.com.ph', group: 'Digital banks', kinds: BANK, color: '#00b3a4', theme: 'teal' },
  { id: 'mayabank', name: 'Maya Bank', short: 'MAYA', domain: 'mayabank.ph', group: 'Digital banks', kinds: BANK_FULL, color: '#0b0b0b', theme: 'midnight', appId: 991673877 },
  { id: 'tonik', name: 'Tonik', short: 'TNK', domain: 'tonikbank.com', group: 'Digital banks', kinds: BANK_FULL, color: '#6d2dd2', theme: 'violet' },
  { id: 'uniondigital', name: 'UnionDigital Bank', short: 'UD', domain: 'uniondigitalbank.io', group: 'Digital banks', kinds: BANK, color: '#ff6b00', theme: 'sunset' },
  { id: 'uno', name: 'UNOBank', short: 'UNO', domain: 'uno.bank', group: 'Digital banks', kinds: BANK, color: '#2a2a72', theme: 'violet', appId: 1622000247 },
  { id: 'ofbank', name: 'Overseas Filipino Bank', short: 'OFB', domain: 'ofbank.com.ph', group: 'Digital banks', kinds: BANK, color: '#0a6e3c', theme: 'forest' },

  // Thrift & rural banks
  { id: 'psbank', name: 'PSBank', short: 'PSB', domain: 'psbank.com.ph', group: 'Thrift & rural banks', kinds: BANK_FULL, color: '#004a98', theme: 'ocean', appId: 807365364 },
  { id: 'cbs', name: 'China Bank Savings', short: 'CBS', domain: 'cbs.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#c8102e', theme: 'crimson' },
  { id: 'pbb', name: 'Philippine Business Bank', short: 'PBB', domain: 'pbb.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#00427a', theme: 'ocean' },
  { id: 'banko', name: 'BPI BanKo', short: 'BKO', domain: 'banko.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#e31837', theme: 'crimson' },
  { id: 'citysavings', name: 'CitySavings Bank', short: 'CSB', domain: 'citysavings.net.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#004b8d', theme: 'ocean', appId: 1574463160 },
  { id: 'postbank', name: 'PostBank', short: 'PPSB', domain: 'postalbank.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#d71920', theme: 'crimson' },
  { id: 'bankofmakati', name: 'Bank of Makati', short: 'BMI', domain: 'bankofmakati.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#00589c', theme: 'ocean' },
  { id: 'producers', name: 'Producers Bank', short: 'PSBC', domain: 'producersbank.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#00703c', theme: 'forest' },
  { id: 'malayan', name: 'Malayan Savings Bank', short: 'MSB', domain: 'malayanbank.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#003d7c', theme: 'ocean', appId: 6757067971 },
  { id: 'wealthbank', name: 'Wealth Bank', short: 'WB', domain: 'wealthbank.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#7a1f2b', theme: 'crimson' },
  { id: 'allbank', name: 'AllBank', short: 'AB', domain: 'allbank.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#e2231a', theme: 'crimson', appId: 1494403223 },
  { id: 'queenbank', name: 'Queen City Development Bank', short: 'QB', domain: 'queenbank.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#5b2a86', theme: 'violet' },
  { id: 'luzondevbank', name: 'Luzon Development Bank', short: 'LDB', domain: 'luzondevbank.com', group: 'Thrift & rural banks', kinds: BANK, color: '#0a5c36', theme: 'forest', appId: 1658451247 },
  { id: 'fcb', name: 'First Consolidated Bank', short: 'FCB', domain: 'fcb.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#003da5', theme: 'ocean' },
  { id: 'bdonetwork', name: 'BDO Network Bank', short: 'BDO', domain: 'bdonetworkbank.com.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#0033a0', theme: 'ocean' },
  { id: 'seabank', name: 'MariBank (SeaBank)', short: 'MARI', domain: 'seabank.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#ff6a00', theme: 'sunset' },
  { id: 'cardbank', name: 'CARD Bank', short: 'CARD', domain: 'cardbankph.com', group: 'Thrift & rural banks', kinds: BANK, color: '#00843d', theme: 'forest' },
  { id: 'netbank', name: 'Netbank', short: 'NET', domain: 'netbank.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#1d3f8f', theme: 'ocean' },
  { id: 'komo', name: 'Komo by EastWest', short: 'KOMO', domain: 'komo.ph', group: 'Thrift & rural banks', kinds: BANK, color: '#5b2c83', theme: 'violet' },

  // E-wallets (BSP-registered e-money issuers)
  { id: 'gcash', name: 'GCash', short: 'G', domain: 'gcash.com', group: 'E-wallets', kinds: ['ewallet', 'credit'], color: '#007dfe', theme: 'ocean' },
  { id: 'maya', name: 'Maya', short: 'MAYA', domain: 'maya.ph', group: 'E-wallets', kinds: ['ewallet', 'credit'], color: '#0b0b0b', theme: 'midnight', appId: 991673877 },
  { id: 'shopeepay', name: 'ShopeePay', short: 'SP', domain: 'shopee.ph', group: 'E-wallets', kinds: ['ewallet'], color: '#ee4d2d', theme: 'sunset' },
  { id: 'grabpay', name: 'GrabPay', short: 'GP', domain: 'grab.com', group: 'E-wallets', kinds: ['ewallet'], color: '#00b14f', theme: 'forest' },
  { id: 'coinsph', name: 'Coins.ph', short: 'C', domain: 'coins.ph', group: 'E-wallets', kinds: ['ewallet'], color: '#2f6bff', theme: 'ocean' },
  { id: 'paypal', name: 'PayPal', short: 'PP', domain: 'paypal.com', group: 'E-wallets', kinds: ['ewallet'], color: '#003087', theme: 'ocean' },
  { id: 'lazada', name: 'Lazada Wallet', short: 'LZ', domain: 'lazada.com.ph', group: 'E-wallets', kinds: ['ewallet'], color: '#0f146d', theme: 'violet' },
  { id: 'palawanpay', name: 'PalawanPay', short: 'PLW', domain: 'palawanpay.com', group: 'E-wallets', kinds: ['ewallet'], color: '#e4002b', theme: 'crimson' },
  { id: 'diskartech', name: 'DiskarTech', short: 'DT', domain: 'diskartech.ph', group: 'E-wallets', kinds: ['ewallet'], color: '#0057b8', theme: 'ocean' },
  { id: 'mlwallet', name: 'ML Wallet', short: 'ML', domain: 'mlhuillier.com', group: 'E-wallets', kinds: ['ewallet'], color: '#d71920', theme: 'crimson' },
  { id: 'cebuana', name: 'Cebuana Lhuillier', short: 'CL', domain: 'cebuanalhuillier.com', group: 'E-wallets', kinds: ['ewallet'], color: '#d4202c', theme: 'crimson' },
  { id: 'tayocash', name: 'TayoCash', short: 'TC', domain: 'tayocash.com', group: 'E-wallets', kinds: ['ewallet'], color: '#ff5a1f', theme: 'sunset' },
  { id: 'starpay', name: 'StarPay', short: 'STP', domain: 'starpay.com.ph', group: 'E-wallets', kinds: ['ewallet'], color: '#f7a400', theme: 'gold' },
  { id: 'bayad', name: 'Bayad', short: 'BYD', domain: 'bayad.com', group: 'E-wallets', kinds: ['ewallet'], color: '#0047ba', theme: 'ocean' },
  { id: 'wise', name: 'Wise', short: 'W', domain: 'wise.com', group: 'E-wallets', kinds: ['ewallet', 'debit'], color: '#9fe870', theme: 'lime' },

  // Non-bank card issuers & credit lines
  { id: 'atome', name: 'Atome Card', short: 'ATM', domain: 'atome.ph', group: 'Card issuers & lenders', kinds: ['credit'], color: '#f0ff5f', theme: 'lime' },
  { id: 'homecredit', name: 'Home Credit', short: 'HC', domain: 'homecredit.ph', group: 'Card issuers & lenders', kinds: ['credit'], color: '#e21836', theme: 'crimson' },
  { id: 'billease', name: 'BillEase', short: 'BE', domain: 'billease.ph', group: 'Card issuers & lenders', kinds: ['credit'], color: '#1e88e5', theme: 'ocean' },
]

const BY_ID = new Map(INSTITUTIONS.map((i) => [i.id, i]))

export const getInstitution = (id: string | undefined) => (id ? BY_ID.get(id) : undefined)

export const institutionsFor = (kind: WalletKind) => INSTITUTIONS.filter((i) => i.kinds.includes(kind))
