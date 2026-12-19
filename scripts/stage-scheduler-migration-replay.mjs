import { createHash } from 'node:crypto'
import { constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Stage an unlinked, isolated replay. This script never connects to Supabase
// or changes the project's migration files.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const expected = {
  '20261209041654_roomie_backend.sql': '0c3e6069fa61853712b48374059b5c8492cd96f03fc6fda2a8be96e16a34e77c',
  '20261209042223_roomie_backend_hardening.sql': 'e75a916f40163b2b6b6dec5b473df8973ce07e184f4b1f4062624d1aa169ca53',
  '20261209051226_roomie_planning_agent_foundation.sql': 'a5ccadd23c70afc25df9be33ed5c663ae0b39252064c7cb3a62975f11aa6a818',
  '20261211013442_roomie_frontend_support.sql': '3b7b1b3b819cc498d84f08b228130536e2127ff119dfa59170def0fa392b25e4',
  '20261211030000_email_delivery.sql': '7e33bfd56cf547f5d7a3eb021df7965a23bb50c1c2cc740d8af5dc67d3fe27ff',
  '20261211040000_email_approval_proposals.sql': '0d0c61fb0e07872b03858618bbfe0f2162bcf93cf8d9fcae263f9c7d4f4a3208',
  '20261211050000_email_delivery_retry_confirmation.sql': 'be335ad51599f7732fa0f224394f6e2c09e450591450a9454324ebdf49cb3576',
  '20261218000000_validate_plan_availability.sql': 'c7aed2519b4ec4e8738daf5965d2cd8cba31d08c00597d2162c36eb6c1a66c11',
  '20261218010000_weekly_voting_fairness.sql': '4738da98e3aa880ecb4c5957b168b614d3474f2feb7551dadb2d6de7ed723216',
  '20261218020000_ai_chore_assignment_mode.sql': 'ed5585df8ad9a392a753dadb440280fddf6ab6abb450d71cc67403aee1060bcb',
  '20261218030000_chore_accountability_reminders.sql': '938bfd815a084cdef48b2fe9aec124b22da4d55270b38dd65ec87521393978ea',
  '20261218040000_profile_photos_private_storage.sql': '7cf2db25cdb020d760ae446efc050aa54c65e1d0c545cd4235a429466c26b35f',
}
const migrationDir = join(root, 'supabase/migrations')
const snapshot = join(root, 'supabase/history/20261209051226_roomie_planning_agent_foundation.applied.sql')
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const files = readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort()
if (JSON.stringify(files) !== JSON.stringify(Object.keys(expected).sort())) {
  throw new Error('Migration list changed. Review the ledger and update the replay manifest first.')
}
for (const name of files) {
  if (hash(join(migrationDir, name)) !== expected[name]) {
    throw new Error('Migration changed. Review its recorded SQL first: ' + name)
  }
}
if (hash(snapshot) !== 'ffeff2adc5e13ef11ab1ff6c9c424dd985a386613eb9e58767d7d0117d750c9c' ||
  readFileSync(snapshot, 'utf8').trimEnd() !== readFileSync(join(migrationDir, '20261209051226_roomie_planning_agent_foundation.sql'), 'utf8').trimEnd()) {
  throw new Error('The recorded planning migration snapshot differs from the restored migration.')
}
const work = join(root, 'work')
mkdirSync(work, { recursive: true })
const output = mkdtempSync(join(work, 'scheduler-replay-'))
const target = join(output, 'supabase/migrations')
mkdirSync(target, { recursive: true })
for (const name of files) {
  copyFileSync(join(migrationDir, name), join(target, name), constants.COPYFILE_EXCL)
}
console.log('Unlinked replay files staged at ' + output)
