// src/firebase/auth.ts — powered by Supabase Auth
import { supabase } from "@/lib/supabase"
import { auth, setCurrentAppUser, toAppUser, type AppUser } from "./firebase"

export type SignUpResult = {
  user: AppUser
  needsEmailVerification: boolean
}

function mapSupabaseAuthError(err: any): Error {
  const msg = String(err?.message || "Authentication failed.")
  const lower = msg.toLowerCase()
  const mapped: any = new Error(msg)

  if (
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("user already")
  ) {
    mapped.code = "auth/email-already-in-use"
  } else if (lower.includes("email not confirmed")) {
    mapped.code = "auth/email-not-verified"
  } else if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid credentials")
  ) {
    mapped.code = "auth/invalid-credential"
  } else if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    mapped.code = "auth/invalid-email"
  } else if (lower.includes("password") && lower.includes("least")) {
    mapped.code = "auth/weak-password"
  } else if (lower.includes("rate limit") || lower.includes("too many")) {
    mapped.code = "auth/too-many-requests"
  } else if (lower.includes("fetch") || lower.includes("network")) {
    mapped.code = "auth/network-request-failed"
  }

  return mapped
}

/**
 * Sign up with email & password using Supabase Auth
 */
export const signUp = async (
  email: string,
  password: string,
  displayName?: string
): Promise<SignUpResult> => {
  const cleanEmail = email.trim()
  const cleanName = displayName?.trim()

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: cleanName ? { full_name: cleanName } : undefined,
      emailRedirectTo:
        typeof window !== "undefined"
          ? `${window.location.origin}/login`
          : undefined,
    },
  })

  if (error) {
    throw mapSupabaseAuthError(error)
  }

  // Supabase returns an empty identities array if the email already exists when confirmation is enabled
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    const err: any = new Error("An account with this email already exists.")
    err.code = "auth/email-already-in-use"
    throw err
  }

  if (!data.user) {
    throw new Error("Could not create account. Please try again.")
  }

  const hasSession = Boolean(data.session)
  const appUser = toAppUser(data.user, hasSession)!
  setCurrentAppUser(hasSession ? appUser : null)

  return {
    user: appUser,
    needsEmailVerification: !hasSession,
  }
}

/**
 * Sign in with email & password using Supabase Auth
 */
export const signIn = async (email: string, password: string): Promise<AppUser> => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  })

  if (error) {
    throw mapSupabaseAuthError(error)
  }

  if (!data.user) {
    throw new Error("Sign in failed. Please try again.")
  }

  const appUser = toAppUser(data.user, Boolean(data.session))!
  setCurrentAppUser(appUser)
  return appUser
}

/**
 * Resend verification email to a given email address or current user
 */
export const sendVerification = async (user?: AppUser | null): Promise<void> => {
  const email = user?.email || auth.currentUser?.email
  if (!email) throw new Error("No user email found to send verification link.")

  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo:
        typeof window !== "undefined"
          ? `${window.location.origin}/login`
          : undefined,
    },
  })

  if (error) throw mapSupabaseAuthError(error)
}

/**
 * Resend signup verification email using email (password optional for Supabase)
 */
export const resendVerificationEmailWithCredentials = async (
  email: string,
  _password?: string
): Promise<void> => {
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.trim(),
    options: {
      emailRedirectTo:
        typeof window !== "undefined"
          ? `${window.location.origin}/login`
          : undefined,
    },
  })

  if (error) throw mapSupabaseAuthError(error)
}

/**
 * Send password reset email
 */
export const sendPasswordReset = async (email: string): Promise<void> => {
  if (!email || !email.trim()) throw new Error("Email is required.")

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo:
      typeof window !== "undefined"
        ? `${window.location.origin}/verify`
        : undefined,
  })

  if (error) throw mapSupabaseAuthError(error)
}

/**
 * Google login via Supabase OAuth (requires Google provider enabled in Supabase)
 */
export const signInWithGoogle = async (): Promise<AppUser | null> => {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo:
        typeof window !== "undefined"
          ? `${window.location.origin}/dashboard`
          : undefined,
    },
  })

  if (error) throw mapSupabaseAuthError(error)
  return null
}

/**
 * Logout
 */
export const logout = async (): Promise<void> => {
  const { error } = await supabase.auth.signOut()
  setCurrentAppUser(null)
  if (error) throw mapSupabaseAuthError(error)
}

/**
 * Update display name in Supabase Auth user metadata (and user_profiles)
 */
export const updateUserName = async (name: string): Promise<void> => {
  const { data, error } = await supabase.auth.updateUser({
    data: { full_name: name },
  })
  if (error) throw mapSupabaseAuthError(error)

  if (data.user) {
    setCurrentAppUser(toAppUser(data.user, true))
    await supabase
      .from("user_profiles")
      .update({ full_name: name })
      .eq("firebase_uid", data.user.id)
  }
}

/**
 * Sync an avatar URL back to Supabase Auth user metadata
 */
export const updatePhotoURL = async (url: string): Promise<void> => {
  const { data, error } = await supabase.auth.updateUser({
    data: { avatar_url: url || null },
  })
  if (error) throw mapSupabaseAuthError(error)

  if (data.user) {
    setCurrentAppUser(toAppUser(data.user, true))
  }
}

/**
 * Re-authenticate before sensitive operations (password change)
 */
export const reauthenticate = async (currentPassword: string): Promise<void> => {
  const email = auth.currentUser?.email
  if (!email) throw new Error("User not logged in")

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  })

  if (error) throw mapSupabaseAuthError(error)
}

/**
 * Change password
 */
export const changePassword = async (newPassword: string): Promise<void> => {
  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) throw mapSupabaseAuthError(error)
}

/**
 * Delete user profile data and sign out (full auth.users deletion requires Supabase service_role key)
 */
export const deleteAccount = async (): Promise<void> => {
  const uid = auth.currentUser?.uid
  if (!uid) throw new Error("User not logged in")

  const { error } = await supabase
    .from("user_profiles")
    .delete()
    .eq("firebase_uid", uid)

  if (error) throw error

  await supabase.auth.signOut()
  setCurrentAppUser(null)
}
