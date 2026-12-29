export type DiscordInteraction = {
  id: string;
  type: number;
  token: string;
  data?: {
    name?: string;
    options?: DiscordOption[];
  };
  member?: { user?: DiscordUser };
  user?: DiscordUser;
};

export type DiscordOption = {
  name: string;
  type: number;
  value?: string | number | boolean;
  options?: DiscordOption[];
};

export type DiscordUser = {
  id: string;
  username?: string;
  global_name?: string;
};

export type MagoQuote = {
  product: string;
  estimated_credits: number;
  charged_credits: number;
  module_credits: number;
  token_credits: number;
  offer_id: string;
  spells: string[];
};

export type MagoScanAccepted = {
  order_id: string;
  credits_reserved: number;
  status: string;
};

export type MagoScanStatus = {
  order_id: string;
  status: string;
  target?: string | null;
  product?: string | null;
  progress?: { total?: number; done?: number; running?: number; failed?: number } | null;
};

export type MagoCredits = {
  monthly: number;
  permanent: number;
  total: number;
};
