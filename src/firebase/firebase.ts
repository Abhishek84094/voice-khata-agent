import type { User as SupabaseUser } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"

export interface AppUser {
  uid: string
  email: string | null
  displayName: string | null
  photoURL: string | null
  emailVerified: boolean
  isAnonymous: boolean
  providerData: Array<{ providerId: string }>
  getIdToken: () => Promise<string>
  reload: () => Promise<void>
}

let currentAppUser: AppUser | null = null
let initialSessionResolved = false

const initPromise: Promise<AppUser | null> = supabase.auth
  .getSession()
  .then(({ data }) => {
    currentAppUser = toAppUser(data.session?.user ?? null, Boolean(data.session))
    initialSessionResolved = true
    return currentAppUser
  })
  .catch(() => {
    currentAppUser = null
    initialSessionResolved = true
    return null
  })

supabase.auth.onAuthStateChange((_event, session) => {
  currentAppUser = toAppUser(session?.user ?? null, Boolean(session))
  initialSessionResolved = true
})

export function toAppUser(
  sbUser: SupabaseUser | null,
  hasActiveSession = false
): AppUser | null {
  if (!sbUser) return null

  const meta = sbUser.user_metadata || {}
  const appMeta = sbUser.app_metadata || {}
  const provider = appMeta.provider === "google" ? "google.com" : "password"

  return {
    uid: sbUser.id,
    email: sbUser.email ?? null,
    displayName:
      (meta.full_name as string | undefined) ||
      (meta.name as string | undefined) ||
      sbUser.email?.split("@")[0] ||
      null,
    photoURL:
      (meta.avatar_url as string | undefined) ||
      (meta.picture as string | undefined) ||
      null,
    emailVerified: Boolean(
      sbUser.email_confirmed_at ||
        (sbUser as any).confirmed_at ||
        hasActiveSession
    ),
    isAnonymous: Boolean((sbUser as any).is_anonymous),
    providerData: [{ providerId: provider }],
    getIdToken: async () => {
      const { data } = await supabase.auth.getSession()
      return data.session?.access_token ?? ""
    },
    reload: async () => {
      const { data } = await supabase.auth.getUser()
      if (data.user) {
        currentAppUser = toAppUser(data.user, true)
      }
    },
  }
}

export function setCurrentAppUser(user: AppUser | null) {
  currentAppUser = user
}

export const auth = {
  get currentUser(): AppUser | null {
    return currentAppUser
  },
}

export function onAuthStateChanged(
  authOrCallback: unknown,
  maybeCallback?: (user: AppUser | null) => void
): () => void {
  const callback =
    typeof authOrCallback === "function"
      ? (authOrCallback as (user: AppUser | null) => void)
      : maybeCallback

  if (!callback) return () => {}

  let active = true

  if (initialSessionResolved) {
    callback(currentAppUser)
  } else {
    void initPromise.then((u) => {
      if (active) callback(u)
    })
  }

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    const mapped = toAppUser(session?.user ?? null, Boolean(session))
    currentAppUser = mapped
    if (active) callback(mapped)
  })

  return () => {
    active = false
    subscription.unsubscribe()
  }
}

export const storage = {}
export default supabase
