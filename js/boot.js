// Giriş noktası: önce PWA kurulumu (service worker, mobil kurulum perdesi), sonra uygulama.
import { setupPwa } from './pwa.js';

if (!setupPwa()) import('./main.js');
