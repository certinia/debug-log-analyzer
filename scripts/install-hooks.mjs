import { spawnSync } from 'node:child_process';

// Clones made under husky keep core.hooksPath=.husky/_, which blocks `lefthook install`.
// Remove only that value: --reset-hooks-path would also unset a contributor's global hooks path.
spawnSync('git', ['config', '--local', '--unset', 'core.hooksPath', '^\\.husky/_$']);

const { status } = spawnSync('lefthook install', { stdio: 'inherit', shell: true });
process.exit(status ?? 1);
