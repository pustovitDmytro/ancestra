import { STAND } from '@/lib/stand';

export type BuildEnv = 'prod' | 'qa';

export interface BuildInfo {
  build: string;
  env: BuildEnv;
  commit: string;
  date: string;
}

export function resolveBuildEnv(stand: string): BuildEnv {
  return stand.trim() ? 'qa' : 'prod';
}

export function shortenCommit(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  if (t.length <= 7) return t;
  return t.slice(0, 7);
}

export function makeBuildInfo(params: {
  buildNumber: string;
  commit: string;
  date: string;
  stand: string;
}): BuildInfo {
  const build = params.buildNumber.trim() || 'dev';
  const commit = shortenCommit(params.commit);
  const date = build === 'dev' ? '' : params.date.trim();
  return {
    build,
    env: resolveBuildEnv(params.stand),
    commit,
    date,
  };
}

export function formatBuildRowValue(info: BuildInfo): string {
  if (info.build === 'dev') return 'dev';
  return info.env === 'qa' ? `${info.build} qa` : info.build;
}

export function formatLabel(info: BuildInfo): string {
  const build = info.build === 'dev' ? 'dev' : `#${info.build}${info.env === 'qa' ? ' qa' : ''}`;
  return info.commit ? `${build} · ${info.commit}` : build;
}

export type BuildRow = { title: string; value: string };

export function buildRows(info: BuildInfo): BuildRow[] {
  const rows: BuildRow[] = [{ title: 'Збірка', value: formatBuildRowValue(info) }];
  if (info.commit) rows.push({ title: 'Коміт', value: info.commit });
  if (info.date) rows.push({ title: 'Дата збірки', value: info.date });
  return rows;
}

export function formatCopyText(info: BuildInfo): string {
  return buildRows(info)
    .map(({ title, value }) => `${title}\t${value}`)
    .join('\n');
}

export const buildInfo: BuildInfo = makeBuildInfo({
  buildNumber: import.meta.env.VITE_BUILD_NUMBER ?? '',
  commit: import.meta.env.VITE_BUILD_COMMIT ?? '',
  date: import.meta.env.VITE_BUILD_DATE ?? '',
  stand: STAND,
});

export const buildLabel = formatLabel(buildInfo);

export function logBuildInfo(): void {
  const { date } = buildInfo;
  console.info(`Ancestra ${buildLabel}${date ? ` · built ${date}` : ''}`, buildInfo);
}
