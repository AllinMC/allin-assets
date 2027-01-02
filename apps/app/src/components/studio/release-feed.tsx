import { useQueries } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  FolderOpen,
  PackageOpen,
  ArrowUpRight,
  Archive,
  Box,
  Music,
  Image as Picture,
  Type,
  Sparkles,
  FileStack,
} from 'lucide-react'
import { api, type Repo } from '@allin-assets/api-client'
import { formatBytes, formatTime } from '@/lib/format'

const glyphs = [
  { test: /模型|model/i, icon: Box, color: '#7465cf' },
  { test: /立绘|图像|图标|界面|image/i, icon: Picture, color: '#218b79' },
  { test: /音效|音频|audio/i, icon: Music, color: '#ca536a' },
  { test: /字体|font/i, icon: Type, color: '#ab7921' },
  { test: /粒子|特效|effect/i, icon: Sparkles, color: '#3871e1' },
]
export function RepoGlyph({ name }: { name: string }) {
  const { icon: Glyph, color } = glyphs.find((item) => item.test.test(name)) ?? {
    icon: FileStack,
    color: '#6082ac',
  }
  return (
    <span className="wb-glyph" style={{ color }}>
      <Glyph size={17} />
    </span>
  )
}
export function ReleaseFeed({ org, repos }: { org: string; repos: Repo[] }) {
  const queries = useQueries({
    queries: repos.map((repo) => ({
      queryKey: ['releases', org, repo.slug],
      queryFn: () => api.releases(org, repo.slug),
      staleTime: 30000,
    })),
  })
  const sorted = repos
    .map((repo, i) => ({ repo, latest: queries[i]?.data?.items[0], query: queries[i] }))
    .sort((a, b) => (b.latest?.createdAt ?? '').localeCompare(a.latest?.createdAt ?? ''))
  return (
    <section className="wb-feed">
      <header>
        <h2>素材来源</h2>
        <span>按仓库维护，成品在上方统一下载</span>
      </header>
      <div className="wb-feed-grid">
        {sorted.map(({ repo, latest, query }) => {
          const base = '/' + org + '/' + repo.slug
          return (
            <article key={repo.id}>
              <div className="wb-feed-line">
                <RepoGlyph name={repo.name} />
                <Link className="wb-feed-name" to={base}>
                  {repo.name}
                </Link>
                <small>r{repo.latestRevision}</small>
              </div>
              {query?.isLoading ? (
                <div className="wb-feed-content">正在加载发行信息…</div>
              ) : query?.isError ? (
                <div className="wb-feed-content">
                  <button onClick={() => void query.refetch()}>加载失败，重试</button>
                </div>
              ) : latest ? (
                <Link className="wb-feed-content" to={base + '?tab=releases'}>
                  <div className="wb-feed-line">
                    <span className="wb-version">
                      <PackageOpen size={14} />
                      {latest.version}
                    </span>
                    <span>{latest.files.toLocaleString()} 个文件</span>
                    <span>{formatBytes(latest.size)}</span>
                  </div>
                  <div className="wb-feed-line">
                    <span>发行自 r{latest.revision}</span>
                    <span>{formatTime(latest.createdAt)}</span>
                  </div>
                </Link>
              ) : (
                <div className="wb-feed-content">
                  {repo.latestRevision
                    ? '有已合并修订，可创建首次发行'
                    : '还没有提交，进入工作台添加素材'}
                </div>
              )}
              <footer>
                <Link to={base + '/assets'}>
                  <FolderOpen />
                  浏览素材
                </Link>
                <Link to={base + '/staging'}>
                  <Archive />
                  暂存区
                </Link>
                <Link to={base + '?tab=releases'}>
                  单仓发行
                  <ArrowUpRight />
                </Link>
              </footer>
            </article>
          )
        })}
      </div>
      {!repos.length && <p className="gh-empty">还没有仓库，可从侧栏新建仓库。</p>}
    </section>
  )
}
