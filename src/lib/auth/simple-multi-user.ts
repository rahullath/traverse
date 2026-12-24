import { createServerClient } from "../supabase/server";
import type { User } from "@supabase/supabase-js";

function getDefaultUserPreferences() {
  return {
    // Lamp (dark) is only ever a choice in Settings, stored as "lamp".
    theme: "light",
    accent_color: "#8b5cf6",
    enabled_modules: ["daily-plan", "calendar"],
    module_order: ["daily-plan", "calendar"],
    dashboard_layout: {},
    ai_personality: "professional",
    ai_proactivity_level: 3,
    data_retention_days: 365,
    share_analytics: false,
    show_completion_controls: false,
    show_recovery_blocks: true,
    enable_usage_analytics: false,
    keystone_activity: null,
    max_late_minutes_default: 0,
    strict_late_default: true,
  };
}

function normalizePreferenceRecord(record: any) {
  const defaults = getDefaultUserPreferences();
  const payload =
    record?.preferences && typeof record.preferences === "object"
      ? record.preferences
      : {};
  const enabledModules = Array.isArray(payload.enabled_modules)
    ? payload.enabled_modules.filter(
        (value: unknown) => typeof value === "string",
      )
    : defaults.enabled_modules;
  const moduleOrder = Array.isArray(payload.module_order)
    ? payload.module_order.filter((value: unknown) => typeof value === "string")
    : enabledModules;

  return {
    ...(record || {}),
    ...defaults,
    ...(payload || {}),
    enabled_modules: enabledModules,
    module_order: moduleOrder,
  };
}

export class ServerAuth {
  public supabase: any;

  constructor(cookies: any) {
    this.supabase = createServerClient(cookies);
  }

  // One request asks once: middleware, the page and its helpers share these.
  private userPromise: Promise<User | null> | null = null;
  private prefsPromises = new Map<string, Promise<any>>();

  getUser(): Promise<User | null> {
    if (!this.userPromise) {
      this.userPromise = this.fetchUser().then((user) => {
        // A miss isn't kept: a sign-in later in the same request must see the user.
        if (!user) this.userPromise = null;
        return user;
      });
    }
    return this.userPromise;
  }

  private async fetchUser(): Promise<User | null> {
    try {
      const {
        data: { user },
        error,
      } = await this.supabase.auth.getUser();

      if (error) {
        return null;
      }

      if (!user) {
        return null;
      }

      return user;
    } catch (error) {
      console.error("Server auth exception:", error);
      return null;
    }
  }

  async requireAuth(): Promise<User> {
    const user = await this.getUser();
    if (!user) {
      throw new Error("Authentication required");
    }
    return user;
  }

  getUserPreferences(userId: string): Promise<any> {
    let p = this.prefsPromises.get(userId);
    if (!p) {
      p = this.fetchUserPreferences(userId);
      this.prefsPromises.set(userId, p);
    }
    return p;
  }

  /** Forget cached preferences after writing them in this request. */
  forgetPreferences(userId?: string) {
    if (userId) this.prefsPromises.delete(userId);
    else this.prefsPromises.clear();
  }

  private async fetchUserPreferences(userId: string) {
    try {
      const { data, error } = await this.supabase
        .from("user_preferences")
        .select("*")
        .eq("user_id", userId)
        .single();

      if (error && error.code !== "PGRST116") {
        console.error("Preferences error:", error);
        return null;
      }

      if (!data) return null;
      return normalizePreferenceRecord(data);
    } catch (error) {
      console.error("Error fetching preferences:", error);
      return null;
    }
  }

  async createDefaultPreferences(userId: string, userEmail?: string) {
    this.forgetPreferences(userId);
    try {

      const defaultPrefs = {
        user_id: userId,
        preferences: getDefaultUserPreferences(),
      };

      const { data, error } = await this.supabase
        .from("user_preferences")
        .insert(defaultPrefs)
        .select()
        .single();

      if (error) {
        console.error("❌ Failed to create default preferences:", error);
        return null;
      }


      return normalizePreferenceRecord(data);
    } catch (error) {
      console.error("❌ Error creating default preferences:", error);
      return null;
    }
  }

  // ==================== TOKEN & WALLET FUNCTIONALITY ====================

