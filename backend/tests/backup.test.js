import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { verifyBackup } from '../src/services/books.js'
test('Backup validation rejects truncated archives and missing record IDs', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'sjm-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'backup.gz')
  const valid = gzipSync(JSON.stringify({ name: 'entries', doc: { _id: 'test' } }) + '\n')
  await writeFile(path, valid)
  assert.equal((await verifyBackup(path)).count, 1)
  for (const invalid of [valid.subarray(0, -4), gzipSync('{}')]) {
    await writeFile(path, invalid)
    await assert.rejects(verifyBackup(path))
  }
})
