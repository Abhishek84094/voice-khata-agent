import { Request, Response, NextFunction } from "express"
import { supabaseAdmin } from "../supabase"

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string
    email?: string
    name?: string
  }
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Unauthorized: Missing or malformed Authorization header (Bearer token required)",
      code: "AUTH_MISSING_TOKEN",
    })
  }

  const accessToken = authHeader.split("Bearer ")[1]?.trim()

  if (!accessToken) {
    return res.status(401).json({
      error: "Unauthorized: Empty Bearer token",
      code: "AUTH_EMPTY_TOKEN",
    })
  }

  try {
    const {
      data: { user },
      error,
    } = await supabaseAdmin.auth.getUser(accessToken)

    if (error || !user) {
      return res.status(401).json({
        error: "Unauthorized: Invalid or expired Supabase session token",
        code: "AUTH_INVALID_TOKEN",
        details: error?.message,
      })
    }

    req.user = {
      uid: user.id,
      email: user.email,
      name:
        (user.user_metadata?.full_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined),
    }
    return next()
  } catch (err: any) {
    console.error("[Auth Middleware] Supabase token verification failed:", err.message)
    return res.status(401).json({
      error: "Unauthorized: Invalid or expired Supabase session token",
      code: "AUTH_INVALID_TOKEN",
      details: err.message,
    })
  }
}
