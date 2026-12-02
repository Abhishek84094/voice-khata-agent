// src/firebase/storage.ts — delegates avatar upload to Supabase Storage
import { uploadProfilePic } from "@/lib/avatar"
import { updatePhotoURL } from "./auth"

export async function uploadAvatar(file: File): Promise<string> {
  const url = await uploadProfilePic(file)
  await updatePhotoURL(url)
  return url
}
