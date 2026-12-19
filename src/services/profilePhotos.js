export const PROFILE_PHOTO_BUCKET = 'roomie-profile-photos'
export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024
export const PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export function profilePhotoPath(userId) {
  return `${userId}/avatar`
}

export function validateProfilePhoto(file) {
  if (!file) return 'Choose an image to upload.'
  if (!PROFILE_PHOTO_TYPES.includes(file.type)) return 'Choose a JPEG, PNG, or WebP image.'
  if (file.size > PROFILE_PHOTO_MAX_BYTES) return 'Choose an image smaller than 5 MB.'
  return ''
}

export async function validateProfilePhotoContents(file) {
  const validationError = validateProfilePhoto(file)
  if (validationError) return validationError
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const isJpeg = file.type === 'image/jpeg' && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
  const isPng = file.type === 'image/png' && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte)
  const isWebp = file.type === 'image/webp'
    && String.fromCharCode(...header.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
  return isJpeg || isPng || isWebp ? '' : 'The selected file is not a valid JPEG, PNG, or WebP image.'
}

export async function downloadProfilePhoto(supabase, userId) {
  const { data, error } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .download(profilePhotoPath(userId))
  if (error) {
    // A missing object is expected for members who have not uploaded a photo.
    if (error.statusCode === '404' || error.status === 404 || error.error === 'NotFound') return null
    throw error
  }
  return data
}

export async function uploadProfilePhoto(supabase, userId, file) {
  const validationError = await validateProfilePhotoContents(file)
  if (validationError) throw new Error(validationError)
  const { error } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .upload(profilePhotoPath(userId), file, {
      upsert: true,
      contentType: file.type,
      cacheControl: '0',
    })
  if (error) throw error
}

export async function removeProfilePhoto(supabase, userId) {
  const { error } = await supabase.storage
    .from(PROFILE_PHOTO_BUCKET)
    .remove([profilePhotoPath(userId)])
  if (error) throw error
}
