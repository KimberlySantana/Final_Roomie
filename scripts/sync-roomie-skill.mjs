import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = resolve(projectRoot, 'agent/skills/weekly-roommate-chore-scheduling/SKILL.md')
const bundlePath = resolve(projectRoot, 'supabase/functions/generate-chore-plan/skill/SKILL.md')

const source = readFileSync(sourcePath)
mkdirSync(dirname(bundlePath), { recursive: true })
copyFileSync(sourcePath, bundlePath)

const hash = createHash('sha256').update(source).digest('hex')
console.log(`Synced Roomie Skill bundle (${hash})`)
