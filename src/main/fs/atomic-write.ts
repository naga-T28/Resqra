import { randomUUID } from 'node:crypto'
import { promises as fsPromises } from 'node:fs'
import path from 'node:path'

/**
 * 一時ファイルへ書き込んでから`rename`することで、書込み中にプロセスが
 * 強制終了しても元ファイルが破損しない（一時ファイルが残るのみ）ようにする
 * （design.md 6.4節、requirements.md 15.10節・22章）。
 */
export async function atomicWriteFile(filePath: string, data: string | Buffer): Promise<void> {
  const tempFilePath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.tmp-${randomUUID()}`
  )
  await fsPromises.writeFile(tempFilePath, data)
  await fsPromises.rename(tempFilePath, filePath)
}
