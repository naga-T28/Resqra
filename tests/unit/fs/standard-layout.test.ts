import { describe, expect, it } from 'vitest'
import {
  detectStandardDirectories,
  detectPrimaryManagementFiles
} from '../../../src/main/fs/standard-layout'
import type { FileTreeEntry } from '../../../src/main/fs/tree'

describe('detectStandardDirectories', () => {
  it('正常系: 標準ディレクトリと一致するエントリだけを検出する', () => {
    const rootEntries: FileTreeEntry[] = [
      { name: 'docs', relativePath: 'docs', type: 'directory' },
      { name: 'literature', relativePath: 'literature', type: 'directory' },
      { name: 'random-folder', relativePath: 'random-folder', type: 'directory' },
      { name: 'README.md', relativePath: 'README.md', type: 'file' }
    ]

    const result = detectStandardDirectories(rootEntries)

    expect(result).toEqual([
      { name: 'docs', relativePath: 'docs', type: 'directory' },
      { name: 'literature', relativePath: 'literature', type: 'directory' }
    ])
  })

  it('正常系: 標準ディレクトリを一切持たない場合は空配列を返す（エラーにならない）', () => {
    const rootEntries: FileTreeEntry[] = [
      { name: 'random-folder', relativePath: 'random-folder', type: 'directory' },
      { name: 'notes.md', relativePath: 'notes.md', type: 'file' }
    ]

    expect(detectStandardDirectories(rootEntries)).toEqual([])
  })

  it('正常系: 空の一覧を渡してもエラーにならず空配列を返す', () => {
    expect(detectStandardDirectories([])).toEqual([])
  })

  it('異常系: 標準ディレクトリ名と同名でも種別がfileの場合は検出しない', () => {
    const rootEntries: FileTreeEntry[] = [{ name: 'docs', relativePath: 'docs', type: 'file' }]

    expect(detectStandardDirectories(rootEntries)).toEqual([])
  })

  it('異常系: 大文字・小文字が異なる場合は一致とみなさない', () => {
    const rootEntries: FileTreeEntry[] = [{ name: 'Docs', relativePath: 'Docs', type: 'directory' }]

    expect(detectStandardDirectories(rootEntries)).toEqual([])
  })
})

describe('detectPrimaryManagementFiles', () => {
  it('正常系: 主要管理ファイルと一致するエントリだけを検出する', () => {
    const rootEntries: FileTreeEntry[] = [
      { name: 'README.md', relativePath: 'README.md', type: 'file' },
      { name: 'PROGRESS.md', relativePath: 'PROGRESS.md', type: 'file' },
      { name: 'notes.md', relativePath: 'notes.md', type: 'file' },
      { name: 'docs', relativePath: 'docs', type: 'directory' }
    ]

    const result = detectPrimaryManagementFiles(rootEntries)

    expect(result).toEqual([
      { name: 'README.md', relativePath: 'README.md', type: 'file' },
      { name: 'PROGRESS.md', relativePath: 'PROGRESS.md', type: 'file' }
    ])
  })

  it('正常系: 主要管理ファイルを一切持たない場合は空配列を返す（エラーにならない）', () => {
    const rootEntries: FileTreeEntry[] = [
      { name: 'notes.md', relativePath: 'notes.md', type: 'file' }
    ]

    expect(detectPrimaryManagementFiles(rootEntries)).toEqual([])
  })

  it('正常系: 空の一覧を渡してもエラーにならず空配列を返す', () => {
    expect(detectPrimaryManagementFiles([])).toEqual([])
  })

  it('異常系: 主要管理ファイル名と同名でも種別がdirectoryの場合は検出しない', () => {
    const rootEntries: FileTreeEntry[] = [
      { name: 'PROGRESS.md', relativePath: 'PROGRESS.md', type: 'directory' }
    ]

    expect(detectPrimaryManagementFiles(rootEntries)).toEqual([])
  })
})
