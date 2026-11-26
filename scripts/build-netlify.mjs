import { execSync } from 'node:child_process';

const target = process.env.BUILD_TARGET || 'storefront';

console.log(`Building "${target}" into dist/ for Netlify...`);
execSync('npx vite build', {
  stdio: 'inherit',
  env: {
    ...process.env,
    BUILD_TARGET: target,
    OUT_DIR: 'dist',
  },
});
