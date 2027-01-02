import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const patterns = [
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{60,})\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
]
let failures = 0
for (const path of paths) {
  if (/(^|\/)\.env(?:$|\.(?!example$).+$)|\.(?:pem|key|p12|pfx)$/i.test(path)) {
    console.error('Sensitive filename tracked:', path)
    failures++
    continue
  }
  if (statSync(path).size > 5_000_000) continue
  const content = readFileSync(path)
  if (content.subarray(0, 4096).includes(0)) continue
  if (patterns.some(pattern => pattern.test(content.toString('utf8')))) {
    console.error('Potential credential format:', path)
    failures++
  }
}
if (failures) process.exitCode = 1
else console.log('No high-confidence credential patterns or sensitive filenames detected in tracked files.')
