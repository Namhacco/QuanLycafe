import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react()],base:'/CafeFlow_AI/web/',build:{outDir:'../web',emptyOutDir:true},server:{port:5173,proxy:{'/CafeFlow_AI/api.php':{target:'http://localhost:8080',changeOrigin:true}}}});
