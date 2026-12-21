import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Web build is served by Apache at /CafeFlow_AI/web/ and talks to ../api.php (same database as the Flutter app).
export default defineConfig({
  plugins:[react()],
  base:'/CafeFlow_AI/web/',
  build:{outDir:'../web',emptyOutDir:true,rollupOptions:{output:{manualChunks:{charts:['recharts'],motion:['motion'],vendor:['react','react-dom','react-router-dom','@tanstack/react-query']}}}},
  server:{port:5173,proxy:{'/CafeFlow_AI/api.php':{target:'http://127.0.0.1:8080',changeOrigin:true}}}
});
