import axios from 'axios';

const api = axios.create({
  // Gunakan hostname yang sama dengan yang diakses di browser
  // Jika diakses via http://192.168.1.5:3000, maka API akan ke http://192.168.1.5:5000
  baseURL: `http://${window.location.hostname}:5000`,
});

// Lampirkan Bearer token otomatis pada setiap request API
api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('minersafe_auth_token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {}
  return config;
});

// Jika sesi berakhir (401) saat sedang login, bersihkan sesi lokal agar diarahkan ke Login
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const reqUrl = String(error?.config?.url || '');
    if (status === 401 && !reqUrl.includes('/api/login') && !reqUrl.includes('/api/register')) {
      try {
        if (localStorage.getItem('minersafe_logged_in') === 'true') {
          localStorage.removeItem('minersafe_logged_in');
          localStorage.removeItem('minersafe_user_role');
          localStorage.removeItem('minersafe_username');
          localStorage.removeItem('minersafe_auth_token');
          window.location.reload();
        }
      } catch {}
    }
    return Promise.reject(error);
  }
);

export default api;
