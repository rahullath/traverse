// src/lib/auth/service.ts - Enhanced authentication service
import { authClient } from "./config";
import { siteOrigin } from "../site";
import type {
  User,
  SignUpData,
  SignInData,
  OAuthProvider,
  AuthError,
  UserProfile,
} from "./types";

class AuthenticationService {
  private client = authClient;

  /**
   * Get current authenticated user with profile data
   */
  async getCurrentUser(): Promise<User | null> {
    try {
      const {
        data: { session },
        error,
      } = await this.client.auth.getSession();

      if (error) {
        console.error("Error getting session:", error);
        return null;
      }

      if (!session?.user) {
        return null;
      }

      // Get user profile from database
      const { data: profile, error: profileError } = await this.client
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();

      if (profileError) {
        console.error("Error fetching user profile:", profileError);
        // Create profile if it doesn't exist
        await this.createUserProfile(session.user.id, {
          full_name:
            session.user.user_metadata?.full_name ||
            session.user.email?.split("@")[0] ||
            "User",
          username: session.user.email?.split("@")[0] || null,
          avatar_url: session.user.user_metadata?.avatar_url || null,
        });

        // Retry fetching profile
        const { data: newProfile } = await this.client
          .from("profiles")
          .select("*")
          .eq("id", session.user.id)
          .single();

        if (!newProfile) {
          console.error("Failed to create or fetch user profile");
          return null;
        }

        return {
          id: session.user.id,
          email: session.user.email!,
          profile: newProfile,
          session,
        };
      }

      return {
        id: session.user.id,
        email: session.user.email!,
        profile,
        session,
      };
    } catch (error) {
      console.error("Error getting current user:", error);
      return null;
    }
  }

  /**
   * Sign in with email and password
   */
  async signInWithEmail(email: string, password: string): Promise<User | null> {
    const { withNetworkAwareRetry } = await import("./retry");
    const { mapSupabaseError } = await import("./errors");

    return withNetworkAwareRetry(
      async () => {
        const { data, error } = await this.client.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (error) {
          console.error("Sign in error:", error);
          throw mapSupabaseError(error);
        }

        if (!data.session) {
          throw mapSupabaseError({
            message: "No session returned from sign in",
          });
        }

        return await this.getCurrentUser();
      },
      (networkError) => {
        console.warn("Network error during sign in, retrying...", networkError);
      },
    );
  }

  /**
   * Sign up with email and password
   */
  async signUpWithEmail(data: SignUpData): Promise<User | null> {
    const { withNetworkAwareRetry } = await import("./retry");
    const { mapSupabaseError } = await import("./errors");

    return withNetworkAwareRetry(
      async () => {
        const { data: authData, error } = await this.client.auth.signUp({
          email: data.email.trim().toLowerCase(),
          password: data.password,
          options: {
            data: {
              full_name: data.fullName || data.email.split("@")[0],
              ...data.metadata,
            },
          },
        });

        if (error) {
          console.error("Sign up error:", error);
          throw mapSupabaseError(error);
        }

        if (!authData.session) {
          // Email confirmation required
          return null;
        }

        // Initialize new user data
        await this.initializeNewUser(authData.session.user.id, data);

        return await this.getCurrentUser();
      },
      (networkError) => {
        console.warn("Network error during sign up, retrying...", networkError);
      },
    );
  }

  /**
   * Sign in with OAuth provider
   */
  async signInWithOAuth(
    provider: OAuthProvider,
  ): Promise<{ url: string } | null> {
    const { withNetworkAwareRetry } = await import("./retry");
    const { mapSupabaseError } = await import("./errors");

    return withNetworkAwareRetry(
      async () => {
        const redirectTo = `${siteOrigin()}/auth/callback`;

        const { data, error } = await this.client.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo,
            // Sign-in only: pick an account, no fresh permission screen each time.
            queryParams: { prompt: "select_account" },
          },
        });

        if (error) {
          console.error("OAuth sign in error:", error);
          throw mapSupabaseError(error);
        }

        return { url: data.url };
      },
      (networkError) => {
        console.warn(
          "Network error during OAuth sign in, retrying...",
          networkError,
        );
      },
    );
  }

  /**
   * Sign out user
   */
  async signOut(): Promise<boolean> {
    try {
      const { error } = await this.client.auth.signOut({ scope: "local" });

      if (error) {
        console.error("Error signing out:", error);
        return false;
      }

      // Clear any cached data
      if (typeof window !== "undefined") {
        // Dispatch sign out event
        window.dispatchEvent(new CustomEvent("auth:signed-out"));
      }

      return true;
    } catch (error) {
      console.error("Error signing out:", error);
      return false;
    }
  }

  /**
   * Update user profile
   */
  async updateProfile(
    userId: string,
    updates: Partial<UserProfile>,
  ): Promise<boolean> {
    try {
      const { error } = await this.client
        .from("profiles")
        .update({
          ...updates,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);

      if (error) {
        console.error("Error updating profile:", error);
        return false;
      }

      return true;
    } catch (error) {
      console.error("Error updating profile:", error);
      return false;
    }
  }

  /**
   * Initialize new user with default data
   */
  private async initializeNewUser(
    userId: string,
    signUpData: SignUpData,
  ): Promise<void> {
    try {
      // Create basic user profile (onboarding will enhance this)
      await this.createUserProfile(userId, {
        full_name: signUpData.fullName || signUpData.email.split("@")[0],
        username: signUpData.email.split("@")[0],
        avatar_url: null,
        settings: {
          onboardingCompleted: false,
          createdAt: new Date().toISOString(),
        },
      });

      // Note: User preferences will be created during onboarding flow
    } catch (error) {
      console.error("Error initializing new user:", error);
    }
  }

  /**
   * Create user profile
   */
  private async createUserProfile(
    userId: string,
    profileData: Partial<UserProfile>,
  ): Promise<void> {
    const { error } = await this.client.from("profiles").insert({
      id: userId,
      ...profileData,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (error && error.code !== "23505") {
      // Ignore duplicate key error
      console.error("Error creating user profile:", error);
      throw error;
    }
  }

  /**
   * Create standardized auth error
   */
  private createAuthError(error: any): AuthError {
    return {
      code: error.code || "AUTH_ERROR",
      message: error.message || "An authentication error occurred",
      details: error,
    };
  }
}

// Export singleton instance
export const authService = new AuthenticationService();
export default authService;
