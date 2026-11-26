import fs from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const target = process.env.BUILD_TARGET || 'all';
const customOutDir = process.env.OUT_DIR;

function renameAdminIndexPlugin(outDirName) {
  return {
    name: 'rename-admin-to-index',
    closeBundle() {
      const outDir = resolve(__dirname, outDirName);
      const adminFile = resolve(outDir, 'admin.html');
      const indexFile = resolve(outDir, 'index.html');
      if (fs.existsSync(adminFile)) {
        fs.renameSync(adminFile, indexFile);
      }
    },
  };
}

export default defineConfig(() => {
  if (target === 'storefront') {
    return {
      plugins: [react(), tailwindcss()],
      build: {
        outDir: customOutDir || 'dist-storefront',
        emptyOutDir: true,
        rollupOptions: {
          input: {
            main: resolve(__dirname, 'index.html'),
          },
        },
      },
    };
  }

  if (target === 'admin') {
    const outDir = customOutDir || 'dist-admin';
    return {
      plugins: [react(), tailwindcss(), renameAdminIndexPlugin(outDir)],
      build: {
        outDir,
        emptyOutDir: true,
        rollupOptions: {
          input: {
            admin: resolve(__dirname, 'admin.html'),
          },
        },
      },
    };
  }

  return {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          main: resolve(__dirname, 'index.html'),
          admin: resolve(__dirname, 'admin.html'),
        },
      },
    },
  };
});
