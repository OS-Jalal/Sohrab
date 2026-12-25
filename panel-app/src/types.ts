export interface Rule {
  id: number;
  name: string;
  enabled: boolean;
  bead: number;
  chats: number[];
  senders: string[];
  any: string[];
  all: string[];
  none: string[];
  languages: string[];
  kinds: string[];
  price_min: number | null;
  price_max: number | null;
  deliver: 'now' | 'digest';
}
export type Draft = Omit<Rule, 'id'>;
export type Tag = Pick<Rule, 'id' | 'name' | 'bead'>;

export interface Message {
  id: number;
  chat_id: number;
  chat: string;
  date: number;
  sender: string | null;
  sender_id: number | null;
  sender_username: string | null;
  text: string;
  kind: string;
  has_link?: boolean;
  link: string | null;
  reply?: string | null;
  protected?: boolean;
}
export interface Hit extends Message {
  hit: number;
  rules: Tag[];
  read: boolean;
  saved: boolean;
  archived: boolean;
  copies: number;
}
export interface Settings {
  quiet_from: string | null;
  quiet_to: string | null;
  digest_at: string;
  keep_days: number;
  paused_until: number;
}
export type TelegramState = 'connecting' | 'signed_out' | 'code' | 'password' | 'ready';
export interface State {
  version: string;
  rules: Rule[];
  counts: Record<string, number>;
  settings: Settings;
  recent: Message[];
  seen: number;
  waiting: number;
  unread: number;
  chats: { id: number; title: string }[];
  alerts: 'bot' | 'saved';
  telegram?: TelegramState;
}
export interface Stats {
  days: { date: string; count: number }[];
  rules: (Tag & { count: number })[];
  chats: { chat_id: number; chat: string; count: number }[];
  prices: { date: number; price: number; rule_id: number }[];
  total: number;
  unread: number;
  saved: number;
}
