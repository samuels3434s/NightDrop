import { execSync } from 'node:child_process';

const storefrontEnv = {
  ...process.env,
  BUILD_TARGET: 'storefront',
};

const adminEnv = {
  ...process.env,
  BUILD_TARGET: 'admin',
  VITE_STOREFRONT_URL:
    process.env.VITE_STOREFRONT_URL || 'https://nightdrop-campus.netlify.app',
};

console.log('\nBuilding storefront...');
execSync('npx vite build', { stdio: 'inherit', env: storefrontEnv });

console.log('\nBuilding admin...');
execSync('npx vite build', { stdio: 'inherit', env: adminEnv });
