import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PROFILE_PHOTO_BUCKET, PROFILE_PHOTO_MAX_BYTES, downloadProfilePhoto, profilePhotoPath,
  removeProfilePhoto, uploadProfilePhoto, validateProfilePhoto, validateProfilePhotoContents,
} from './profilePhotos.js'

const png = () => new File([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])],
  'avatar.png', { type: 'image/png' })

test('photo validation checks file type, size and signature', async () => {
  assert.equal(await validateProfilePhotoContents(png()), '')
  assert.ok(await validateProfilePhotoContents(new File(['bad'], 'avatar.png', { type: 'image/png' })))
  assert.ok(validateProfilePhoto(new File(['bad'], 'avatar.svg', { type: 'image/svg+xml' })))
  assert.ok(validateProfilePhoto(new File([new Uint8Array(PROFILE_PHOTO_MAX_BYTES + 1)], 'avatar.png', { type: 'image/png' })))
})

test('storage operations use the private bucket and per-user path, and surface errors', async () => {
  const file = png()
  const calls = []
  const bucket = {
    upload: async (...args) => { calls.push(['upload', ...args]); return { error: null } },
    remove: async (...args) => { calls.push(['remove', ...args]); return { error: null } },
    download: async () => ({ data: file, error: null }),
  }
  const client = { storage: { from: (name) => { assert.equal(name, PROFILE_PHOTO_BUCKET); return bucket } } }
  assert.equal(profilePhotoPath('user'), 'user/avatar')
  await uploadProfilePhoto(client, 'user', file)
  assert.equal(await downloadProfilePhoto(client, 'user'), file)
  await removeProfilePhoto(client, 'user')
  assert.equal(calls[0][1], 'user/avatar')
  assert.equal(calls[0][3].upsert, true)
  assert.deepEqual(calls[1][1], ['user/avatar'])
  await assert.rejects(uploadProfilePhoto(client, 'user', new File(['bad'], 'bad.png', { type: 'image/png' })))
  bucket.download = async () => ({ error: { statusCode: '404' } })
  assert.equal(await downloadProfilePhoto(client, 'user'), null)
  bucket.download = async () => ({ error: new Error('storage unavailable') })
  await assert.rejects(downloadProfilePhoto(client, 'user'), /storage unavailable/)
})
