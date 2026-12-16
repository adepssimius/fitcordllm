import { defineConfig } from 'vitest/config';

// Other sessions' worktrees live under .claude/; their tests are not this checkout's.
export default defineConfig({ test: { exclude: ['**/node_modules/**', '**/dist/**', '.claude/**'] } });