  /**
   * Initialize new user with starting tokens and simulated wallet
   */
  async initializeNewUser(userId: string): Promise<void> {
    try {
      // Generate a simulated wallet address (looks like Ethereum address)
      const simulatedWalletAddress =
        "0x" +
        Array.from({ length: 40 }, () =>
          Math.floor(Math.random() * 16).toString(16),
        ).join("");

      // Update profile with simulated wallet
      await this.supabase
        .from("profiles")
        .update({
          simulated_wallet_address: simulatedWalletAddress,
          wallet_created_at: new Date().toISOString(),
        })
        .eq("id", userId);

      // Initialize token balance (₹500 = 5000 tokens)
      await this.supabase.from("user_tokens").insert({
        user_id: userId,
        balance: 5000,
        total_earned: 5000,
        total_spent: 0,
        wallet_type: "simulated",
      });

      // Log welcome bonus transaction
      await this.supabase.from("token_transactions").insert({
        user_id: userId,
        transaction_type: "bonus",
        amount: 5000,
        description: "Welcome to meshOS! ₹500 starting credit",
        balance_before: 0,
        balance_after: 5000,
        metadata: {
          bonus_type: "welcome",
          amount_inr: 500,
          wallet_address: simulatedWalletAddress,
        },
      });

    } catch (error) {
      console.error("Error initializing new user:", error);
    }
  }

  /**
   * Get user's token balance
   */
  async getUserTokenBalance(userId: string): Promise<{
    balance: number;
    total_earned: number;
    total_spent: number;
  } | null> {
    try {
      const { data, error } = await this.supabase
        .from("user_tokens")
        .select("balance, total_earned, total_spent")
        .eq("user_id", userId)
        .single();

      if (error && error.code === "PGRST116") {
        // User not found, initialize
        await this.initializeNewUser(userId);
        return {
          balance: 5000,
          total_earned: 5000,
          total_spent: 0,
        };
      }

      if (error || !data) {
        console.error("Error getting token balance:", error);
        return null;
      }

      return data;
    } catch (error) {
      console.error("Error getting user token balance:", error);
      return null;
    }
  }

  /**
   * Deduct tokens for service usage
   */
  async deductTokens(
    userId: string,
    amount: number,
    description: string,
    metadata?: any,
  ): Promise<boolean> {
    try {
      // Get current balance
      const balance = await this.getUserTokenBalance(userId);
      if (!balance || balance.balance < amount) {
        console.error("Insufficient tokens for deduction");
        return false;
      }

      const newBalance = balance.balance - amount;
      const newTotalSpent = balance.total_spent + amount;

      // Update token balance
      const { error: updateError } = await this.supabase
        .from("user_tokens")
        .update({
          balance: newBalance,
          total_spent: newTotalSpent,
        })
        .eq("user_id", userId);

      if (updateError) {
        console.error("Error updating token balance:", updateError);
        return false;
      }

      // Log transaction
      await this.supabase.from("token_transactions").insert({
        user_id: userId,
        transaction_type: "deduction",
        amount: -amount, // Negative for deduction
        description,
        balance_before: balance.balance,
        balance_after: newBalance,
        metadata: {
          ...metadata,
          deduction_reason: description,
        },
      });

      return true;
    } catch (error) {
      console.error("Error deducting tokens:", error);
      return false;
    }
  }

  /**
   * Add tokens (for bonuses, refunds, etc.)
   */
  async addTokens(
    userId: string,
    amount: number,
    description: string,
    metadata?: any,
  ): Promise<boolean> {
    try {
      const balance = await this.getUserTokenBalance(userId);
      if (!balance) return false;

      const newBalance = balance.balance + amount;
      const newTotalEarned = balance.total_earned + amount;

      // Update token balance
      const { error: updateError } = await this.supabase
        .from("user_tokens")
        .update({
          balance: newBalance,
          total_earned: newTotalEarned,
        })
        .eq("user_id", userId);

      if (updateError) {
        console.error("Error updating token balance:", updateError);
        return false;
      }

      // Log transaction
      await this.supabase.from("token_transactions").insert({
        user_id: userId,
        transaction_type: "credit",
        amount,
        description,
        balance_before: balance.balance,
        balance_after: newBalance,
        metadata: {
          ...metadata,
          credit_reason: description,
        },
      });

      return true;
    } catch (error) {
      console.error("Error adding tokens:", error);
      return false;
    }
  }

  /**
   * Get user's transaction history
   */
  async getTransactionHistory(
    userId: string,
    limit: number = 20,
  ): Promise<any[]> {
    try {
      const { data, error } = await this.supabase
        .from("token_transactions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) {
        console.error("Error getting transaction history:", error);
        return [];
      }

      return data || [];
    } catch (error) {
      console.error("Error getting transaction history:", error);
      return [];
    }
  }
}

// Astro hands middleware and the page the same cookies object for a request,
// so keying on it gives one ServerAuth (and one user lookup) per request.
const perRequest = new WeakMap<object, ServerAuth>();

export function createServerAuth(cookies: any) {
  if (!cookies || typeof cookies !== "object") return new ServerAuth(cookies);
  let auth = perRequest.get(cookies);
  if (!auth) {
    auth = new ServerAuth(cookies);
    perRequest.set(cookies, auth);
  }
  return auth;
}
